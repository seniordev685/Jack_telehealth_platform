import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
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

async function getSystemSetting(db: Pool, key: string): Promise<string | null> {
  const result = await db.query(
    `SELECT setting_value FROM system_settings WHERE setting_key = $1 LIMIT 1`,
    [key]
  )
  return result.rows[0]?.setting_value ?? null
}

export async function POST(request: NextRequest) {
  try {
    const db = getPool()
    const admin = await requireAdmin(request, db)
    const body = (await request.json()) as { disputeId?: string; note?: string }

    if (!body.disputeId) {
      return NextResponse.json({ error: 'disputeId is required' }, { status: 400 })
    }

    const disputeResult = await db.query(
      `
      SELECT
        sd.stripe_dispute_id,
        sd.billing_id,
        sd.status,
        sd.reason,
        sd.amount,
        sd.currency,
        sd.evidence_due_by,
        patient.first_name AS patient_first_name,
        patient.last_name AS patient_last_name,
        patient.email AS patient_email,
        provider.first_name AS provider_first_name,
        provider.last_name AS provider_last_name,
        provider.email AS provider_email
      FROM stripe_disputes sd
      LEFT JOIN users patient ON patient.uid = sd.patient_id
      LEFT JOIN users provider ON provider.uid = sd.provider_id
      WHERE sd.stripe_dispute_id = $1
      LIMIT 1
    `,
      [body.disputeId]
    )

    if (disputeResult.rows.length === 0) {
      return NextResponse.json({ error: 'Stripe dispute not found' }, { status: 404 })
    }

    const dispute = disputeResult.rows[0]
    const webhookUrl =
      process.env.SUPPORT_TICKET_WEBHOOK_URL ||
      (await getSystemSetting(db, 'support_ticket_webhook_url'))
    const webhookSecret =
      process.env.SUPPORT_TICKET_WEBHOOK_SECRET ||
      (await getSystemSetting(db, 'support_ticket_webhook_secret'))

    if (!webhookUrl) {
      return NextResponse.json(
        { error: 'Support ticket webhook is not configured' },
        { status: 400 }
      )
    }

    const result = await dispatchWebhook(
      webhookUrl,
      {
        event: 'stripe_dispute_escalated',
        source: 'admin_dashboard',
        triggeredByAdminId: admin.uid,
        ticket: {
          type: 'stripe_dispute',
          title: `Stripe dispute escalation (${dispute.stripe_dispute_id})`,
          description:
            body.note?.trim() ||
            `Escalated Stripe dispute ${dispute.stripe_dispute_id} (${dispute.status}) for ${dispute.patient_first_name} ${dispute.patient_last_name}.`,
          tags: ['stripe', 'dispute', 'billing', 'chargeback'],
        },
        context: {
          disputeId: dispute.stripe_dispute_id,
          billingId: dispute.billing_id,
          status: dispute.status,
          reason: dispute.reason,
          amount: dispute.amount,
          currency: dispute.currency,
          evidenceDueBy: dispute.evidence_due_by,
          patient: {
            name: [dispute.patient_first_name, dispute.patient_last_name].filter(Boolean).join(' '),
            email: dispute.patient_email,
          },
          provider: {
            name: [dispute.provider_first_name, dispute.provider_last_name]
              .filter(Boolean)
              .join(' '),
            email: dispute.provider_email,
          },
        },
      },
      { secret: webhookSecret ?? undefined }
    )

    await db.query(
      `
      INSERT INTO audit_logs (
        user_id,
        action,
        resource_type,
        resource_id,
        metadata,
        created_at
      ) VALUES ($1, 'WRITE', 'stripe_dispute', $2, $3::jsonb, NOW())
    `,
      [
        admin.uid,
        dispute.stripe_dispute_id,
        JSON.stringify({
          intervention_action: 'escalate',
          note: body.note || null,
          webhook: result,
        }),
      ]
    )

    return NextResponse.json({
      success: result.ok,
      disputeId: dispute.stripe_dispute_id,
      message: result.message,
      details: result.details ?? null,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      return authResponse
    }
    console.error('Error escalating Stripe dispute:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
