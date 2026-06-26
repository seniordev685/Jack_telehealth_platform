import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface ProviderSessionDetail {
  id: string
  appointmentId: string
  patient: {
    id: string
    displayName: string
    avatarUrl?: string
    email?: string
    phone?: string
  }
  scheduledAt: Date
  startedAt?: Date
  endedAt?: Date
  duration: number
  status: string
  summary?: string
  note?: {
    noteId: string
    subjective: string
    objective: string
    assessment: string
    plan: string
    isSigned: boolean
    signedAt?: Date
  }
  recording?: {
    recordingId: string
    recordingUrl: string
    duration: number
    status: string
  }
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

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider session detail DB query timeout after ${ms}ms: ${label}`)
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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await Promise.resolve(params)

  if (!id) {
    return NextResponse.json({ error: 'Session ID is required' }, { status: 400 })
  }

  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
  }

  // If database is not configured, return null
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ session: null }, { status: 200 })
  }

  try {
    const db = getPool()

    // Query appointment with full details for provider
    const appointmentQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.started_at,
        a.ended_at,
        a.duration_minutes,
        a.status,
        u.uid as patient_id,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        u.email as patient_email,
        u.phone as patient_phone,
        u.avatar_url as patient_avatar
      FROM appointments a
      INNER JOIN users u ON a.patient_id = u.uid
      WHERE a.appointment_id = $1
        AND a.provider_id = $2
        AND u.user_type = 'patient'
      LIMIT 1
    `

    const appointmentResult = await withTimeout(
      db.query(appointmentQuery, [id, providerId]),
      5000,
      'PROVIDER_APPOINTMENT_QUERY'
    )

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ session: null }, { status: 200 })
    }

    interface AppointmentRow {
      id: string | number
      appointment_id: string
      patient_id: string
      patient_name?: string | null
      patient_first_name?: string | null
      patient_last_name?: string | null
      patient_avatar?: string | null
      patient_email?: string | null
      patient_phone?: string | null
      scheduled_at: Date | string
      started_at?: Date | string | null
      ended_at?: Date | string | null
      duration_minutes?: number | null
      status?: string | null
    }
    const appointmentRow = appointmentResult.rows[0] as AppointmentRow

    // Get clinical note if exists
    let note = undefined
    try {
      const noteQuery = `
        SELECT
          note_id,
          subjective,
          objective,
          assessment,
          plan,
          is_signed,
          signed_at
        FROM clinical_notes
        WHERE appointment_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `
      const noteResult = await db.query(noteQuery, [appointmentRow.id])
      if (noteResult.rows.length > 0) {
        const noteRow = noteResult.rows[0]
        note = {
          noteId: noteRow.note_id,
          subjective: noteRow.subjective || '',
          objective: noteRow.objective || '',
          assessment: noteRow.assessment || '',
          plan: noteRow.plan || '',
          isSigned: noteRow.is_signed || false,
          signedAt: noteRow.signed_at ? new Date(noteRow.signed_at) : undefined,
        }
      }
    } catch (noteError) {
      console.warn('Could not fetch clinical note:', noteError)
    }

    // Get AI-generated clinical summary if exists
    let clinicalSummary: string | undefined = undefined
    try {
      const summaryResult = await db.query(
        `SELECT clinical_summary FROM session_summaries WHERE appointment_id = $1 LIMIT 1`,
        [appointmentRow.id]
      )
      if (summaryResult.rows.length > 0) {
        clinicalSummary = summaryResult.rows[0].clinical_summary || undefined
      }
    } catch (summaryError) {
      console.warn('Could not fetch session summary:', summaryError)
    }

    // Get recording if exists
    let recording = undefined
    try {
      const recordingQuery = `
        SELECT
          recording_id,
          recording_url,
          duration_seconds,
          recording_status
        FROM session_recordings
        WHERE appointment_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `
      const recordingResult = await db.query(recordingQuery, [appointmentRow.id])
      if (recordingResult.rows.length > 0) {
        const recordingRow = recordingResult.rows[0]
        recording = {
          recordingId: recordingRow.recording_id,
          recordingUrl: recordingRow.recording_url || '',
          duration: recordingRow.duration_seconds || 0,
          status: recordingRow.recording_status || 'processing',
        }
      }
    } catch (recordingError) {
      console.warn('Could not fetch recording:', recordingError)
    }

    const patientName =
      appointmentRow.patient_name ||
      `${appointmentRow.patient_first_name || ''} ${appointmentRow.patient_last_name || ''}`.trim() ||
      'Patient'

    const session: ProviderSessionDetail = {
      id: String(appointmentRow.id),
      appointmentId: appointmentRow.appointment_id,
      patient: {
        id: appointmentRow.patient_id,
        displayName: patientName,
        avatarUrl: appointmentRow.patient_avatar || undefined,
        email: appointmentRow.patient_email || undefined,
        phone: appointmentRow.patient_phone || undefined,
      },
      scheduledAt: new Date(appointmentRow.scheduled_at),
      startedAt: appointmentRow.started_at ? new Date(appointmentRow.started_at) : undefined,
      endedAt: appointmentRow.ended_at ? new Date(appointmentRow.ended_at) : undefined,
      duration: Number(appointmentRow.duration_minutes || 50),
      status: appointmentRow.status || 'booked',
      summary: clinicalSummary || undefined,
      note,
      recording,
    }

    auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'session',
      resourceId: id,
      req: request,
    })

    return NextResponse.json({ session }, { status: 200 })
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.warn('Provider session detail DB query timed out:', error.message)
    } else {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error loading provider session detail:', err)
    }

    return NextResponse.json({ session: null }, { status: 200 })
  }
}
