/**
 * Payment Intent Confirmation API
 * POST /api/payments/confirm
 * Confirms a Payment Intent and updates records
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { getStripe } from '@/lib/stripe/config'
import { auditLog } from '@/lib/audit/logger'
import { sendPaymentReceiptEmail } from '@/lib/notifications/email'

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
    const patientId = decodedToken.uid

    const body = await request.json()
    const { paymentIntentId } = body

    if (!paymentIntentId) {
      return NextResponse.json(
        { error: 'Missing required field: paymentIntentId' },
        { status: 400 }
      )
    }

    const db = getPool()
    const stripe = getStripe()

    // Retrieve the Payment Intent from Stripe
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)

    if (!paymentIntent) {
      return NextResponse.json({ error: 'Payment Intent not found' }, { status: 404 })
    }

    // Get appointment with insurance data and billing data
    const appointmentQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.provider_id,
        a.patient_id,
        a.scheduled_at,
        a.copay_amount,
        a.payment_status,
        pb.amount as billing_amount,
        pb.copay_amount as billing_copay,
        pb.status as billing_status,
        pp.base_rate,
        pat.primary_insurance,
        pat.insurance_tier,
        u_pat.email as patient_email,
        u_prov.display_name as provider_name
      FROM appointments a
      LEFT JOIN patient_billing pb ON pb.appointment_id = a.id
      LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
      LEFT JOIN users u_pat ON a.patient_id = u_pat.uid
      LEFT JOIN users u_prov ON a.provider_id = u_prov.uid
      WHERE a.stripe_payment_intent_id = $1
    `

    const appointmentResult = await db.query(appointmentQuery, [paymentIntentId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found for this payment' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    await auditLog(db, {
      userId: patientId,
      action: 'WRITE',
      resourceType: 'payment',
      resourceId: paymentIntentId,
      metadata: { appointmentId: appointment.appointment_id },
      req: request,
    })

    // Verify patient authorization
    if (appointment.patient_id !== patientId) {
      return NextResponse.json({ error: 'Unauthorized to confirm this payment' }, { status: 403 })
    }

    // Check payment intent status
    if (paymentIntent.status !== 'succeeded') {
      return NextResponse.json(
        {
          error: `Payment not successful. Status: ${paymentIntent.status}`,
          status: paymentIntent.status,
        },
        { status: 400 }
      )
    }

    // Get the copay amount that was actually paid
    const copayAmountPaid = paymentIntent.amount / 100 || appointment.copay_amount || 0

    // Calculate full session price based on insurance or provider base rate
    let fullSessionPrice = copayAmountPaid // Default to what was paid

    if (appointment.primary_insurance) {
      try {
        // Import shadow claim calculator
        const { getInsuranceRate } = await import('@/lib/insurance/shadow-claim')
        const insuranceRate = getInsuranceRate(appointment.primary_insurance.toLowerCase())

        if (insuranceRate) {
          // For insurance patients, full session price is the insurance base rate
          fullSessionPrice = insuranceRate.baseRate
          console.log(
            `[Payment Confirm] Insurance patient: ${appointment.primary_insurance}, Full price: $${fullSessionPrice}, Copay paid: $${copayAmountPaid}`
          )
        } else {
          // Unknown insurance - use provider's base rate
          fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
          console.log(
            `[Payment Confirm] Unknown insurance, using provider base rate: $${fullSessionPrice}`
          )
        }
      } catch (error) {
        console.warn(`[Payment Confirm] Error calculating insurance rate:`, error)
        fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
      }
    } else {
      // Non-insurance patient - amount paid is the full session price
      fullSessionPrice = copayAmountPaid
      console.log(`[Payment Confirm] Non-insurance patient, full price: $${fullSessionPrice}`)
    }

    // Update appointment status to "paid" and save copay amount
    await db.query(
      `UPDATE appointments 
       SET 
         payment_status = 'paid',
         copay_amount = $2,
         updated_at = NOW()
       WHERE appointment_id = $1`,
      [appointment.appointment_id, copayAmountPaid]
    )

    // Check if billing record already exists
    const existingBillingResult = await db.query(
      `SELECT id FROM patient_billing WHERE appointment_id = $1`,
      [appointment.id]
    )

    if (existingBillingResult.rows.length > 0) {
      // Update existing billing record
      await db.query(
        `UPDATE patient_billing 
         SET amount = $2,
             copay_amount = $3,
             insurance_provider = $4,
             stripe_payment_intent_id = $5,
         status = 'paid',
         paid_at = NOW()
       WHERE appointment_id = $1`,
        [
          appointment.id,
          fullSessionPrice,
          copayAmountPaid,
          appointment.primary_insurance || null,
          paymentIntentId,
        ]
      )
      console.log(
        `[Payment Confirm] Updated existing billing record for appointment ${appointment.id}`
      )
    } else {
      // Create new patient billing record
      await db.query(
        `INSERT INTO patient_billing (
          billing_id,
          patient_id,
          appointment_id,
          amount,
          copay_amount,
          insurance_provider,
          stripe_payment_intent_id,
          status,
          paid_at,
          created_at
        ) VALUES (
          gen_random_uuid(),
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          'paid',
          NOW(),
          NOW()
        )`,
        [
          appointment.patient_id,
          appointment.id,
          fullSessionPrice, // Full session price
          copayAmountPaid, // What patient actually paid
          appointment.primary_insurance || null,
          paymentIntentId,
        ]
      )
      console.log(`[Payment Confirm] Created new billing record for appointment ${appointment.id}`)
    }

    // Calculate platform fee from FULL session price (10%)
    const platformFee = Math.round(fullSessionPrice * 0.1 * 100) / 100
    const providerEarnings = fullSessionPrice - platformFee

    console.log(
      `[Payment Confirm] Payment breakdown - Full: $${fullSessionPrice}, Copay: $${copayAmountPaid}, Platform Fee: $${platformFee}, Provider Earns: $${providerEarnings}`
    )

    // Create provider ledger entry using integer appointment ID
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
      )
      SELECT 
        gen_random_uuid(),
        $1,
        $2,
        $3,
        'session',
        'cleared',
        NOW(),
        NOW()
      WHERE NOT EXISTS (
        SELECT 1 FROM provider_ledger 
        WHERE provider_id = $1 
        AND appointment_id = $2
      )`,
      [appointment.provider_id, appointment.id, providerEarnings]
    )

    console.log(`[Payment Confirm] Appointment ${appointment.appointment_id} payment confirmed`)
    console.log(`[Payment Confirm] Provider ledger updated with $${providerEarnings}`)

    if (appointment.patient_email) {
      const apptDate = appointment.scheduled_at
        ? new Date(appointment.scheduled_at).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        : 'your recent session'
      sendPaymentReceiptEmail(
        appointment.patient_email,
        Math.round(copayAmountPaid * 100),
        apptDate,
        appointment.provider_name || 'your provider'
      ).catch(err => console.error('[Payment Confirm] Receipt email error:', err))
    }

    return NextResponse.json({
      success: true,
      message: 'Payment confirmed successfully',
      transaction: {
        appointmentId: appointment.appointment_id,
        fullSessionPrice: fullSessionPrice,
        copayPaid: copayAmountPaid,
        platformFee: platformFee,
        providerEarnings,
        status: 'completed',
        paymentIntentId,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Payment Confirm] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
