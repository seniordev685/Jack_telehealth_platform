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
 * Set a payment method as default
 * POST /api/stripe/payment-methods/set-default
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

    const body = await request.json()
    const { paymentMethodId } = body

    if (!paymentMethodId) {
      return NextResponse.json({ error: 'Payment method ID is required' }, { status: 400 })
    }

    const db = getPool()

    // Verify payment method belongs to patient
    const result = await db.query(
      `SELECT stripe_payment_method_id FROM patient_payment_methods 
       WHERE id = $1 AND patient_id = $2`,
      [paymentMethodId, patientId]
    )

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Payment method not found' }, { status: 404 })
    }

    const stripePaymentMethodId = result.rows[0].stripe_payment_method_id

    // Get patient's Stripe customer ID
    const patientProfile = await db.query(
      `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
      [patientId]
    )

    if (
      patientProfile.rows.length > 0 &&
      patientProfile.rows[0].stripe_customer_id &&
      stripePaymentMethodId
    ) {
      // Update customer's default payment method in Stripe
      const stripe = getStripe()
      await stripe.customers.update(patientProfile.rows[0].stripe_customer_id, {
        invoice_settings: {
          default_payment_method: stripePaymentMethodId,
        },
      })
    }

    // Unset all other default payment methods
    await db.query(`UPDATE patient_payment_methods SET is_default = false WHERE patient_id = $1`, [
      patientId,
    ])

    // Set this payment method as default
    await db.query(
      `UPDATE patient_payment_methods SET is_default = true, updated_at = NOW() 
       WHERE id = $1 AND patient_id = $2`,
      [paymentMethodId, patientId]
    )

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error setting default payment method:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to set default payment method' },
      { status: 500 }
    )
  }
}
