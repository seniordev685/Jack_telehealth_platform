import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface PendingNote {
  id: string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  sessionDate: string
  sessionTime: string
  type: string
  hoursOverdue: number
  critical: boolean
  scheduledAt: Date
  hasAiDraft: boolean
  aiDraft?: {
    subjective: string
    objective: string
    assessment: string
    plan: string
  }
}

interface CompletedNote {
  id: string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  sessionDate: string
  completedDate: string
  type: string
  summary: string
  noteId: string
}

interface NoteRow {
  id: string | number
  appointment_id?: string | null
  scheduled_at: Date | string
  ended_at?: Date | string | null
  status?: string
  patient_id: string
  patient_name?: string | null
  patient_first_name?: string | null
  patient_last_name?: string | null
  patient_avatar?: string | null
  note_id?: string | null
  assessment?: string | null
  is_signed?: boolean | null
  note_created_at?: Date | string | null
  is_standalone?: boolean | null
  ai_draft?: boolean | null
  ai_generated?: boolean | null
  ai_subjective?: string | null
  ai_objective?: string | null
  ai_assessment?: string | null
  ai_plan?: string | null
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider notes query timeout after ${ms}ms: ${label}`)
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
    return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('[Provider Notes] DATABASE_URL is not configured')
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    const now = new Date()

    // Query 1: Appointments with note status
    // Use subquery to get the latest note per appointment
    const appointmentNotesQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.ended_at,
        a.status,
        u.uid as patient_id,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        u.avatar_url as patient_avatar,
        (
          SELECT cn.note_id
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id
          ORDER BY cn.is_signed DESC, cn.created_at DESC
          LIMIT 1
        ) as note_id,
        (
          SELECT cn.assessment
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id
          ORDER BY cn.is_signed DESC, cn.created_at DESC
          LIMIT 1
        ) as assessment,
        (
          SELECT cn.is_signed
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id
          ORDER BY cn.is_signed DESC, cn.created_at DESC
          LIMIT 1
        ) as is_signed,
        (
          SELECT cn.created_at
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id
          ORDER BY cn.is_signed DESC, cn.created_at DESC
          LIMIT 1
        ) as note_created_at,
        (
          SELECT cn.ai_draft
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_draft = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_draft,
        (
          SELECT cn.ai_generated
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_generated = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_generated,
        (
          SELECT cn.subjective
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_draft = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_subjective,
        (
          SELECT cn.objective
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_draft = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_objective,
        (
          SELECT cn.assessment
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_draft = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_assessment,
        (
          SELECT cn.plan
          FROM clinical_notes cn
          WHERE cn.appointment_id = a.id AND cn.ai_draft = true AND cn.is_signed = false
          LIMIT 1
        ) as ai_plan,
        false as is_standalone
      FROM appointments a
      INNER JOIN users u ON a.patient_id = u.uid
      WHERE a.provider_id = $1
        AND a.status IN ('completed', 'needs_note', 'active', 'in_progress')
        AND a.scheduled_at <= NOW()
      ORDER BY a.scheduled_at DESC
      LIMIT 200
    `

    // Query 2: Standalone notes (not tied to appointments)
    const standaloneNotesQuery = `
      SELECT
        cn.id,
        cn.note_id,
        cn.created_at as scheduled_at,
        NULL as ended_at,
        'completed' as status,
        u.uid as patient_id,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        u.avatar_url as patient_avatar,
        cn.note_id,
        cn.assessment,
        cn.is_signed,
        cn.created_at as note_created_at,
        true as is_standalone,
        NULL as appointment_id
      FROM clinical_notes cn
      INNER JOIN users u ON cn.patient_id = u.uid
      WHERE cn.provider_id = $1
        AND cn.appointment_id IS NULL
        AND cn.is_signed = true
      ORDER BY cn.created_at DESC
      LIMIT 50
    `

    const [appointmentNotesResult, standaloneNotesResult] = await Promise.all([
      withTimeout(
        db.query(appointmentNotesQuery, [providerId]),
        5000,
        'PROVIDER_APPOINTMENT_NOTES'
      ),
      withTimeout(db.query(standaloneNotesQuery, [providerId]), 5000, 'PROVIDER_STANDALONE_NOTES'),
    ])

    // Combine both results
    const notesRows = [...appointmentNotesResult.rows, ...standaloneNotesResult.rows] as NoteRow[]
    const pendingNotes: PendingNote[] = []
    const completedNotes: CompletedNote[] = []

    notesRows.forEach((row: NoteRow) => {
      const scheduledAt = new Date(row.scheduled_at)
      const endedAt = row.ended_at ? new Date(row.ended_at) : null

      const patientName =
        row.patient_name ||
        `${row.patient_first_name || ''} ${row.patient_last_name || ''}`.trim() ||
        'Patient'

      const hasNote = row.note_id && row.is_signed
      const isStandalone = row.is_standalone === true

      if (!hasNote) {
        // Pending note (only for appointments, not standalone)
        if (!isStandalone) {
          const hoursOverdue = endedAt
            ? Math.floor((now.getTime() - endedAt.getTime()) / (1000 * 60 * 60))
            : 0

          const hasAiDraft = row.ai_draft === true && !!row.ai_subjective

          pendingNotes.push({
            id: String(row.id),
            appointmentId: row.appointment_id || '',
            patient: patientName,
            patientId: row.patient_id,
            avatar: row.patient_avatar || undefined,
            sessionDate: scheduledAt.toISOString().split('T')[0],
            sessionTime: scheduledAt.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            }),
            type: 'Therapy Session',
            hoursOverdue,
            critical: hoursOverdue > 48,
            scheduledAt,
            hasAiDraft,
            aiDraft: hasAiDraft
              ? {
                  subjective: row.ai_subjective || '',
                  objective: row.ai_objective || '',
                  assessment: row.ai_assessment || '',
                  plan: row.ai_plan || '',
                }
              : undefined,
          })
        }
      } else {
        // Completed note
        completedNotes.push({
          id: String(row.id),
          appointmentId: row.appointment_id || `standalone_${row.note_id}`,
          patient: patientName,
          patientId: row.patient_id,
          avatar: row.patient_avatar || undefined,
          sessionDate: scheduledAt.toISOString().split('T')[0],
          completedDate: row.note_created_at
            ? new Date(row.note_created_at).toISOString().split('T')[0]
            : scheduledAt.toISOString().split('T')[0],
          type: isStandalone ? 'Standalone Note' : 'Therapy Session',
          summary: row.assessment || (isStandalone ? 'Standalone note' : 'Session note completed'),
          noteId: row.note_id || '',
        })
      }
    })

    await auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'clinical_note',
      metadata: { pending: pendingNotes.length, completed: completedNotes.length },
      req: request as Request,
    })

    return NextResponse.json(
      {
        pendingNotes,
        completedNotes,
      },
      { status: 200 }
    )
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined, stack: undefined }
    console.error('Error fetching provider notes:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
      stack: err.stack,
    })

    console.error('Database error loading provider notes')
    return NextResponse.json({ error: 'Failed to load notes' }, { status: 500 })
  }
}
