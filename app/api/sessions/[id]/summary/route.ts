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
 * GET /api/sessions/[id]/summary
 * Returns the AI-generated session summary for a given appointment.
 * - Patients receive: patient_summary (plain language)
 * - Providers receive: clinical_summary + patient_summary
 * Query param: ?role=patient|provider
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id
    const { searchParams } = new URL(request.url)
    const role = searchParams.get('role') || 'patient'
    const uid = searchParams.get('uid') || ''

    if (!appointmentId) {
      return NextResponse.json({ error: 'Appointment ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ summary: null }, { status: 200 })
    }

    const db = getPool()

    const result = await db.query(
      `SELECT ss.patient_summary, ss.clinical_summary, ss.created_at
       FROM session_summaries ss
       JOIN appointments a ON ss.appointment_id = a.id
       WHERE a.appointment_id = $1
       LIMIT 1`,
      [appointmentId]
    )

    if (result.rows.length === 0) {
      return NextResponse.json({ summary: null }, { status: 200 })
    }

    const row = result.rows[0]

    await auditLog(db, {
      userId: uid || 'unknown',
      action: 'READ',
      resourceType: 'session_summary',
      resourceId: appointmentId,
      metadata: { role },
      req: request,
    })

    // Patients only get plain-language summary
    if (role === 'patient') {
      return NextResponse.json({
        summary: {
          patient: row.patient_summary,
          createdAt: row.created_at,
        },
      })
    }

    // Providers get both versions
    return NextResponse.json({
      summary: {
        clinical: row.clinical_summary,
        patient: row.patient_summary,
        createdAt: row.created_at,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Session Summary] Error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch session summary' },
      { status: 500 }
    )
  }
}
