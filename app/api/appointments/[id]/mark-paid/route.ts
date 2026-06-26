/**
 * Manual Payment Status Update API
 * POST /api/appointments/[id]/mark-paid
 * Manually marks an appointment as paid (for missed webhooks or manual payments)
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import Stripe from 'stripe'
import { auth } from '@/lib/firebase/admin'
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

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // Verify authentication
    const authorization = request.headers.get('Authorization')
    const token = authorization?.split('Bearer ')[1]

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    const { id: appointmentId } = await params

    if (!appointmentId) {
      return NextResponse.json({ error: 'Missing appointmentId' }, { status: 400 })
    }

    const db = getPool()

    // Get appointment details with insurance info
    const appointmentResult = await db.query(
      `SELECT 
        a.id,
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.payment_status,
        a.copay_amount,
        a.stripe_payment_intent_id,
        pp.stripe_connect_account_id,
        pp.base_rate,
        pat.primary_insurance,
        pat.insurance_tier
       FROM appointments a
       LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
       LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
       WHERE a.appointment_id = $1`,
      [appointmentId]
    )

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    await auditLog(db, {
      userId,
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: appointmentId,
      metadata: { action: 'mark_paid' },
      req: request,
    })

    // Verify user is patient or provider of this appointment
    if (appointment.patient_id !== userId && appointment.provider_id !== userId) {
      return NextResponse.json(
        { error: 'Unauthorized to modify this appointment' },
        { status: 403 }
      )
    }

    // Check if already paid
    if (appointment.payment_status === 'paid') {
      return NextResponse.json({
        success: true,
        message: 'Appointment already marked as paid',
        alreadyPaid: true,
      })
    }

    // Require a Stripe payment intent to exist and be in succeeded state
    // This prevents patients from fraudulently marking appointments as paid
    if (!appointment.stripe_payment_intent_id) {
      return NextResponse.json(
        { error: 'No payment found for this appointment. Please complete payment first.' },
        { status: 400 }
      )
    }

    const stripe = getStripe()
    if (!stripe) {
      return NextResponse.json({ error: 'Payment system not configured' }, { status: 500 })
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(appointment.stripe_payment_intent_id)
    if (paymentIntent.status !== 'succeeded') {
      return NextResponse.json(
        {
          error: `Payment not completed. Stripe status: ${paymentIntent.status}. Please complete payment first.`,
        },
        { status: 400 }
      )
    }

    // Calculate full session price and copay based on insurance or provider base rate
    const providerBaseRate = parseFloat(appointment.base_rate || '0') || 0
    let fullSessionPrice = providerBaseRate
    let copayAmountPaid = providerBaseRate // Default: no insurance = full price

    console.log(
      `[Manual Payment] Starting calculation - Provider Base Rate: $${providerBaseRate}, Insurance: ${appointment.primary_insurance || 'None'}`
    )

    if (appointment.primary_insurance && appointment.primary_insurance !== 'none') {
      try {
        // Import shadow claim calculator
        const { calculateShadowClaim, getInsuranceRate } =
          await import('@/lib/insurance/shadow-claim')
        const insuranceRate = getInsuranceRate(appointment.primary_insurance.toLowerCase())

        if (insuranceRate) {
          fullSessionPrice = insuranceRate.baseRate
          // Calculate copay based on insurance tier
          copayAmountPaid = calculateShadowClaim(
            appointment.primary_insurance.toLowerCase(),
            providerBaseRate,
            appointment.insurance_tier || 'basic'
          )
          console.log(
            `[Manual Payment] Insurance patient: ${appointment.primary_insurance}, Full price: $${fullSessionPrice}, Copay: $${copayAmountPaid}`
          )
        } else {
          fullSessionPrice = providerBaseRate
          copayAmountPaid = providerBaseRate
          console.log(
            `[Manual Payment] Unknown insurance, using provider base rate: $${fullSessionPrice}`
          )
        }
      } catch (error) {
        console.warn(`[Manual Payment] Error calculating insurance rate:`, error)
        fullSessionPrice = providerBaseRate
        copayAmountPaid = providerBaseRate
      }
    } else {
      // No insurance - use provider base rate
      fullSessionPrice = providerBaseRate
      copayAmountPaid = providerBaseRate
      console.log(`[Manual Payment] Non-insurance patient, full price: $${fullSessionPrice}`)
    }

    // Validate we have a valid price
    if (!fullSessionPrice || fullSessionPrice <= 0) {
      console.error(`[Manual Payment] Invalid session price calculated: $${fullSessionPrice}`)
      return NextResponse.json(
        { error: 'Unable to calculate session price. Please contact support.' },
        { status: 400 }
      )
    }

    // Update appointment payment status and copay amount
    await db.query(
      `UPDATE appointments 
       SET payment_status = 'paid',
           copay_amount = $2,
           updated_at = NOW()
       WHERE appointment_id = $1`,
      [appointmentId, copayAmountPaid]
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
             status = 'paid',
             paid_at = NOW()
         WHERE appointment_id = $1`,
        [appointment.id, fullSessionPrice, copayAmountPaid, appointment.primary_insurance || null]
      )
      console.log(
        `[Manual Payment] Updated existing billing record for appointment ${appointment.id}`
      )
    } else {
      // Create new patient_billing record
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
          copayAmountPaid, // What patient paid (copay)
          appointment.primary_insurance || null,
          appointment.stripe_payment_intent_id,
        ]
      )
      console.log(`[Manual Payment] Created new billing record for appointment ${appointment.id}`)
    }

    // Calculate platform fee from FULL session price (10%)
    const platformFee = Math.round(fullSessionPrice * 0.1 * 100) / 100
    const providerEarnings = fullSessionPrice - platformFee

    console.log(
      `[Manual Payment] Payment breakdown - Full: $${fullSessionPrice}, Copay: $${copayAmountPaid}, Platform Fee: $${platformFee}, Provider Earns: $${providerEarnings}`
    )

    // Check if provider ledger entry already exists
    const existingLedgerResult = await db.query(
      `SELECT id FROM provider_ledger 
       WHERE provider_id = $1 AND appointment_id = $2`,
      [appointment.provider_id, appointment.id]
    )

    if (existingLedgerResult.rows.length === 0) {
      // Create provider ledger entry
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
          $1::text,
          $2::integer,
          $3::numeric,
          'session',
          'cleared',
          NOW(),
          NOW()
        )`,
        [appointment.provider_id, appointment.id, providerEarnings]
      )
      console.log(
        `[Manual Payment] Created provider ledger entry for appointment ${appointment.id}`
      )
    } else {
      console.log(
        `[Manual Payment] Provider ledger entry already exists for appointment ${appointment.id}`
      )
    }

    console.log(`[Manual Payment] Appointment ${appointmentId} marked as paid`)
    console.log(
      `[Manual Payment] Provider earnings: $${providerEarnings} (from full price: $${fullSessionPrice})`
    )

    return NextResponse.json({
      success: true,
      message: 'Appointment marked as paid successfully',
      appointmentId,
      fullSessionPrice,
      copayPaid: copayAmountPaid,
      providerEarnings,
      platformFee,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Manual Payment] Error:', err)
    return NextResponse.json(
      { error: 'Failed to mark appointment as paid', details: err.message },
      { status: 500 }
    )
  }
}
