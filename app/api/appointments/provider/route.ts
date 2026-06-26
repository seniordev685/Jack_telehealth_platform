import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface ProviderAppointment {
  id: number
  appointmentId: string
  patient: {
    name: string
    avatarUrl?: string
    id: string
    email?: string
  }
  scheduledAt: string
  duration: number
  status: string
  type?: string
  calComEventId?: string
  providerCalComUsername?: string
}

interface ProviderAppointmentsApiResponse {
  appointments: ProviderAppointment[]
  stats: {
    thisWeek: number
    availability: number
    utilization: number
  }
}

interface AppointmentRow {
  id: number
  appointment_id: string
  patient_id: string
  scheduled_at: Date | string
  duration_minutes?: number
  status?: string
  type?: string
  cal_com_event_id?: string
  provider_cal_com_username?: string
}

interface PatientRow {
  uid: string
  display_name?: string
  first_name?: string
  avatar_url?: string
  email?: string
}

interface StatsRow {
  duration_minutes?: number
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider appointments query timeout after ${ms}ms: ${label}`)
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
  const weekStart = url.searchParams.get('weekStart') // ISO date string
  const startDateParam = url.searchParams.get('startDate') // ISO date string for custom range
  const endDateParam = url.searchParams.get('endDate') // ISO date string for custom range

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        appointments: [],
        stats: {
          thisWeek: 0,
          availability: 40,
          utilization: 0,
        },
        _error: 'DATABASE_URL not configured',
      },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Calculate date range
    let startDate: Date
    let endDate: Date

    if (startDateParam && endDateParam) {
      // Custom date range (for month view)
      startDate = new Date(startDateParam)
      startDate.setHours(0, 0, 0, 0)
      endDate = new Date(endDateParam)
      endDate.setHours(23, 59, 59, 999)
    } else if (weekStart) {
      // Week range
      startDate = new Date(weekStart)
      startDate.setHours(0, 0, 0, 0)
      endDate = new Date(startDate)
      endDate.setDate(startDate.getDate() + 6)
      endDate.setHours(23, 59, 59, 999)
    } else {
      // Default to current week (Sunday to Saturday)
      const now = new Date()
      const dayOfWeek = now.getDay()
      startDate = new Date(now)
      startDate.setDate(now.getDate() - dayOfWeek)
      startDate.setHours(0, 0, 0, 0)
      endDate = new Date(startDate)
      endDate.setDate(startDate.getDate() + 6)
      endDate.setHours(23, 59, 59, 999)
    }

    // Optimized: Get appointments first without JOINs
    const appointmentsQuery = `
      SELECT 
        a.id,
        a.appointment_id,
        a.patient_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.cal_com_event_id
      FROM appointments a
      WHERE a.provider_id = $1
        AND a.scheduled_at >= $2
        AND a.scheduled_at <= $3
      ORDER BY a.scheduled_at ASC
    `

    // Get provider cal_com_username separately
    const providerQuery = `
      SELECT cal_com_username
      FROM provider_profiles
      WHERE provider_id = $1
      LIMIT 1
    `

    const [appointmentsResult, providerResult] = await withTimeout(
      Promise.all([
        db.query(appointmentsQuery, [providerId, startDate.toISOString(), endDate.toISOString()]),
        db.query(providerQuery, [providerId]),
      ]),
      6000, // Increased timeout slightly
      'PROVIDER_APPOINTMENTS'
    )

    const appointmentsRows = appointmentsResult.rows
    const providerCalComUsername = providerResult.rows[0]?.cal_com_username || undefined

    // Get unique patient IDs
    const patientIds = [
      ...new Set(appointmentsRows.map((row: AppointmentRow) => row.patient_id).filter(Boolean)),
    ]

    // Get patient details in batch
    const patientsMap = new Map<
      string,
      { display_name: string; first_name: string; avatar_url?: string; email?: string }
    >()
    if (patientIds.length > 0) {
      try {
        const patientsQuery = `
          SELECT 
            uid,
            display_name,
            first_name,
            avatar_url,
            email
          FROM users
          WHERE uid = ANY($1::varchar[])
        `
        const patientsResult = await db.query(patientsQuery, [patientIds])
        patientsResult.rows.forEach((row: PatientRow) => {
          patientsMap.set(row.uid, {
            display_name: row.display_name || '',
            first_name: row.first_name || '',
            avatar_url: row.avatar_url || undefined,
            email: row.email || undefined,
          })
        })
      } catch (error) {
        console.warn('Error fetching patient details, continuing without:', error)
      }
    }

    // Enrich appointments with patient data
    const appointments: ProviderAppointment[] = appointmentsRows.map((row: AppointmentRow) => {
      const patient = patientsMap.get(row.patient_id) || {
        display_name: '',
        first_name: '',
        avatar_url: undefined,
        email: undefined,
      }

      return {
        id: row.id,
        appointmentId: row.appointment_id,
        patient: {
          name: patient.display_name || patient.first_name || 'Patient',
          avatarUrl: patient.avatar_url || undefined,
          id: row.patient_id,
          email: patient.email || undefined,
        },
        scheduledAt:
          typeof row.scheduled_at === 'string'
            ? row.scheduled_at
            : row.scheduled_at instanceof Date
              ? row.scheduled_at.toISOString()
              : new Date(row.scheduled_at).toISOString(),
        duration: row.duration_minutes || 50,
        status: row.status || 'booked',
        type: 'Therapy Session', // Default type
        calComEventId: row.cal_com_event_id || undefined,
        providerCalComUsername: providerCalComUsername,
      }
    })

    await auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'appointment',
      metadata: { count: appointments.length },
      req: request as Request,
    })

    // Calculate stats
    const now = new Date()
    const currentWeekStart = new Date(now)
    currentWeekStart.setDate(now.getDate() - now.getDay())
    currentWeekStart.setHours(0, 0, 0, 0)
    const currentWeekEnd = new Date(currentWeekStart)
    currentWeekEnd.setDate(currentWeekStart.getDate() + 6)
    currentWeekEnd.setHours(23, 59, 59, 999)

    // Get all appointments for current week (not just the requested week)
    // Optimized: Only select what we need
    const currentWeekQuery = `
      SELECT duration_minutes
      FROM appointments
      WHERE provider_id = $1
        AND scheduled_at >= $2
        AND scheduled_at <= $3
    `

    // Get provider availability to calculate total available hours
    const availabilityQuery = `
      SELECT day_of_week, start_time, end_time
      FROM provider_availability
      WHERE provider_id = $1
      ORDER BY day_of_week, start_time
    `

    const [currentWeekResult, availabilityResult] = await withTimeout(
      Promise.all([
        db.query(currentWeekQuery, [
          providerId,
          currentWeekStart.toISOString(),
          currentWeekEnd.toISOString(),
        ]),
        db.query(availabilityQuery, [providerId]),
      ]),
      4000, // Reduced timeout since this is a simpler query
      'PROVIDER_CURRENT_WEEK_STATS'
    )

    const thisWeekCount = currentWeekResult.rows.length

    // Calculate total available hours from provider availability
    let totalHours = 0
    for (const slot of availabilityResult.rows) {
      const startTime = slot.start_time // Format: HH:MM:SS
      const endTime = slot.end_time // Format: HH:MM:SS

      const [startHour, startMin] = startTime.split(':').map(Number)
      const [endHour, endMin] = endTime.split(':').map(Number)

      const startMinutes = startHour * 60 + startMin
      const endMinutes = endHour * 60 + endMin
      const durationMinutes = endMinutes - startMinutes

      totalHours += durationMinutes / 60
    }

    // Default to 40 hours if no availability is set
    if (totalHours === 0) {
      totalHours = 40
    }

    const bookedHours = currentWeekResult.rows.reduce(
      (sum: number, row: StatsRow) => sum + (row.duration_minutes || 50) / 60,
      0
    )
    const utilization = totalHours > 0 ? Math.round((bookedHours / totalHours) * 100) : 0

    const response: ProviderAppointmentsApiResponse = {
      appointments,
      stats: {
        thisWeek: thisWeekCount,
        availability: totalHours,
        utilization,
      },
    }

    return NextResponse.json(response, { status: 200 })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string; hint?: string }
    console.error('Error fetching provider appointments:', {
      message: err?.message,
      code: err?.code,
      detail: err?.detail,
      stack: err instanceof Error ? err.stack : undefined,
    })

    return NextResponse.json(
      {
        appointments: [],
        stats: {
          thisWeek: 0,
          availability: 40,
          utilization: 0,
        },
        _error: err?.message || 'Failed to fetch provider appointments',
      },
      { status: 200 }
    )
  }
}
