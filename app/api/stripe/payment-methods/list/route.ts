import { NextRequest, NextResponse } from 'next/server'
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
 * List payment methods for a patient
 * GET /api/stripe/payment-methods/list
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const patientId = decodedToken.uid

    const db = getPool()

    // Fetch payment methods from database
    const result = await db.query(
      `SELECT 
        id,
        payment_method_id,
        card_type,
        last4,
        expiry_month,
        expiry_year,
        cardholder_name,
        is_default,
        stripe_payment_method_id
      FROM patient_payment_methods
      WHERE patient_id = $1
      ORDER BY is_default DESC, created_at DESC`,
      [patientId]
    )

    interface PaymentMethodRow {
      id: string | number
      card_type?: string | null
      last4?: string | null
      expiry_month?: number | string | null
      expiry_year?: number | string | null
      is_default?: boolean | null
      cardholder_name?: string | null
      stripe_payment_method_id?: string | null
    }
    const paymentMethods = result.rows.map((row: PaymentMethodRow) => ({
      id: String(row.id),
      type: row.card_type,
      last4: row.last4,
      expiry: `${String(row.expiry_month).padStart(2, '0')}/${String(row.expiry_year).slice(-2)}`,
      isDefault: row.is_default || false,
      cardholderName: row.cardholder_name || null,
      stripePaymentMethodId: row.stripe_payment_method_id,
    }))

    return NextResponse.json({ paymentMethods })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error listing payment methods:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to list payment methods' },
      { status: 500 }
    )
  }
}
