import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface ProviderSession {
  id: string
  appointmentId: string
  patient: {
    name: string
    displayName: string
    avatarUrl?: string
    id: string | null | undefined
  }
  patientId: string | null | undefined
  avatar?: string
  date: string
  time: string
  scheduledAt: Date
  duration: number
  type: string
  status: string
  startedAt?: string
  completedAt?: string
  overdue?: boolean
  hasNote?: boolean
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider sessions query timeout after ${ms}ms: ${label}`)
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

  // If database is not configured, return empty array
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch provider sessions')
    return NextResponse.json(
      { sessions: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Query appointments for this provider with patient info and note status
    const sessionsQuery = `
      SELECT DISTINCT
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
        u.avatar_url as patient_avatar,
        CASE 
          WHEN EXISTS (
            SELECT 1 FROM clinical_notes cn 
            WHERE cn.appointment_id = a.id
          ) THEN true 
          ELSE false 
        END as has_note
      FROM appointments a
      INNER JOIN users u ON a.patient_id = u.uid
      WHERE a.provider_id = $1
        AND u.user_type = 'patient'
      ORDER BY a.scheduled_at DESC
      LIMIT 200
    `

    const sessionsResult = await withTimeout(
      db.query(sessionsQuery, [providerId]),
      5000,
      'PROVIDER_SESSIONS'
    )

    interface ProviderSessionRow {
      id: number
      appointment_id: string
      scheduled_at: Date | string
      ended_at?: Date | string | null
      started_at?: Date | string | null
      duration_minutes?: number | null
      status?: string | null
      patient_id?: string | null
      patient_name?: string | null
      patient_first_name?: string | null
      patient_last_name?: string | null
      patient_avatar?: string | null
      has_note?: boolean | null
    }
    const sessionsRows = sessionsResult.rows as ProviderSessionRow[]
    const now = new Date()

    console.log(
      `[Provider Sessions API] Found ${sessionsRows.length} sessions for provider ${providerId}`
    )
    console.log(
      '[Provider Sessions API] Statuses:',
      sessionsRows.map(r => ({ id: r.id, status: r.status, scheduled: r.scheduled_at }))
    )

    // Transform database results to Session format
    const sessions: ProviderSession[] = sessionsRows.map((row: ProviderSessionRow) => {
      const scheduledAt = new Date(row.scheduled_at)
      const endedAt = row.ended_at ? new Date(row.ended_at) : null
      const startedAt = row.started_at ? new Date(row.started_at) : null

      // Determine status and if note is needed
      let status = row.status || 'booked'
      const _needsNote = false
      let overdue = false

      // Check if completed session needs a note
      if (status === 'completed' && !row.has_note) {
        status = 'needs_note'
        const _needsNote = true
        if (endedAt) {
          const hoursSince = (now.getTime() - endedAt.getTime()) / (1000 * 60 * 60)
          overdue = hoursSince > 48
        }
      }

      // Format dates
      const dateStr = scheduledAt.toISOString().split('T')[0]
      const timeStr = scheduledAt.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })

      const patientName =
        row.patient_name ||
        `${row.patient_first_name || ''} ${row.patient_last_name || ''}`.trim() ||
        'Patient'

      return {
        id: String(row.id),
        appointmentId: row.appointment_id,
        patient: {
          name: patientName,
          displayName: patientName,
          avatarUrl: row.patient_avatar || undefined,
          id: row.patient_id,
        },
        patientId: row.patient_id,
        avatar: row.patient_avatar || undefined,
        date: dateStr,
        time: timeStr,
        scheduledAt,
        duration: Number(row.duration_minutes || 50),
        type: 'Therapy Session',
        status,
        startedAt: startedAt
          ? startedAt.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            })
          : undefined,
        completedAt: endedAt
          ? endedAt.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            })
          : undefined,
        overdue,
        hasNote: row.has_note || false,
      }
    })

    auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'provider_sessions',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json({ sessions }, { status: 200 })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string; hint?: string }
    console.error('Error fetching provider sessions:', {
      message: err?.message,
      code: err?.code,
      detail: err?.detail,
      stack: err instanceof Error ? err.stack : undefined,
    })

    // Return empty array on error
    return NextResponse.json(
      {
        sessions: [],
        _error: err?.message || 'Failed to fetch provider sessions',
      },
      { status: 200 }
    )
  }
}
