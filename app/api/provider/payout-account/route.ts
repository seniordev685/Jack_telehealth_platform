import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface PayoutAccountApiResponse {
  account: {
    id: number
    bankName: string
    accountType: string
    last4: string
    isVerified: boolean
    isDefault: boolean
  } | null
  nextPayoutDate: string
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider Payout Account DB query timeout after ${ms}ms: ${label}`)
      reject(err)
    }, ms)

    promise
      .then(value => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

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
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        account: null,
        nextPayoutDate: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)
          .toISOString()
          .split('T')[0],
      },
      { status: 200 }
    )
  }

  try {
    const pool = getPool()

    // Fetch default payout account for provider
    const accountQuery = `
      SELECT 
        id,
        bank_name,
        account_type,
        last4,
        is_verified,
        is_default
      FROM provider_payout_accounts
      WHERE provider_id = $1
        AND is_default = true
      ORDER BY created_at DESC
      LIMIT 1
    `

    const accountResult = await withTimeout(
      pool.query(accountQuery, [providerId]),
      10000,
      'fetch_payout_account'
    )

    let account = null
    if (accountResult.rows.length > 0) {
      const row = accountResult.rows[0]
      account = {
        id: row.id,
        bankName: row.bank_name,
        accountType: row.account_type,
        last4: row.last4,
        isVerified: row.is_verified || false,
        isDefault: row.is_default || false,
      }
    }

    // Calculate next payout date (first of next month)
    const now = new Date()
    const nextPayoutDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)

    const response: PayoutAccountApiResponse = {
      account,
      nextPayoutDate: nextPayoutDate.toISOString().split('T')[0],
    }

    auditLog(pool, {
      userId: providerId,
      action: 'READ',
      resourceType: 'payout_account',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json(response)
  } catch (error) {
    console.error('Error fetching provider payout account:', error)
    // Return null account if table doesn't exist yet
    const now = new Date()
    const nextPayoutDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    return NextResponse.json(
      {
        account: null,
        nextPayoutDate: nextPayoutDate.toISOString().split('T')[0],
      },
      { status: 200 }
    )
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  try {
    const body = await request.json()
    const { bankName, accountType, last4, routingNumber, isVerified, isDefault } = body

    if (!bankName || !accountType || !last4) {
      return NextResponse.json(
        { error: 'Missing required fields: bankName, accountType, last4' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const pool = getPool()

    // If setting as default, unset other default accounts
    if (isDefault) {
      await pool.query(
        `UPDATE provider_payout_accounts SET is_default = false WHERE provider_id = $1`,
        [providerId]
      )
    }

    // Insert new payout account
    const insertQuery = `
      INSERT INTO provider_payout_accounts (
        provider_id,
        bank_name,
        account_type,
        last4,
        routing_number,
        is_verified,
        is_default
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (provider_id, last4, routing_number) 
      DO UPDATE SET
        bank_name = EXCLUDED.bank_name,
        account_type = EXCLUDED.account_type,
        is_verified = EXCLUDED.is_verified,
        is_default = EXCLUDED.is_default,
        updated_at = CURRENT_TIMESTAMP
      RETURNING id, bank_name, account_type, last4, is_verified, is_default
    `

    const result = await pool.query(insertQuery, [
      providerId,
      bankName,
      accountType,
      last4,
      routingNumber || null,
      isVerified || false,
      isDefault !== false, // Default to true if not specified
    ])

    auditLog(pool, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'payout_account',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json({
      success: true,
      account: {
        id: result.rows[0].id,
        bankName: result.rows[0].bank_name,
        accountType: result.rows[0].account_type,
        last4: result.rows[0].last4,
        isVerified: result.rows[0].is_verified,
        isDefault: result.rows[0].is_default,
      },
    })
  } catch (error) {
    console.error('Error creating/updating provider payout account:', error)
    return NextResponse.json(
      {
        error: 'Failed to save payout account',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
