import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
interface Session {
  id: string
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
  }
  scheduledAt: Date
  endedAt?: Date
  duration: number
  status: string
  specialty?: string
  summary?: string
  hasNote?: boolean
  hasRecording?: boolean
  noteId?: string
  recordingId?: string
}

// interface SessionsApiResponse {
//   sessions: Session[]
// }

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

// Helper: timeout wrapper for DB queries
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Sessions DB query timeout after ${ms}ms: ${label}`)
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

export async function GET(request: Request) {
  const url = new URL(request.url)
  const uid = url.searchParams.get('uid')

  if (!uid) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('[Sessions] DATABASE_URL is not configured')
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Query all appointments (completed, upcoming, active) with provider details, notes, and recordings
    // Use subqueries to avoid JSON aggregation issues
    const sessionsQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.ended_at,
        a.duration_minutes,
        a.status,
        u.display_name AS provider_name,
        u.avatar_url AS provider_avatar,
        COALESCE(
          (SELECT json_agg(DISTINCT ps.specialty) 
           FROM provider_specialties ps 
           WHERE ps.provider_id = pp.provider_id),
          '[]'::json
        ) AS provider_specialties,
        (SELECT cn.note_id 
         FROM clinical_notes cn 
         WHERE cn.appointment_id = a.id AND cn.is_signed = true
         ORDER BY cn.created_at DESC 
         LIMIT 1) AS note_id,
        (SELECT cn.assessment
         FROM clinical_notes cn
         WHERE cn.appointment_id = a.id AND cn.is_signed = true
         ORDER BY cn.created_at DESC
         LIMIT 1) AS note_summary,
        (SELECT ss.patient_summary
         FROM session_summaries ss
         WHERE ss.appointment_id = a.id
         LIMIT 1) AS patient_summary,
        (SELECT sr.recording_id 
         FROM session_recordings sr 
         WHERE sr.appointment_id = a.id 
         ORDER BY sr.created_at DESC 
         LIMIT 1) AS recording_id,
        (SELECT sr.recording_url 
         FROM session_recordings sr 
         WHERE sr.appointment_id = a.id 
         ORDER BY sr.created_at DESC 
         LIMIT 1) AS recording_url
      FROM appointments a
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE a.patient_id = $1
        AND a.status IN ('booked', 'scheduled', 'completed', 'active', 'in_progress', 'needs_note', 'no_show', 'cancelled')
      ORDER BY a.scheduled_at DESC
      LIMIT 100
    `

    console.log('[Sessions API] Fetching sessions for patient:', uid)

    const sessionsResult = await withTimeout(
      db.query(sessionsQuery, [uid]),
      5000, // Increased timeout to 5 seconds
      'SESSIONS_QUERY'
    )

    interface SessionRow {
      id: number
      appointment_id: string
      scheduled_at: Date | string
      ended_at?: Date | string | null
      duration_minutes?: number | null
      status?: string | null
      provider_name?: string | null
      provider_avatar?: string | null
      provider_specialties?: string | string[] | null
      note_summary?: string | null
      patient_summary?: string | null
      note_id?: string | null
      recording_id?: string | null
    }
    const sessionsRows = sessionsResult.rows as SessionRow[]
    console.log(
      `[Sessions API] Found ${sessionsRows.length} sessions, with notes:`,
      sessionsRows.filter(r => r.note_id).length
    )

    // Transform database results to Session format
    const sessions: Session[] = sessionsRows.map((row: SessionRow) => {
      const specialties = Array.isArray(row.provider_specialties)
        ? row.provider_specialties
        : JSON.parse(row.provider_specialties || '[]')
      const specialty = specialties.length > 0 ? specialties.join(', ') : undefined

      return {
        id: String(row.id),
        appointmentId: row.appointment_id,
        provider: {
          displayName: row.provider_name || 'Provider',
          avatarUrl: row.provider_avatar || undefined,
        },
        scheduledAt: new Date(row.scheduled_at),
        endedAt: row.ended_at ? new Date(row.ended_at) : undefined,
        duration: Number(row.duration_minutes || 50),
        status: row.status || 'completed',
        specialty,
        summary: row.patient_summary || row.note_summary || undefined,
        hasNote: !!row.note_id,
        hasRecording: !!row.recording_id,
        noteId: row.note_id || undefined,
        recordingId: row.recording_id || undefined,
      }
    })

    // If no sessions found, return empty array (real data - no sessions in database)
    if (sessions.length === 0) {
      return NextResponse.json({ sessions: [] }, { status: 200 })
    }

    auditLog(db, {
      userId: uid,
      action: 'READ',
      resourceType: 'sessions',
      resourceId: uid,
      req: request,
    })

    return NextResponse.json({ sessions }, { status: 200 })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string; hint?: string }
    // Log detailed error information
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Sessions DB query timed out after 5s:', error.message)
    } else {
      console.error('Error loading sessions from PostgreSQL:', {
        message: err?.message,
        code: err?.code,
        detail: err?.detail,
        hint: err?.hint,
        stack: err instanceof Error ? err.stack : undefined,
      })
    }

    console.error('Database error loading sessions')
    return NextResponse.json({ error: 'Failed to load sessions' }, { status: 500 })
  }
}
