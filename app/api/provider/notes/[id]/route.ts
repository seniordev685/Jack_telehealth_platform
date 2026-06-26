import { NextResponse } from 'next/server'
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
 * Get a single clinical note by note_id
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: noteId } = await params

    if (!noteId) {
      return NextResponse.json({ error: 'Note ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Get note with patient info (appointment is optional for standalone notes)
    const noteQuery = `
      SELECT
        cn.id,
        cn.note_id,
        cn.appointment_id,
        cn.provider_id,
        cn.patient_id,
        cn.subjective,
        cn.objective,
        cn.assessment,
        cn.plan,
        cn.note_type,
        cn.is_signed,
        cn.signed_at,
        cn.created_at,
        cn.updated_at,
        a.appointment_id as appointment_appointment_id,
        a.scheduled_at,
        a.ended_at,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        u.avatar_url as patient_avatar
      FROM clinical_notes cn
      LEFT JOIN appointments a ON cn.appointment_id = a.id
      INNER JOIN users u ON cn.patient_id = u.uid
      WHERE cn.note_id = $1
      LIMIT 1
    `

    const result = await db.query(noteQuery, [noteId])

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 })
    }

    const note = result.rows[0]

    await auditLog(db, {
      userId: 'system',
      action: 'READ',
      resourceType: 'clinical_note',
      resourceId: noteId,
      req: request,
    })

    const patientName =
      note.patient_name ||
      `${note.patient_first_name || ''} ${note.patient_last_name || ''}`.trim() ||
      'Patient'

    const isStandalone = note.appointment_id == null
    const scheduledAt = note.scheduled_at ? new Date(note.scheduled_at) : new Date(note.created_at)

    return NextResponse.json({
      note: {
        id: String(note.id),
        noteId: note.note_id,
        appointmentId: note.appointment_appointment_id || undefined,
        isStandalone,
        patient: {
          id: note.patient_id,
          name: patientName,
          avatar: note.patient_avatar || undefined,
        },
        scheduledAt,
        endedAt: note.ended_at ? new Date(note.ended_at) : undefined,
        subjective: note.subjective || '',
        objective: note.objective || '',
        assessment: note.assessment || '',
        plan: note.plan || '',
        noteType: note.note_type || 'soap',
        isSigned: note.is_signed || false,
        signedAt: note.signed_at ? new Date(note.signed_at) : undefined,
        createdAt: new Date(note.created_at),
        updatedAt: new Date(note.updated_at),
      },
    })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined }
    console.error('Error fetching note:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
    })

    return NextResponse.json(
      {
        error: err.message || 'Failed to fetch note',
      },
      { status: 500 }
    )
  }
}
