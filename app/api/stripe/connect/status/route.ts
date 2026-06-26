/**
 * Stripe Connect Status API
 * GET /api/stripe/connect/status
 * Returns current Stripe Connect account status for provider
 */

import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { getAccountStatus } from '@/lib/stripe/connect'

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

export async function GET(request: Request) {
  try {
    // Verify authentication
    const authorization = request.headers.get('Authorization')
    const token = authorization?.split('Bearer ')[1]

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const uid = decodedToken.uid

    const db = getPool()

    // Get provider's Stripe Connect account
    const providerQuery = `
      SELECT 
        stripe_connect_account_id,
        stripe_connect_status,
        stripe_onboarding_complete,
        stripe_charges_enabled,
        stripe_payouts_enabled,
        stripe_connected_at
      FROM provider_profiles
      WHERE provider_id = $1
    `

    const providerResult = await db.query(providerQuery, [uid])

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
    }

    const provider = providerResult.rows[0]

    if (!provider.stripe_connect_account_id) {
      return NextResponse.json({
        connected: false,
        status: 'not_connected',
      })
    }

    // Get latest status from Stripe
    const statusResult = await getAccountStatus(provider.stripe_connect_account_id)

    if (!statusResult.success || !statusResult.status) {
      return NextResponse.json(
        {
          error: 'Failed to get account status',
          details: statusResult.error || 'No status returned',
        },
        { status: 500 }
      )
    }

    const stripeStatus = statusResult.status

    // Update database with latest info
    const newStatus =
      stripeStatus.charges_enabled && stripeStatus.payouts_enabled
        ? 'active'
        : stripeStatus.details_submitted
          ? 'pending'
          : 'incomplete'

    await db.query(
      `UPDATE provider_profiles 
       SET 
         stripe_connect_status = $1,
         stripe_onboarding_complete = $2,
         stripe_charges_enabled = $3,
         stripe_payouts_enabled = $4,
         stripe_details_submitted = $5,
         stripe_connected_at = COALESCE(stripe_connected_at, NOW()),
         updated_at = NOW()
       WHERE provider_id = $6`,
      [
        newStatus,
        stripeStatus.details_submitted,
        stripeStatus.charges_enabled,
        stripeStatus.payouts_enabled,
        stripeStatus.details_submitted,
        uid,
      ]
    )

    return NextResponse.json({
      connected: true,
      status: newStatus,
      charges_enabled: stripeStatus.charges_enabled,
      payouts_enabled: stripeStatus.payouts_enabled,
      details_submitted: stripeStatus.details_submitted,
      requirements: stripeStatus.requirements,
      email: stripeStatus.email,
      accountId: stripeStatus.id,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Stripe Connect status error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
