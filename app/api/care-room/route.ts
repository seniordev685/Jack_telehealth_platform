import { NextResponse } from 'next/server'
import { Pool } from 'pg'

interface CareRoomSession {
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
    specialty?: string
    credentials?: string
  }
  scheduledAt: Date
  duration: number
  status: string
  roomId?: string
  livekitToken?: string
  messages?: Array<{
    id: string
    from: string
    text: string
    time: string
    timestamp: Date
  }>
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

// Helper: timeout wrapper for DB queries
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Care Room DB query timeout after ${ms}ms: ${label}`)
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
  const appointmentId = url.searchParams.get('appointmentId')
  const uid = url.searchParams.get('uid')

  if (!appointmentId || !uid) {
    return NextResponse.json({ error: 'Appointment ID and User ID are required' }, { status: 400 })
  }

  // If database is not configured, return null
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch care room session')
    return NextResponse.json(
      { session: null, _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Query active appointment with provider details
    // Use subquery for specialties to avoid JSON aggregation issues
    const appointmentQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.room_id,
        a.livekit_token,
        u.display_name AS provider_name,
        u.avatar_url AS provider_avatar,
        pp.credentials AS provider_credentials,
        COALESCE(
          (SELECT json_agg(DISTINCT ps.specialty) 
           FROM provider_specialties ps 
           WHERE ps.provider_id = pp.provider_id),
          '[]'::json
        ) AS provider_specialties
      FROM appointments a
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE a.appointment_id = $1
        AND a.patient_id = $2
        AND a.status IN ('booked', 'active')
      LIMIT 1
    `

    const appointmentResult = await withTimeout(
      db.query(appointmentQuery, [appointmentId, uid]),
      5000, // Increased timeout to 5 seconds
      'CARE_ROOM_APPOINTMENT_QUERY'
    )

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ session: null }, { status: 200 })
    }

    interface AppointmentRow {
      id: number
      appointment_id: string
      provider_id: string
      scheduled_at: Date | string
      duration_minutes?: number
      status?: string
      room_id?: string
      provider_specialties?: string | string[]
      provider_name?: string
      provider_avatar?: string
      provider_credentials?: string
      livekit_token?: string
    }
    interface MessageRow {
      message_id: string | number
      sender_id: string
      message_text?: string
      created_at: Date | string
      sender_name?: string
    }

    const appointmentRow = appointmentResult.rows[0] as AppointmentRow

    // Get session chat messages if room exists
    let messages: Array<{
      id: string
      from: string
      text: string
      time: string
      timestamp: Date
    }> = []
    if (appointmentRow.room_id) {
      try {
        const messagesQuery = `
          SELECT
            scm.message_id,
            scm.sender_id,
            scm.message_text,
            scm.created_at,
            u.display_name AS sender_name
          FROM session_chat_messages scm
          LEFT JOIN users u ON scm.sender_id = u.uid
          WHERE scm.appointment_id = $1
          ORDER BY scm.created_at ASC
          LIMIT 100
        `
        // Get appointment ID (integer) for messages query - session_chat_messages.appointment_id is INTEGER
        const appointmentIdInt = appointmentRow.id

        const messagesResult = await withTimeout(
          db.query(messagesQuery, [appointmentIdInt]),
          3000, // Increased timeout
          'CARE_ROOM_MESSAGES_QUERY'
        )
        messages = messagesResult.rows.map((row: MessageRow) => ({
          id: String(row.message_id),
          from: row.sender_name || 'User',
          text: row.message_text || '',
          time: new Date(row.created_at).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
          }),
          timestamp: new Date(row.created_at),
        }))
      } catch (error) {
        console.debug('Messages query failed, continuing without messages:', error)
      }
    }

    const specialties = Array.isArray(appointmentRow.provider_specialties)
      ? appointmentRow.provider_specialties
      : JSON.parse(appointmentRow.provider_specialties || '[]')
    const specialty = specialties.length > 0 ? specialties.join(', ') : undefined

    const session: CareRoomSession = {
      appointmentId: appointmentRow.appointment_id,
      provider: {
        displayName: appointmentRow.provider_name || 'Provider',
        avatarUrl: appointmentRow.provider_avatar || undefined,
        specialty,
        credentials: appointmentRow.provider_credentials || undefined,
      },
      scheduledAt: new Date(appointmentRow.scheduled_at),
      duration: Number(appointmentRow.duration_minutes || 50),
      status: appointmentRow.status || 'booked',
      roomId: appointmentRow.room_id || undefined,
      livekitToken: appointmentRow.livekit_token || undefined,
      messages: messages.length > 0 ? messages : undefined,
    }

    return NextResponse.json({ session }, { status: 200 })
  } catch (error: unknown) {
    // Log detailed error information
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    if (err instanceof Error && err.message.startsWith('TIMEOUT_')) {
      console.error('Care Room DB query timed out after 5s:', err.message)
    } else {
      interface PostgreSQLError {
        message?: string
        code?: string
        detail?: string
        hint?: string
        stack?: string
      }
      const pgError = error as PostgreSQLError
      console.error('Error loading care room session from PostgreSQL:', {
        message: pgError?.message || err.message,
        code: pgError?.code,
        detail: pgError?.detail,
        hint: pgError?.hint,
        stack: pgError?.stack,
      })
    }

    // Return null with error flag (no mock data fallback)
    return NextResponse.json(
      {
        session: null,
        _error:
          (error instanceof Error ? error.message : 'Unknown error') ||
          'Database connection failed',
      },
      { status: 200 }
    )
  }
}
