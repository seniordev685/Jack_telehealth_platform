import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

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

// GET /api/check-phone?phone=...&excludeUid=...
// Returns { available: boolean }
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const phone = url.searchParams.get('phone')?.trim()
  const excludeUid = url.searchParams.get('excludeUid')?.trim() || ''

  if (!phone) {
    return NextResponse.json({ error: 'Missing phone parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const db = getPool()

    const result = await db.query(`SELECT uid FROM users WHERE phone = $1 AND uid != $2 LIMIT 1`, [
      phone,
      excludeUid,
    ])

    return NextResponse.json({ available: result.rows.length === 0 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[check-phone] Error:', error)
    return NextResponse.json(
      { error: 'Failed to check phone availability', details: err.message },
      { status: 500 }
    )
  }
}
