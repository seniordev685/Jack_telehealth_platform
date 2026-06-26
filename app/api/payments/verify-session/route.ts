/**
 * POST /api/payments/verify-session
 * Verifies a Stripe checkout session and updates DB if paid.
 * Called when a patient returns from Stripe checkout and the webhook
 * hasn't fired yet (or is delayed).
 */

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

let stripeInstance: Stripe | null = null
function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null
  if (!stripeInstance) {
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-02-24.acacia' })
  }
  return stripeInstance
}

let pool: Pool | null = null
function getPool(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL not configured')
    pool = new Pool({ connectionString: process.env.DATABASE_URL })
  }
  return pool
}

export async function POST(request: NextRequest) {
  try {
    const { sessionId, appointmentId, patientId } = await request.json()

    if (!sessionId || !appointmentId) {
      return NextResponse.json({ error: 'Missing sessionId or appointmentId' }, { status: 400 })
    }

    const stripe = getStripe()
    if (!stripe) {
      return NextResponse.json({ error: 'Payment system not configured' }, { status: 500 })
    }

    // Retrieve the checkout session directly from Stripe
    const session = await stripe.checkout.sessions.retrieve(sessionId)

    // Verify this session belongs to the expected appointment
    if (session.metadata?.appointmentId !== appointmentId) {
      return NextResponse.json({ error: 'Session does not match appointment' }, { status: 403 })
    }

    // Stripe hasn't confirmed the payment yet
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ paid: false, stripeStatus: session.payment_status })
    }

    // Payment confirmed by Stripe — update the DB (same logic as the webhook)
    const db = getPool()

    // Check current DB state first
    const currentResult = await db.query(
      `SELECT a.id, a.provider_id, a.patient_id, a.payment_status,
              pp.base_rate, pat.primary_insurance, pat.insurance_tier
       FROM appointments a
       LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
       LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
       WHERE a.appointment_id = $1
       LIMIT 1`,
      [appointmentId]
    )

    if (currentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = currentResult.rows[0]

    // Verify the requesting patient owns this appointment
    if (patientId && appointment.patient_id !== patientId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    }

    // Already paid — just return success
    if (appointment.payment_status === 'paid') {
      return NextResponse.json({ paid: true, alreadyConfirmed: true })
    }

    const copayAmountPaid = session.amount_total ? session.amount_total / 100 : 0
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : (session.payment_intent?.id ?? null)

    // Calculate full session price
    let fullSessionPrice = copayAmountPaid
    if (appointment.primary_insurance && appointment.primary_insurance !== 'none') {
      try {
        const { getInsuranceRate } = await import('@/lib/insurance/shadow-claim')
        const insuranceRate = getInsuranceRate(appointment.primary_insurance.toLowerCase())
        if (insuranceRate) {
          fullSessionPrice = insuranceRate.baseRate
        } else {
          fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
        }
      } catch {
        fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
      }
    }

    // Update appointment to paid
    await db.query(
      `UPDATE appointments
       SET payment_status = 'paid',
           copay_amount = $2,
           stripe_payment_intent_id = $3,
           updated_at = NOW()
       WHERE appointment_id = $1`,
      [appointmentId, copayAmountPaid, paymentIntentId]
    )

    // Upsert patient_billing record
    const existingBilling = await db.query(
      `SELECT id FROM patient_billing WHERE appointment_id = $1`,
      [appointment.id]
    )

    if (existingBilling.rows.length > 0) {
      await db.query(
        `UPDATE patient_billing
         SET amount = $2, copay_amount = $3,
             insurance_provider = $4, stripe_payment_intent_id = $5,
             status = 'paid', paid_at = NOW()
         WHERE appointment_id = $1`,
        [
          appointment.id,
          fullSessionPrice,
          copayAmountPaid,
          appointment.primary_insurance || null,
          paymentIntentId,
        ]
      )
    } else {
      await db.query(
        `INSERT INTO patient_billing (
           billing_id, patient_id, appointment_id, amount, copay_amount,
           insurance_provider, stripe_payment_intent_id, status, paid_at, created_at
         ) VALUES (
           gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'paid', NOW(), NOW()
         )`,
        [
          appointment.patient_id,
          appointment.id,
          fullSessionPrice,
          copayAmountPaid,
          appointment.primary_insurance || null,
          paymentIntentId,
        ]
      )
    }

    // Upsert provider_ledger entry
    const platformFee = Math.round(fullSessionPrice * 0.1 * 100) / 100
    const providerEarnings = fullSessionPrice - platformFee

    await db.query(
      `INSERT INTO provider_ledger (
         ledger_entry_id, provider_id, appointment_id, amount,
         entry_type, status, created_at, updated_at
       )
       SELECT gen_random_uuid(), $1, $2, $3, 'session', 'cleared', NOW(), NOW()
       WHERE NOT EXISTS (
         SELECT 1 FROM provider_ledger WHERE provider_id = $1 AND appointment_id = $2
       )`,
      [appointment.provider_id, appointment.id, providerEarnings]
    )

    await auditLog(db, {
      userId: patientId ?? 'system',
      action: 'READ',
      resourceType: 'payment',
      resourceId: paymentIntentId ?? sessionId,
      metadata: { appointmentId, sessionId },
      req: request,
    })

    console.log(
      `[verify-session] Appointment ${appointmentId} confirmed paid via Stripe session ${sessionId}`
    )

    return NextResponse.json({ paid: true })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[verify-session] Error:', err)
    return NextResponse.json(
      { error: 'Failed to verify payment', details: err.message },
      { status: 500 }
    )
  }
}
