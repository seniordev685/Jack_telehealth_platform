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
 * GET /api/sessions/[id]/note
 * Fetches the clinical note for a session (read-only for patients)
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: appointmentId } = await params

    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      console.log('[Session Note API] DATABASE_URL not configured')
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Fetch the clinical note for this appointment
    const noteQuery = `
      SELECT 
        cn.note_id,
        cn.subjective,
        cn.objective,
        cn.assessment,
        cn.plan,
        cn.is_signed,
        cn.signed_at,
        cn.created_at,
        u.display_name as provider_name,
        u.first_name as provider_first_name,
        u.last_name as provider_last_name
      FROM clinical_notes cn
      INNER JOIN appointments a ON cn.appointment_id = a.id
      INNER JOIN users u ON cn.provider_id = u.uid
      WHERE a.appointment_id = $1
        AND cn.is_signed = true
      ORDER BY cn.created_at DESC
      LIMIT 1
    `

    const result = await db.query(noteQuery, [appointmentId])

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: 'Clinical note not found or not yet completed' },
        { status: 404 }
      )
    }

    const row = result.rows[0]
    const providerName =
      row.provider_name ||
      `${row.provider_first_name || ''} ${row.provider_last_name || ''}`.trim() ||
      'Provider'

    await auditLog(db, {
      userId: 'system',
      action: 'READ',
      resourceType: 'clinical_note',
      resourceId: row.note_id,
      metadata: { appointmentId },
      req: request,
    })

    return NextResponse.json({
      note: {
        noteId: row.note_id,
        subjective: row.subjective,
        objective: row.objective,
        assessment: row.assessment,
        plan: row.plan,
        isSigned: row.is_signed,
        signedAt: row.signed_at,
        createdAt: row.created_at,
        providerName,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Session Note API] Error:', err)
    return NextResponse.json(
      {
        error: 'Failed to fetch clinical note',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
