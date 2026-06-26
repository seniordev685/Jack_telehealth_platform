/**
 * Payment Intent Creation API
 * POST /api/payments/create-intent
 * Creates a Stripe Payment Intent for appointment payment
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { getStripe, calculatePlatformFee } from '@/lib/stripe/config'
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
    const { amount, currency = 'usd', appointmentId, providerId } = body

    // Validate required fields
    if (!amount || !appointmentId || !providerId) {
      return NextResponse.json(
        { error: 'Missing required fields: amount, appointmentId, providerId' },
        { status: 400 }
      )
    }

    const db = getPool()
    const stripe = getStripe()

    // Get appointment details
    const appointmentQuery = `
      SELECT 
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.status,
        a.scheduled_at,
        a.duration,
        pp.stripe_connect_account_id,
        u_patient.email as patient_email,
        u_patient.display_name as patient_name,
        u_provider.display_name as provider_name
      FROM appointments a
      LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      LEFT JOIN users u_patient ON a.patient_id = u_patient.uid
      LEFT JOIN users u_provider ON a.provider_id = u_provider.uid
      WHERE a.appointment_id = $1
    `

    const appointmentResult = await db.query(appointmentQuery, [appointmentId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    // Verify patient authorization
    if (appointment.patient_id !== patientId) {
      return NextResponse.json(
        { error: 'Unauthorized to pay for this appointment' },
        { status: 403 }
      )
    }

    // Check if provider has Stripe connected
    if (!appointment.stripe_connect_account_id) {
      return NextResponse.json(
        { error: 'Provider has not connected their Stripe account' },
        { status: 400 }
      )
    }

    // Get or create Stripe customer for patient
    let customerId: string | undefined
    const patientProfile = await db.query(
      `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
      [patientId]
    )

    if (patientProfile.rows.length > 0 && patientProfile.rows[0].stripe_customer_id) {
      customerId = patientProfile.rows[0].stripe_customer_id
    } else {
      // Create Stripe customer
      const customer = await stripe.customers.create({
        email: appointment.patient_email,
        name: appointment.patient_name,
        metadata: {
          patient_id: patientId,
        },
      })

      customerId = customer.id

      // Save to database
      await db.query(
        `INSERT INTO patient_profiles (patient_id, stripe_customer_id, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (patient_id) DO UPDATE SET
           stripe_customer_id = $2,
           updated_at = NOW()`,
        [patientId, customerId]
      )
    }

    // Calculate amounts
    const amountInCents = Math.round(amount * 100)
    const platformFee = calculatePlatformFee(amount)

    // Create Payment Intent
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency,
      customer: customerId,
      automatic_payment_methods: {
        enabled: true,
      },
      application_fee_amount: platformFee,
      on_behalf_of: appointment.stripe_connect_account_id,
      transfer_data: {
        destination: appointment.stripe_connect_account_id,
      },
      metadata: {
        appointment_id: appointmentId,
        provider_id: providerId,
        patient_id: patientId,
        provider_name: appointment.provider_name,
        patient_name: appointment.patient_name,
      },
      description: `Therapy session with ${appointment.provider_name}`,
    })

    // Update appointment with payment intent ID
    await db.query(
      `UPDATE appointments
       SET stripe_payment_intent_id = $2,
           updated_at = NOW()
       WHERE appointment_id = $1`,
      [appointmentId, paymentIntent.id]
    )

    await auditLog(db, {
      userId: patientId,
      action: 'WRITE',
      resourceType: 'payment',
      resourceId: paymentIntent.id,
      metadata: { appointmentId, providerId, amountInCents },
      req: request,
    })

    console.log(`[Payment Intent] Created for appointment ${appointmentId}: ${paymentIntent.id}`)

    return NextResponse.json({
      success: true,
      paymentIntent: {
        id: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
        amount: amountInCents / 100,
        platformFee: platformFee / 100,
        providerAmount: (amountInCents - platformFee) / 100,
        currency: paymentIntent.currency,
        status: paymentIntent.status,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Payment Intent] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
