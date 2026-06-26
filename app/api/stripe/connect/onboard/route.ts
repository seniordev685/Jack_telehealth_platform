/**
 * Stripe Connect Onboarding API
 * POST /api/stripe/connect/onboard
 * Creates or retrieves a Stripe Connect account and returns onboarding link
 */

import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { createConnectAccount, createOnboardingLink } from '@/lib/stripe/connect'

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

export async function POST(request: Request) {
  try {
    // Verify authentication
    const authorization = request.headers.get('Authorization')
    const token = authorization?.split('Bearer ')[1]

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const uid = decodedToken.uid

    // Get the request URL for generating return/refresh URLs
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

    const db = getPool()

    // Get provider details
    const providerQuery = `
      SELECT 
        pp.provider_id,
        pp.stripe_connect_account_id,
        pp.stripe_connect_status,
        u.email,
        u.display_name
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE pp.provider_id = $1
    `

    const providerResult = await db.query(providerQuery, [uid])

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
    }

    const provider = providerResult.rows[0]
    let accountId = provider.stripe_connect_account_id

    // Create Connect account if doesn't exist
    if (!accountId) {
      const result = await createConnectAccount(provider.email, provider.display_name || 'Provider')

      if (!result.success) {
        return NextResponse.json(
          { error: 'Failed to create Stripe account', details: result.error },
          { status: 500 }
        )
      }

      accountId = result.accountId

      // Save to database
      await db.query(
        `UPDATE provider_profiles 
         SET stripe_connect_account_id = $1, 
             stripe_connect_status = 'pending',
             updated_at = NOW()
         WHERE provider_id = $2`,
        [accountId, uid]
      )
    }

    // Create onboarding link
    const onboardingResult = await createOnboardingLink(
      accountId,
      `${baseUrl}/dashboard/provider/settings?tab=billing&stripe=refresh`,
      `${baseUrl}/dashboard/provider/settings?tab=billing&stripe=success`
    )

    if (!onboardingResult.success) {
      return NextResponse.json(
        { error: 'Failed to create onboarding link', details: onboardingResult.error },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      url: onboardingResult.url,
      accountId,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Stripe Connect onboarding error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
