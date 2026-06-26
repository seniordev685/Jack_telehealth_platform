import { NextRequest, NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe/config'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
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
 * Create a Stripe Connect account for a provider
 * POST /api/stripe/connect/create-account
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    // Verify user is a provider
    const db = getPool()
    const userCheck = await db.query(`SELECT user_type FROM users WHERE uid = $1`, [providerId])

    if (userCheck.rows.length === 0 || userCheck.rows[0].user_type !== 'provider') {
      return NextResponse.json(
        { error: 'Only providers can create Stripe Connect accounts' },
        { status: 403 }
      )
    }

    // Check if provider already has a Stripe account
    const existingAccount = await db.query(
      `SELECT stripe_account_id FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (existingAccount.rows.length > 0 && existingAccount.rows[0].stripe_account_id) {
      return NextResponse.json(
        { error: 'Provider already has a Stripe Connect account' },
        { status: 400 }
      )
    }

    const stripe = getStripe()
    const body = await request.json()
    const { email, country = 'US', type = 'express' } = body

    // Get provider email if not provided
    let providerEmail = email
    if (!providerEmail) {
      const userResult = await db.query(`SELECT email FROM users WHERE uid = $1`, [providerId])
      if (userResult.rows.length > 0) {
        providerEmail = userResult.rows[0].email
      }
    }

    if (!providerEmail) {
      return NextResponse.json({ error: 'Provider email is required' }, { status: 400 })
    }

    // Create Stripe Connect account
    const account = await stripe.accounts.create({
      type: type as 'express' | 'standard' | 'custom',
      country,
      email: providerEmail,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: {
        provider_id: providerId,
      },
    })

    // Save Stripe account ID to database
    await db.query(
      `UPDATE provider_profiles 
       SET stripe_account_id = $1, updated_at = NOW() 
       WHERE provider_id = $2`,
      [account.id, providerId]
    )

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'stripe_connect_account',
      resourceId: account.id,
      req: request,
    })

    return NextResponse.json({
      accountId: account.id,
      type: account.type,
      email: account.email,
      country: account.country,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating Stripe Connect account:', err)

    // Handle specific Stripe Connect errors
    let errorMessage = err.message || 'Failed to create Stripe Connect account'
    let statusCode = 500

    interface StripeError {
      type?: string
      message?: string
    }
    if ('type' in err && (err as StripeError).type === 'StripeInvalidRequestError') {
      // Check if it's the Connect not enabled error
      if (err.message?.includes('signed up for Connect')) {
        errorMessage =
          'Stripe Connect is not enabled on your Stripe account. Please enable it in your Stripe Dashboard: https://dashboard.stripe.com/settings/connect'
        statusCode = 400
      } else {
        errorMessage = err.message || 'Invalid request to Stripe'
        statusCode = 400
      }
    }

    return NextResponse.json({ error: errorMessage }, { status: statusCode })
  }
}
