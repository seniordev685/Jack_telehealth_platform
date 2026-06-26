import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error('DATABASE_URL is not configured')
    pool = new Pool({ connectionString })
  }
  return pool
}

/**
 * GET /api/provider/risk-flags?providerId=xxx
 * Returns unreviewed risk flags for the provider, newest first.
 * Each flag includes patient info and the session appointment ID.
 *
 * PATCH /api/provider/risk-flags
 * Body: { flagId } — marks a risk flag as reviewed.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const providerId = searchParams.get('providerId')

    if (!providerId) {
      return NextResponse.json({ error: 'providerId is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ riskFlags: [] }, { status: 200 })
    }

    const db = getPool()

    const result = await db.query(
      `SELECT
         rf.id,
         rf.appointment_id,
         rf.patient_id,
         rf.flags,
         rf.reviewed,
         rf.created_at,
         a.appointment_id AS appointment_uuid,
         u.display_name AS patient_name,
         u.first_name AS patient_first_name,
         u.last_name AS patient_last_name,
         u.avatar_url AS patient_avatar
       FROM risk_flags rf
       JOIN appointments a ON rf.appointment_id = a.id
       JOIN users u ON rf.patient_id = u.uid
       WHERE rf.provider_id = $1
       ORDER BY rf.reviewed ASC, rf.created_at DESC
       LIMIT 50`,
      [providerId]
    )

    const riskFlags = result.rows.map(row => ({
      id: row.id,
      appointmentId: row.appointment_uuid,
      patientId: row.patient_id,
      patientName:
        row.patient_name ||
        `${row.patient_first_name || ''} ${row.patient_last_name || ''}`.trim() ||
        'Patient',
      patientAvatar: row.patient_avatar,
      flags: row.flags,
      reviewed: row.reviewed,
      createdAt: row.created_at,
    }))

    await auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'risk_flag',
      metadata: { count: riskFlags.length },
      req: request,
    })

    return NextResponse.json({ riskFlags })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Risk Flags GET] Error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch risk flags' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const { flagId, providerId } = body

    if (!flagId || !providerId) {
      return NextResponse.json({ error: 'flagId and providerId are required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ success: true }, { status: 200 })
    }

    const db = getPool()

    await db.query(
      `UPDATE risk_flags
       SET reviewed = true, reviewed_at = NOW()
       WHERE id = $1 AND provider_id = $2`,
      [flagId, providerId]
    )

    await auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'risk_flag',
      resourceId: String(flagId),
      metadata: { reviewed: true },
      req: request,
    })

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Risk Flags PATCH] Error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to update risk flag' },
      { status: 500 }
    )
  }
}
