import { NextRequest, NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe/config'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'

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
 * Generate a SetupIntent clientSecret to securely collect payment methods
 * POST /api/stripe/payment-methods/setup-intent
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const patientId = decodedToken.uid

    const db = getPool()
    const userCheck = await db.query(
      `SELECT user_type, email, display_name FROM users WHERE uid = $1`,
      [patientId]
    )

    if (userCheck.rows.length === 0 || userCheck.rows[0].user_type !== 'patient') {
      return NextResponse.json(
        { error: 'Only patients can create payment methods' },
        { status: 403 }
      )
    }

    const { email, display_name: name } = userCheck.rows[0]

    const stripe = getStripe()

    // Get or create Stripe customer
    let stripeCustomerId: string | null = null
    const patientProfile = await db.query(
      `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
      [patientId]
    )

    if (patientProfile.rows.length > 0 && patientProfile.rows[0].stripe_customer_id) {
      stripeCustomerId = patientProfile.rows[0].stripe_customer_id
    } else {
      const customer = await stripe.customers.create({
        email,
        name,
        metadata: {
          patient_id: patientId,
        },
      })

      stripeCustomerId = customer.id

      await db.query(
        `INSERT INTO patient_profiles (patient_id, stripe_customer_id, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (patient_id) DO UPDATE SET
           stripe_customer_id = $2,
           updated_at = NOW()`,
        [patientId, stripeCustomerId]
      )
    }

    // Create a SetupIntent
    const setupIntent = await stripe.setupIntents.create({
      customer: stripeCustomerId ?? undefined,
      payment_method_types: ['card'],
      usage: 'off_session',
      metadata: {
        patient_id: patientId,
      },
    })

    return NextResponse.json({
      success: true,
      clientSecret: setupIntent.client_secret,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating SetupIntent:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to initialize payment method setup' },
      { status: 500 }
    )
  }
}
