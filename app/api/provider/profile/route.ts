import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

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
 * PATCH - Update provider profile fields
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, timezone } = body

    if (!providerId) {
      return NextResponse.json({ error: 'Missing providerId' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()
    await db.query('SELECT 1') // Test connection

    // Build update query dynamically based on provided fields
    const updates: string[] = []
    const values: (string | string[] | number | boolean | undefined)[] = []
    let paramCount = 1

    if (timezone !== undefined) {
      updates.push(`timezone = $${paramCount++}`)
      values.push(timezone)
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
    }

    // Add providerId as the last parameter
    values.push(providerId)

    const updateQuery = `
      UPDATE provider_profiles
      SET ${updates.join(', ')}, updated_at = NOW()
      WHERE provider_id = $${paramCount}
      RETURNING provider_id, timezone
    `

    const result = await db.query(updateQuery, values)

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
    }

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'provider_profile',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json({
      success: true,
      profile: result.rows[0],
    })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined }
    console.error('Error updating provider profile:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
    })

    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to update provider profile',
      },
      { status: 500 }
    )
  }
}
