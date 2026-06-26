import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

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

/**
 * Attempt an off-session Stripe charge against the patient's default saved card.
 * Non-blocking — all failures are caught and recorded; never throws.
 */
async function attemptOffSessionCapture(
  db: Pool,
  appointmentId: string,
  appointmentDbId: number,
  patientId: string,
  providerId: string
): Promise<void> {
  try {
    if (!process.env.STRIPE_SECRET_KEY) return

    // 1. Patient's default saved card
    const pmResult = await db.query(
      `SELECT stripe_payment_method_id
       FROM patient_payment_methods
       WHERE patient_id = $1 AND is_default = true
       LIMIT 1`,
      [patientId]
    )
    const stripePaymentMethodId: string | undefined = pmResult.rows[0]?.stripe_payment_method_id
    if (!stripePaymentMethodId) {
      console.log(`[AutoCapture] No default payment method for patient ${patientId} — skipping`)
      return
    }

    // 2. Patient's Stripe customer ID
    const customerResult = await db.query(
      `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
      [patientId]
    )
    const stripeCustomerId: string | undefined = customerResult.rows[0]?.stripe_customer_id
    if (!stripeCustomerId) {
      console.log(`[AutoCapture] No Stripe customer for patient ${patientId} — skipping`)
      return
    }

    // 3. Provider's session rate
    const providerResult = await db.query(
      `SELECT pp.base_rate, pat.primary_insurance, pat.insurance_tier
       FROM provider_profiles pp
       JOIN patient_profiles pat ON pat.patient_id = $2
       WHERE pp.provider_id = $1`,
      [providerId, patientId]
    )
    if (providerResult.rows.length === 0) return

    const baseRate = parseFloat(providerResult.rows[0].base_rate || '0') || 0
    if (baseRate <= 0) {
      console.log(`[AutoCapture] Provider ${providerId} has no base_rate — skipping`)
      return
    }

    // Idempotency: skip if already paid
    const existingBilling = await db.query(
      `SELECT id FROM patient_billing
       WHERE appointment_id = $1 AND status = 'paid'`,
      [appointmentDbId]
    )
    if (existingBilling.rows.length > 0) {
      console.log(`[AutoCapture] Appointment ${appointmentId} already has a paid billing record`)
      return
    }

    const amountCents = Math.round(baseRate * 100)
    const platformFeeCents = Math.round(amountCents * 0.1)
    const providerEarnings = (amountCents - platformFeeCents) / 100

    const { getStripe } = await import('@/lib/stripe/config')
    const stripe = getStripe()

    let paymentIntent: Awaited<ReturnType<typeof stripe.paymentIntents.create>>

    try {
      paymentIntent = await stripe.paymentIntents.create({
        amount: amountCents,
        currency: 'usd',
        customer: stripeCustomerId,
        payment_method: stripePaymentMethodId,
        confirm: true,
        off_session: true,
        metadata: {
          appointment_id: appointmentId,
          patient_id: patientId,
          provider_id: providerId,
          source: 'auto_capture',
        },
      })
    } catch (stripeError: unknown) {
      const code = (stripeError as { code?: string })?.code || 'unknown'
      const message = stripeError instanceof Error ? stripeError.message : 'Payment capture failed'

      console.error(`[AutoCapture] Stripe charge failed for ${appointmentId}:`, code, message)

      // Record failure
      await db
        .query(
          `UPDATE appointments
           SET payment_status = 'failed', updated_at = NOW()
           WHERE appointment_id = $1`,
          [appointmentId]
        )
        .catch(e => console.warn('[AutoCapture] Could not update appointment payment_status:', e))

      await db
        .query(
          `INSERT INTO patient_billing
             (billing_id, patient_id, appointment_id, amount, status, failure_code, failure_message, created_at)
           VALUES (gen_random_uuid(), $1, $2, $3, 'failed', $4, $5, NOW())
           ON CONFLICT DO NOTHING`,
          [patientId, appointmentDbId, baseRate, code, message]
        )
        .catch(e => console.warn('[AutoCapture] Could not insert failed billing record:', e))

      return
    }

    if (paymentIntent.status !== 'succeeded') {
      console.warn(
        `[AutoCapture] PaymentIntent ${paymentIntent.id} status: ${paymentIntent.status}`
      )
      return
    }

    console.log(
      `[AutoCapture] Charge succeeded for ${appointmentId}: ${paymentIntent.id} — $${baseRate}`
    )

    // Update appointment payment status + link PaymentIntent
    await db.query(
      `UPDATE appointments
       SET payment_status = 'paid',
           copay_amount = $2,
           stripe_payment_intent_id = $3,
           updated_at = NOW()
       WHERE appointment_id = $1`,
      [appointmentId, baseRate, paymentIntent.id]
    )

    // Upsert patient_billing
    await db.query(
      `INSERT INTO patient_billing
         (billing_id, patient_id, appointment_id, amount, copay_amount,
          stripe_payment_intent_id, status, paid_at, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $3, $4, 'paid', NOW(), NOW())
       ON CONFLICT DO NOTHING`,
      [patientId, appointmentDbId, baseRate, paymentIntent.id]
    )

    // Upsert provider_ledger (skip if entry already exists for this appointment)
    const existingLedger = await db.query(
      `SELECT id FROM provider_ledger WHERE provider_id = $1 AND appointment_id = $2`,
      [providerId, appointmentDbId]
    )
    if (existingLedger.rows.length === 0) {
      await db.query(
        `INSERT INTO provider_ledger
           (ledger_entry_id, provider_id, appointment_id, amount, entry_type, status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1::text, $2::integer, $3::numeric, 'session', 'cleared', NOW(), NOW())`,
        [providerId, appointmentDbId, providerEarnings]
      )
    }
  } catch (err) {
    console.error('[AutoCapture] Unexpected error during off-session capture:', err)
  }
}

/**
 * Complete/End Appointment
 * Updates appointment status to 'needs_note' (ready for documentation),
 * then automatically charges the patient's saved card on file.
 * Called when provider ends the session.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { appointmentId } = body

    console.log('[Complete Appointment] Request:', { appointmentId })

    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      console.error('[Complete Appointment] DATABASE_URL is not configured')
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }

    const db = getPool()

    // Check if appointment exists
    const checkQuery = `
      SELECT id, appointment_id, status, patient_id, provider_id
      FROM appointments
      WHERE appointment_id = $1
    `
    const checkResult = await db.query(checkQuery, [appointmentId])

    if (checkResult.rows.length === 0) {
      console.error('[Complete Appointment] Appointment not found:', appointmentId)
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = checkResult.rows[0]
    console.log('[Complete Appointment] Found appointment:', appointment)

    // Update appointment status to 'needs_note' (waiting for clinical note)
    // Status will change to 'completed' once the note is signed
    const updateQuery = `
      UPDATE appointments
      SET
        status = 'needs_note',
        ended_at = COALESCE(ended_at, NOW()),
        updated_at = NOW()
      WHERE appointment_id = $1
        AND status NOT IN ('needs_note', 'completed', 'cancelled')
      RETURNING id, appointment_id, status, ended_at
    `

    const updateResult = await db.query(updateQuery, [appointmentId])

    // If no rows updated, appointment was already ended — return current state
    let updatedAppointment = updateResult.rows[0]
    if (!updatedAppointment) {
      updatedAppointment = appointment
      updatedAppointment.status = 'needs_note'
    }

    // Mark all patient_waiting notifications for this appointment as read
    try {
      await db.query(
        `UPDATE notifications
         SET is_read = true, read_at = NOW()
         WHERE notification_type = 'patient_waiting'
           AND action_url LIKE '%' || $1 || '%'
           AND is_read = false`,
        [appointmentId]
      )
    } catch (notifErr) {
      console.warn('[Complete Appointment] Failed to mark notifications as read:', notifErr)
    }

    await auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: appointmentId,
      metadata: { status: 'needs_note' },
      req: request,
    })

    // Trigger off-session charge against patient's saved card (non-blocking)
    attemptOffSessionCapture(
      db,
      appointmentId,
      appointment.id,
      appointment.patient_id,
      appointment.provider_id
    ).catch(err => {
      console.error('[Complete Appointment] Off-session capture promise rejected:', err)
    })

    console.log('[Complete Appointment] Updated appointment:', updatedAppointment)

    return NextResponse.json({
      success: true,
      appointment: {
        id: updatedAppointment.id,
        appointmentId: updatedAppointment.appointment_id,
        status: updatedAppointment.status,
        endedAt: updatedAppointment.ended_at,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Complete Appointment] Error:', error)
    return NextResponse.json(
      {
        error: 'Failed to complete appointment',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
