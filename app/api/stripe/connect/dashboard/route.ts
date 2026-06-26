/**
 * Stripe Connect Dashboard Link API
 * POST /api/stripe/connect/dashboard
 * Creates a login link for provider to access their Stripe dashboard
 */

import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { createDashboardLink } from '@/lib/stripe/connect'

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

    const db = getPool()

    // Get provider's Stripe Connect account
    const providerQuery = `
      SELECT stripe_connect_account_id
      FROM provider_profiles
      WHERE provider_id = $1
    `

    const providerResult = await db.query(providerQuery, [uid])

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
    }

    const accountId = providerResult.rows[0].stripe_connect_account_id

    if (!accountId) {
      return NextResponse.json({ error: 'Stripe account not connected' }, { status: 400 })
    }

    // Create dashboard link
    const linkResult = await createDashboardLink(accountId)

    if (!linkResult.success) {
      return NextResponse.json(
        { error: 'Failed to create dashboard link', details: linkResult.error },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      url: linkResult.url,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Stripe dashboard link error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
