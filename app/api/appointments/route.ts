import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface Appointment {
  id: string
  appointmentId: string
  providerId: string
  providerName: string
  providerAvatar?: string
  provider: {
    displayName: string
    avatarUrl?: string
    specialty?: string
    credentials?: string
  }
  scheduledAt: Date
  duration: number
  status: string
  specialty?: string
  copayAmount?: number
  paymentStatus?: string
  roomId?: string
}

interface AppointmentRow {
  id: number
  appointment_id: string
  provider_id: string
  scheduled_at: Date | string
  duration_minutes?: number
  status?: string
  copay_amount?: number | string
  payment_status?: string
  room_id?: string
  cal_com_event_id?: string
}

interface ProviderRow {
  provider_id: string
  display_name?: string
  avatar_url?: string
  credentials?: string
  cal_com_username?: string
}

interface SpecialtyRow {
  provider_id: string
  specialties: string
}

// interface AppointmentsApiResponse {
//   appointments: Appointment[]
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

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Appointments DB query timeout after ${ms}ms: ${label}`)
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
    console.error('DATABASE_URL not configured - cannot fetch appointments')
    return NextResponse.json(
      { appointments: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    await db.query('SELECT 1')

    const appointmentsQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.provider_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.payment_status,
        a.copay_amount,
        a.room_id,
        a.cal_com_event_id
      FROM appointments a
      WHERE a.patient_id = $1
      ORDER BY a.scheduled_at DESC
      LIMIT 100
    `
    const appointmentsResult = await withTimeout(
      db.query(appointmentsQuery, [uid]),
      5000,
      'APPOINTMENTS_QUERY'
    )

    const appointmentsRows = appointmentsResult.rows as AppointmentRow[]

    if (appointmentsRows.length === 0) {
      return NextResponse.json({ appointments: [] }, { status: 200 })
    }

    const providerIds = [
      ...new Set(appointmentsRows.map((row: AppointmentRow) => row.provider_id).filter(Boolean)),
    ]

    const providerMap = new Map<
      string,
      {
        display_name?: string
        avatar_url?: string
        credentials?: string
        cal_com_username?: string
      }
    >()
    const specialtiesMap = new Map<string, string>()

    if (providerIds.length > 0) {
      try {
        const providerQuery = `
          SELECT 
            pp.provider_id,
            pp.credentials,
            pp.cal_com_username,
            u.display_name,
            u.avatar_url
          FROM provider_profiles pp
          INNER JOIN users u ON pp.provider_id = u.uid
          WHERE pp.provider_id = ANY($1::varchar[])
        `

        const providerResult = await db.query(providerQuery, [providerIds])
        providerResult.rows.forEach((row: unknown) => {
          const providerRow = row as ProviderRow
          providerMap.set(providerRow.provider_id, {
            display_name: providerRow.display_name,
            avatar_url: providerRow.avatar_url,
            credentials: providerRow.credentials,
            cal_com_username: providerRow.cal_com_username,
          })
        })

        const specialtiesQuery = `
          SELECT 
            ps.provider_id,
            string_agg(ps.specialty, ', ' ORDER BY ps.specialty) as specialties
          FROM provider_specialties ps
          WHERE ps.provider_id = ANY($1::varchar[])
          GROUP BY ps.provider_id
        `

        const specialtiesResult = await db.query(specialtiesQuery, [providerIds])
        specialtiesResult.rows.forEach((row: SpecialtyRow) => {
          specialtiesMap.set(row.provider_id, row.specialties)
        })
      } catch (error) {
        console.warn('Error fetching provider details, continuing without:', error)
      }
    }

    const appointments: Appointment[] = appointmentsRows.map((row: AppointmentRow) => {
      const providerInfo = providerMap.get(row.provider_id) || {
        display_name: undefined,
        avatar_url: undefined,
        credentials: undefined,
        cal_com_username: undefined,
      }
      const specialty = specialtiesMap.get(row.provider_id) || undefined

      return {
        id: String(row.id),
        appointmentId: row.appointment_id,
        providerId: row.provider_id,
        providerName: providerInfo.display_name || 'Provider',
        providerAvatar: providerInfo.avatar_url || undefined,
        provider: {
          displayName: providerInfo.display_name || 'Provider',
          avatarUrl: providerInfo.avatar_url || undefined,
          specialty,
          credentials: providerInfo.credentials || undefined,
          calComUsername: providerInfo.cal_com_username || undefined,
        },
        scheduledAt: new Date(row.scheduled_at),
        duration: Number(row.duration_minutes || 50),
        status: row.status || 'booked',
        specialty,
        copayAmount: row.copay_amount ? Number(row.copay_amount) : undefined,
        paymentStatus: row.payment_status || undefined,
        roomId: row.room_id || undefined,
        calComEventId: row.cal_com_event_id || undefined,
      }
    })

    if (appointments.length === 0) {
      return NextResponse.json({ appointments: [] }, { status: 200 })
    }

    await auditLog(db, {
      userId: uid,
      action: 'READ',
      resourceType: 'appointment',
      metadata: { count: appointments.length },
      req: request as Request,
    })

    return NextResponse.json({ appointments }, { status: 200 })
  } catch (error: unknown) {
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Appointments DB query timed out after 5s:', error.message)
    } else {
      const err = error as {
        message?: string
        code?: string
        detail?: string
        hint?: string
        stack?: string
      }
      console.error('Error loading appointments from PostgreSQL:', {
        message: err?.message,
        code: err?.code,
        detail: err?.detail,
        hint: err?.hint,
        stack: err?.stack,
      })
    }

    console.error('Database error - returning empty appointments array')
    const err = error instanceof Error ? error : { message: 'Database connection failed' }
    return NextResponse.json(
      {
        appointments: [],
        _error: err.message || 'Database connection failed',
      },
      { status: 200 }
    )
  }
}
