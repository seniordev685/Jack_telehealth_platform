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

/**
 * Disconnect Cal.com account for a provider
 * Removes OAuth tokens and Cal.com credentials from database
 */
export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const providerId = searchParams.get('providerId')

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
    }

    const db = getPool()

    // Clear Cal.com credentials and tokens
    const updateQuery = `
      UPDATE provider_profiles
      SET 
        cal_com_username = NULL,
        cal_com_access_token = NULL,
        cal_com_refresh_token = NULL,
        cal_com_api_key = NULL,
        updated_at = NOW()
      WHERE provider_id = $1
    `

    await db.query(updateQuery, [providerId])

    // Also delete from calcom_connections table if it exists
    try {
      await db.query(`DELETE FROM calcom_connections WHERE provider_id = $1`, [providerId])
    } catch (_error) {
      // Table might not exist, ignore error
      console.log('[Cal.com Disconnect] calcom_connections table not found or already cleared')
    }

    console.log(`[Cal.com] Disconnected for provider: ${providerId}`)

    return NextResponse.json({
      success: true,
      message: 'Cal.com account disconnected successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Cal.com Disconnect] Error:', err)
    return NextResponse.json(
      {
        error: 'Failed to disconnect Cal.com account',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
