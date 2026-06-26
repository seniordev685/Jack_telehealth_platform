/**
 * Payment Refund API
 * POST /api/payments/refund
 * Processes refunds for completed payments
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { getStripe } from '@/lib/stripe/config'
import { auditLog } from '@/lib/audit/logger'
import { sendRefundConfirmationEmail } from '@/lib/notifications/email'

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

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const authorization = request.headers.get('Authorization')
    const token = authorization?.split('Bearer ')[1]

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    const body = await request.json()
    const { transactionId, appointmentId, amount, reason } = body

    // Validate required fields
    if (!transactionId && !appointmentId) {
      return NextResponse.json(
        { error: 'Either transactionId or appointmentId is required' },
        { status: 400 }
      )
    }

    const db = getPool()
    const stripe = getStripe()

    // Get billing and appointment details
    let billingQuery = `
      SELECT 
        pb.billing_id,
        pb.appointment_id,
        pb.patient_id,
        pb.amount,
        pb.status,
        pb.stripe_payment_intent_id,
        a.appointment_id as appointment_string_id,
        a.provider_id,
        a.payment_status,
        pp.stripe_connect_account_id,
        u_patient.email as patient_email,
        u_patient.display_name as patient_name,
        u_provider.display_name as provider_name,
        a.scheduled_at
      FROM patient_billing pb
      LEFT JOIN appointments a ON pb.appointment_id = a.id
      LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      LEFT JOIN users u_patient ON pb.patient_id = u_patient.uid
      LEFT JOIN users u_provider ON a.provider_id = u_provider.uid
      WHERE 1=1
    `

    const queryParams: (string | number)[] = []
    if (transactionId) {
      // If they pass transactionId, treat it as billing_id
      billingQuery += ` AND pb.billing_id = $1`
      queryParams.push(transactionId)
    } else {
      // appointmentId is the string ID from appointments table
      billingQuery += ` AND a.appointment_id = $1`
      queryParams.push(appointmentId)
    }

    const billingResult = await db.query(billingQuery, queryParams)

    if (billingResult.rows.length === 0) {
      return NextResponse.json({ error: 'Payment record not found' }, { status: 404 })
    }

    const billing = billingResult.rows[0]

    // Verify authorization - must be provider or patient
    if (billing.provider_id !== userId && billing.patient_id !== userId) {
      return NextResponse.json({ error: 'Unauthorized to refund this payment' }, { status: 403 })
    }

    // Check if already refunded
    if (billing.status === 'refunded') {
      return NextResponse.json({ error: 'Payment has already been refunded' }, { status: 400 })
    }

    // Check if payment is completed
    if (billing.status !== 'paid') {
      return NextResponse.json(
        { error: `Cannot refund ${billing.status} payment` },
        { status: 400 }
      )
    }

    // Check if payment intent exists
    if (!billing.stripe_payment_intent_id) {
      return NextResponse.json(
        { error: 'No Stripe payment intent found for this payment' },
        { status: 400 }
      )
    }

    // Determine refund amount
    const refundAmount = amount ? Math.round(amount * 100) : Math.round(billing.amount * 100)
    const billingAmountCents = Math.round(billing.amount * 100)

    if (refundAmount > billingAmountCents) {
      return NextResponse.json(
        {
          error: `Refund amount ($${refundAmount / 100}) cannot exceed payment amount ($${billing.amount})`,
        },
        { status: 400 }
      )
    }

    const isPartialRefund = refundAmount < billingAmountCents

    console.log(
      `[Refund] Processing ${isPartialRefund ? 'partial' : 'full'} refund: $${refundAmount / 100} for billing ${billing.billing_id}`
    )

    // Create refund via Stripe
    let stripeRefund
    try {
      stripeRefund = await stripe.refunds.create({
        payment_intent: billing.stripe_payment_intent_id,
        amount: refundAmount,
        reason: reason || 'requested_by_customer',
        metadata: {
          billing_id: billing.billing_id,
          appointment_id: billing.appointment_string_id,
          provider_id: billing.provider_id,
          patient_id: billing.patient_id,
          refunded_by: userId,
        },
      })

      console.log(`[Refund] Stripe refund created: ${stripeRefund.id}`)
    } catch (stripeError: unknown) {
      interface StripeError {
        message?: string
        type?: string
      }
      const err = stripeError as StripeError
      console.error('[Refund] Stripe refund error:', err)
      return NextResponse.json(
        {
          error: `Stripe refund failed: ${err.message || 'Unknown error'}`,
          details: err.type,
        },
        { status: 500 }
      )
    }

    // Update billing record in database
    await db.query(
      `UPDATE patient_billing
       SET status = 'refunded'
       WHERE billing_id = $1`,
      [billing.billing_id]
    )

    await auditLog(db, {
      userId,
      action: 'WRITE',
      resourceType: 'payment',
      resourceId: stripeRefund.id,
      metadata: {
        billingId: billing.billing_id,
        appointmentId: billing.appointment_string_id,
        refundAmount: refundAmount / 100,
      },
      req: request,
    })

    // If provider has a ledger entry, create a reversal
    if (billing.stripe_connect_account_id) {
      await db.query(
        `INSERT INTO provider_ledger (
          ledger_entry_id,
          provider_id,
          appointment_id,
          amount,
          entry_type,
          status,
          created_at,
          updated_at
        ) VALUES (
          gen_random_uuid(),
          $1,
          $2,
          -$3,
          'refund',
          'cleared',
          NOW(),
          NOW()
        )`,
        [billing.provider_id, billing.appointment_id, refundAmount / 100]
      )

      console.log(`[Refund] Provider ledger updated with refund entry`)
    }

    // Update appointment status if full refund
    if (!isPartialRefund) {
      await db.query(
        `UPDATE appointments 
         SET payment_status = 'refunded',
             status = 'cancelled',
             updated_at = NOW()
         WHERE appointment_id = $1`,
        [billing.appointment_string_id]
      )

      console.log(
        `[Refund] Appointment ${billing.appointment_string_id} marked as cancelled and refunded`
      )
    }

    if (billing.patient_email) {
      const apptDate = billing.scheduled_at
        ? new Date(billing.scheduled_at).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        : 'your session'
      sendRefundConfirmationEmail(billing.patient_email, refundAmount, apptDate).catch(err =>
        console.error('[Refund] Confirmation email error:', err)
      )
    }

    return NextResponse.json({
      success: true,
      message: `${isPartialRefund ? 'Partial refund' : 'Full refund'} of $${(refundAmount / 100).toFixed(2)} processed successfully`,
      refund: {
        id: stripeRefund.id,
        amount: refundAmount / 100,
        status: stripeRefund.status,
        reason: reason || 'requested_by_customer',
        isPartial: isPartialRefund,
        billingId: billing.billing_id,
        appointmentId: billing.appointment_string_id,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Refund] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
