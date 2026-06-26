import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { getStripe } from '@/lib/stripe/config'
import { createServerNotification } from '@/lib/notifications/server'
import { requireAdmin, toAdminAuthErrorResponse } from '@/lib/admin/auth'
import { dispatchWebhook } from '@/lib/webhooks/dispatch'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

type InterventionAction = 'follow_up' | 'escalate' | 'manual_review'

interface BillingIssueContext {
  billing_id: string
  status: 'pending' | 'paid' | 'failed' | 'refunded'
  amount: string
  stripe_payment_intent_id: string | null
  patient_id: string | null
  appointment_id: number | null
  public_appointment_id: string | null
  provider_id: string | null
  patient_first_name: string | null
  patient_last_name: string | null
  patient_email: string | null
  patient_phone: string | null
  provider_first_name: string | null
  provider_last_name: string | null
  provider_email: string | null
  provider_phone: string | null
}

interface WorkflowOutcome {
  ok: boolean
  message: string
  details?: Record<string, unknown>
}

async function getSystemSetting(db: Pool, key: string): Promise<string | null> {
  const result = await db.query(
    `SELECT setting_value FROM system_settings WHERE setting_key = $1 LIMIT 1`,
    [key]
  )
  return result.rows[0]?.setting_value ?? null
}

function getFullName(firstName?: string | null, lastName?: string | null): string {
  return [firstName, lastName].filter(Boolean).join(' ').trim()
}

async function retryPaymentIntent(
  issue: BillingIssueContext,
  uid: string
): Promise<WorkflowOutcome | null> {
  if (issue.status !== 'failed') {
    return {
      ok: false,
      message: 'Retry skipped because billing status is not failed',
      details: { billingStatus: issue.status },
    }
  }

  if (!issue.stripe_payment_intent_id) {
    return {
      ok: false,
      message: 'Retry skipped because no Stripe PaymentIntent is linked',
    }
  }

  const stripe = getStripe()

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(issue.stripe_payment_intent_id)
    if (!paymentIntent) {
      return {
        ok: false,
        message: 'Stripe PaymentIntent not found',
      }
    }

    if (paymentIntent.status === 'succeeded') {
      return {
        ok: true,
        message: 'Payment already succeeded before retry attempt',
        details: { paymentIntentId: paymentIntent.id, paymentIntentStatus: paymentIntent.status },
      }
    }

    if (paymentIntent.status === 'processing') {
      return {
        ok: true,
        message: 'Payment is already processing; retry deferred',
        details: { paymentIntentId: paymentIntent.id, paymentIntentStatus: paymentIntent.status },
      }
    }

    if (paymentIntent.status === 'canceled') {
      return {
        ok: false,
        message: 'PaymentIntent is canceled and cannot be retried automatically',
        details: { paymentIntentId: paymentIntent.id, paymentIntentStatus: paymentIntent.status },
      }
    }

    await stripe.paymentIntents.update(paymentIntent.id, {
      metadata: {
        ...paymentIntent.metadata,
        admin_retry_requested_by: uid,
        admin_retry_requested_at: new Date().toISOString(),
      },
    })

    const confirmed = await stripe.paymentIntents.confirm(paymentIntent.id)

    const wasSuccessful = confirmed.status === 'succeeded' || confirmed.status === 'processing'

    return {
      ok: wasSuccessful,
      message: wasSuccessful
        ? `Payment retry submitted (${confirmed.status})`
        : `Payment retry attempted but status is ${confirmed.status}`,
      details: {
        paymentIntentId: confirmed.id,
        paymentIntentStatus: confirmed.status,
      },
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown Stripe error'
    return {
      ok: false,
      message: `Stripe retry failed: ${errorMessage}`,
      details: {
        paymentIntentId: issue.stripe_payment_intent_id,
      },
    }
  }
}

async function createFollowUpNotifications(
  db: Pool,
  issue: BillingIssueContext,
  uid: string
): Promise<WorkflowOutcome> {
  const patientName = getFullName(issue.patient_first_name, issue.patient_last_name) || 'patient'
  const providerName =
    getFullName(issue.provider_first_name, issue.provider_last_name) || 'provider'
  const amount = Number(issue.amount || 0).toFixed(2)
  const appointmentLabel = issue.public_appointment_id || issue.appointment_id || issue.billing_id
  const actionUrl = '/dashboard/patient/billing'
  const providerActionUrl = '/dashboard/provider/earnings'

  const notificationResults: Array<Record<string, unknown>> = []

  if (issue.patient_id) {
    try {
      const id = await createServerNotification(
        issue.patient_id,
        'payment_failed',
        'Payment Follow-Up Started',
        `Our billing team started follow-up on your $${amount} payment issue for appointment ${appointmentLabel}. We will contact you with next steps.`,
        actionUrl
      )
      notificationResults.push({ channel: 'in_app_patient', ok: true, id })
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown notification error'
      notificationResults.push({
        channel: 'in_app_patient',
        ok: false,
        error: errorMessage,
      })
    }
  }

  if (issue.provider_id) {
    try {
      const id = await createServerNotification(
        issue.provider_id,
        'payment',
        'Payment Issue Follow-Up',
        `Admin follow-up started for ${patientName}'s $${amount} payment issue (appointment ${appointmentLabel}).`,
        providerActionUrl
      )
      notificationResults.push({ channel: 'in_app_provider', ok: true, id })
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown notification error'
      notificationResults.push({
        channel: 'in_app_provider',
        ok: false,
        error: errorMessage,
      })
    }
  }

  const webhookUrl =
    process.env.PAYMENT_ISSUE_NOTIFICATION_WEBHOOK_URL ||
    (await getSystemSetting(db, 'payment_issue_notification_webhook_url'))
  const webhookSecret =
    process.env.PAYMENT_ISSUE_NOTIFICATION_WEBHOOK_SECRET ||
    (await getSystemSetting(db, 'payment_issue_notification_webhook_secret'))

  if (webhookUrl) {
    const webhookOutcome = await dispatchWebhook(
      webhookUrl,
      {
        event: 'payment_issue_follow_up',
        source: 'admin_dashboard',
        action: 'follow_up',
        triggeredByAdminId: uid,
        billingIssue: {
          billingId: issue.billing_id,
          status: issue.status,
          amount,
          appointmentId: issue.public_appointment_id,
          paymentIntentId: issue.stripe_payment_intent_id,
        },
        contacts: {
          patient: {
            id: issue.patient_id,
            name: patientName,
            email: issue.patient_email,
            phone: issue.patient_phone,
          },
          provider: {
            id: issue.provider_id,
            name: providerName,
            email: issue.provider_email,
            phone: issue.provider_phone,
          },
        },
        channels: ['email', 'sms'],
      },
      { secret: webhookSecret ?? undefined }
    )

    notificationResults.push({
      channel: 'email_sms_webhook',
      ok: webhookOutcome.ok,
      message: webhookOutcome.message,
      ...(webhookOutcome.details ? { details: webhookOutcome.details } : {}),
    })
  } else {
    notificationResults.push({
      channel: 'email_sms_webhook',
      ok: false,
      message: 'Notification webhook not configured',
    })
  }

  const successfulCount = notificationResults.filter(result => Boolean(result.ok)).length
  const totalCount = notificationResults.length

  return {
    ok: successfulCount > 0,
    message: `Follow-up notifications completed (${successfulCount}/${totalCount} channels succeeded)`,
    details: {
      notificationResults,
    },
  }
}

async function createEscalationTicket(
  db: Pool,
  issue: BillingIssueContext,
  uid: string,
  note?: string
): Promise<WorkflowOutcome> {
  const webhookUrl =
    process.env.SUPPORT_TICKET_WEBHOOK_URL ||
    (await getSystemSetting(db, 'support_ticket_webhook_url'))
  const webhookSecret =
    process.env.SUPPORT_TICKET_WEBHOOK_SECRET ||
    (await getSystemSetting(db, 'support_ticket_webhook_secret'))

  if (!webhookUrl) {
    return {
      ok: false,
      message: 'Support ticket webhook is not configured',
    }
  }

  const patientName = getFullName(issue.patient_first_name, issue.patient_last_name) || 'patient'
  const providerName =
    getFullName(issue.provider_first_name, issue.provider_last_name) || 'provider'

  return dispatchWebhook(
    webhookUrl,
    {
      event: 'payment_issue_escalated',
      source: 'admin_dashboard',
      priority: issue.status === 'failed' ? 'high' : 'medium',
      triggeredByAdminId: uid,
      ticket: {
        type: 'payment_issue',
        title: `Payment issue escalation (${issue.billing_id})`,
        description:
          note?.trim() ||
          `Escalated ${issue.status} billing issue for ${patientName} with provider ${providerName}.`,
        tags: ['payment', 'billing', 'escalation'],
      },
      context: {
        billingId: issue.billing_id,
        billingStatus: issue.status,
        amount: issue.amount,
        appointmentId: issue.public_appointment_id,
        stripePaymentIntentId: issue.stripe_payment_intent_id,
        patient: {
          id: issue.patient_id,
          name: patientName,
          email: issue.patient_email,
        },
        provider: {
          id: issue.provider_id,
          name: providerName,
          email: issue.provider_email,
        },
      },
    },
    { secret: webhookSecret ?? undefined }
  )
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { billingId, action, note } = body as {
      billingId?: string
      action?: InterventionAction
      note?: string
    }

    if (!billingId || !action) {
      return NextResponse.json({ error: 'billingId and action are required' }, { status: 400 })
    }

    const db = getPool()
    const admin = await requireAdmin(request, db)
    const uid = admin.uid

    const billingResult = await db.query(
      `
      SELECT
        pb.billing_id,
        pb.status,
        pb.amount,
        pb.stripe_payment_intent_id,
        pb.patient_id,
        pb.appointment_id,
        a.appointment_id AS public_appointment_id,
        a.provider_id,
        patient.first_name AS patient_first_name,
        patient.last_name AS patient_last_name,
        patient.email AS patient_email,
        patient.phone AS patient_phone,
        provider.first_name AS provider_first_name,
        provider.last_name AS provider_last_name,
        provider.email AS provider_email,
        provider.phone AS provider_phone
      FROM patient_billing pb
      LEFT JOIN appointments a ON a.id = pb.appointment_id
      LEFT JOIN users patient ON patient.uid = pb.patient_id
      LEFT JOIN users provider ON provider.uid = a.provider_id
      WHERE pb.billing_id = $1
      LIMIT 1
      `,
      [billingId]
    )
    if (billingResult.rows.length === 0) {
      return NextResponse.json({ error: 'Billing record not found' }, { status: 404 })
    }

    const issue = billingResult.rows[0] as BillingIssueContext

    const workflowResults: {
      retry?: WorkflowOutcome | null
      notifications?: WorkflowOutcome
      supportTicket?: WorkflowOutcome
    } = {}

    if (action === 'follow_up') {
      if (issue.status === 'failed') {
        workflowResults.retry = await retryPaymentIntent(issue, uid)
      }
      workflowResults.notifications = await createFollowUpNotifications(db, issue, uid)
    }

    if (action === 'escalate') {
      workflowResults.supportTicket = await createEscalationTicket(db, issue, uid, note)
    }

    await db.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        resource_type,
        resource_id,
        metadata,
        created_at
      ) VALUES ($1, 'WRITE', 'payment_issue', $2, $3::jsonb, NOW())
    `,
      [
        uid,
        billingId,
        JSON.stringify({
          intervention_action: action,
          note: note || null,
          source: 'admin_dashboard',
          workflows: workflowResults,
        }),
      ]
    )

    return NextResponse.json({
      success: true,
      action,
      billingId,
      workflows: workflowResults,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      return authResponse
    }
    console.error('Error intervening payment issue:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
