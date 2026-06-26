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
 * Create an account link for Stripe Connect onboarding
 * POST /api/stripe/connect/account-link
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

    const db = getPool()

    // Get provider's Stripe account ID
    const providerResult = await db.query(
      `SELECT stripe_account_id FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (providerResult.rows.length === 0 || !providerResult.rows[0].stripe_account_id) {
      return NextResponse.json(
        { error: 'Stripe Connect account not found. Please create an account first.' },
        { status: 404 }
      )
    }

    const stripeAccountId = providerResult.rows[0].stripe_account_id
    const stripe = getStripe()
    const body = await request.json()
    const { refresh_url, return_url } = body

    if (!refresh_url || !return_url) {
      return NextResponse.json(
        { error: 'refresh_url and return_url are required' },
        { status: 400 }
      )
    }

    // Create account link for onboarding
    const accountLink = await stripe.accountLinks.create({
      account: stripeAccountId,
      refresh_url,
      return_url,
      type: 'account_onboarding',
    })

    return NextResponse.json({
      url: accountLink.url,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating Stripe account link:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to create account link' },
      { status: 500 }
    )
  }
}
