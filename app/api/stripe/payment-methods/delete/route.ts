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
 * Delete a payment method
 * DELETE /api/stripe/payment-methods/delete
 */
export async function DELETE(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const patientId = decodedToken.uid

    const url = new URL(request.url)
    const paymentMethodId = url.searchParams.get('id')

    if (!paymentMethodId) {
      return NextResponse.json({ error: 'Payment method ID is required' }, { status: 400 })
    }

    const db = getPool()

    // Get payment method details
    const result = await db.query(
      `SELECT stripe_payment_method_id FROM patient_payment_methods 
       WHERE id = $1 AND patient_id = $2`,
      [paymentMethodId, patientId]
    )

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Payment method not found' }, { status: 404 })
    }

    const stripePaymentMethodId = result.rows[0].stripe_payment_method_id

    // Detach payment method from Stripe customer
    if (stripePaymentMethodId) {
      try {
        const stripe = getStripe()
        await stripe.paymentMethods.detach(stripePaymentMethodId)
      } catch (stripeError: unknown) {
        const err =
          stripeError instanceof Error ? stripeError : { code: undefined, message: 'Unknown error' }
        // If payment method is already detached, continue with database deletion
        if ('code' in err && err.code !== 'resource_missing') {
          console.error('Error detaching payment method from Stripe:', err)
        }
      }
    }

    // Delete from database
    await db.query(`DELETE FROM patient_payment_methods WHERE id = $1 AND patient_id = $2`, [
      paymentMethodId,
      patientId,
    ])

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error deleting payment method:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to delete payment method' },
      { status: 500 }
    )
  }
}
