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
 * Create a payment method for a patient
 * POST /api/stripe/payment-methods/create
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

    // Verify user is a patient
    const db = getPool()
    const userCheck = await db.query(`SELECT user_type FROM users WHERE uid = $1`, [patientId])

    if (userCheck.rows.length === 0 || userCheck.rows[0].user_type !== 'patient') {
      return NextResponse.json(
        { error: 'Only patients can create payment methods' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { paymentMethodId, setAsDefault = false } = body

    if (!paymentMethodId) {
      return NextResponse.json({ error: 'paymentMethodId is required' }, { status: 400 })
    }

    const stripe = getStripe()

    // Retrieve payment method from Stripe
    const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId)

    if (!paymentMethod || paymentMethod.type !== 'card') {
      return NextResponse.json({ error: 'Invalid payment method' }, { status: 400 })
    }

    // Get or create Stripe customer
    let stripeCustomerId: string | null = null
    const patientProfile = await db.query(
      `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
      [patientId]
    )

    if (patientProfile.rows.length > 0 && patientProfile.rows[0].stripe_customer_id) {
      stripeCustomerId = patientProfile.rows[0].stripe_customer_id
    } else {
      // Create Stripe customer
      const userResult = await db.query(`SELECT email, display_name FROM users WHERE uid = $1`, [
        patientId,
      ])
      const email = userResult.rows[0]?.email
      const name = userResult.rows[0]?.display_name

      const customer = await stripe.customers.create({
        email,
        name,
        metadata: {
          patient_id: patientId,
        },
      })

      stripeCustomerId = customer.id

      // Save customer ID to database
      await db.query(
        `INSERT INTO patient_profiles (patient_id, stripe_customer_id, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (patient_id) DO UPDATE SET
           stripe_customer_id = $2,
           updated_at = NOW()`,
        [patientId, stripeCustomerId]
      )
    }

    // Attach payment method to customer
    await stripe.paymentMethods.attach(paymentMethodId, {
      customer: stripeCustomerId || '',
    })

    // If set as default, update customer's default payment method
    if (setAsDefault) {
      await stripe.customers.update(stripeCustomerId || '', {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      })

      // Unset other default payment methods in database
      await db.query(
        `UPDATE patient_payment_methods SET is_default = false WHERE patient_id = $1`,
        [patientId]
      )
    }

    // Extract card details
    const card = paymentMethod.card
    if (!card) {
      return NextResponse.json({ error: 'Card details not found' }, { status: 400 })
    }

    // Save payment method to database
    const cardType = card.brand.charAt(0).toUpperCase() + card.brand.slice(1)
    const expiryMonth = card.exp_month
    const expiryYear = card.exp_year

    const insertResult = await db.query(
      `INSERT INTO patient_payment_methods (
        payment_method_id,
        patient_id,
        card_type,
        last4,
        expiry_month,
        expiry_year,
        cardholder_name,
        is_default,
        stripe_payment_method_id,
        created_at,
        updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
      RETURNING id`,
      [
        `pm_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        patientId,
        cardType,
        card.last4,
        expiryMonth,
        expiryYear,
        paymentMethod.billing_details?.name || null,
        setAsDefault,
        paymentMethodId,
      ]
    )

    return NextResponse.json({
      success: true,
      paymentMethod: {
        id: String(insertResult.rows[0].id),
        type: cardType,
        last4: card.last4,
        expiry: `${String(expiryMonth).padStart(2, '0')}/${String(expiryYear).slice(-2)}`,
        isDefault: setAsDefault,
        cardholderName: paymentMethod.billing_details?.name || null,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating payment method:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to create payment method' },
      { status: 500 }
    )
  }
}
