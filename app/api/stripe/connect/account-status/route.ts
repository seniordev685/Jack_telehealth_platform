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
 * Get Stripe Connect account status
 * GET /api/stripe/connect/account-status
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    const db = getPool()

    // Get provider's Stripe account ID
    const providerResult = await db.query(
      `SELECT stripe_account_id FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (providerResult.rows.length === 0 || !providerResult.rows[0].stripe_account_id) {
      return NextResponse.json({
        connected: false,
        accountId: null,
        detailsSubmitted: false,
        chargesEnabled: false,
        payoutsEnabled: false,
      })
    }

    const stripeAccountId = providerResult.rows[0].stripe_account_id
    const stripe = getStripe()

    // Retrieve account details from Stripe
    const account = await stripe.accounts.retrieve(stripeAccountId)

    return NextResponse.json({
      connected: true,
      accountId: account.id,
      detailsSubmitted: account.details_submitted,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      email: account.email,
      country: account.country,
      type: account.type,
      requirements: account.requirements,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error fetching Stripe account status:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch account status' },
      { status: 500 }
    )
  }
}
