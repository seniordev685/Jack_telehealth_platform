import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface ProviderPatient {
  id: string
  name: string
  email: string
  phone: string
  age?: number
  status: 'Active' | 'Inactive' | 'New'
  lastSession?: string
  nextSession?: string
  totalSessions: number
  primaryConcern?: string
  insurance?: string
  avatar?: string
  patientId: string
}

interface ProviderPatientsApiResponse {
  patients: ProviderPatient[]
  stats: {
    total: number
    active: number
    new: number
    sessionsThisWeek: number
  }
}

interface PatientStatsRow {
  patient_id: string
  total_sessions: string | number
  last_session_date?: Date | string | null
  next_session_date?: Date | string | null
}

interface PatientRow {
  patient_id: string
  display_name?: string | null
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  phone?: string | null
  avatar_url?: string | null
  date_of_birth?: Date | string | null
  primary_insurance?: string | null
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider patients query timeout after ${ms}ms: ${label}`)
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
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        patients: [],
        stats: {
          total: 0,
          active: 0,
          new: 0,
          sessionsThisWeek: 0,
        },
        _error: 'DATABASE_URL not configured',
      },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    await db.query('SELECT 1')

    const today = new Date()
    const weekStart = new Date(today)
    weekStart.setDate(today.getDate() - today.getDay())
    weekStart.setHours(0, 0, 0, 0)
    const weekEnd = new Date(weekStart)
    weekEnd.setDate(weekStart.getDate() + 6)
    weekEnd.setHours(23, 59, 59, 999)

    const patientsQuery = `
      SELECT DISTINCT
        u.uid as patient_id,
        u.display_name,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        u.avatar_url,
        pp.date_of_birth,
        pp.primary_insurance
      FROM (
        SELECT DISTINCT patient_id
        FROM appointments
        WHERE provider_id = $1
      ) a
      INNER JOIN users u ON a.patient_id = u.uid
      LEFT JOIN patient_profiles pp ON u.uid = pp.patient_id
    `

    const statsQuery = `
      SELECT 
        patient_id,
        COUNT(*) as total_sessions,
        MAX(scheduled_at) as last_session_date,
        MIN(CASE WHEN scheduled_at > NOW() THEN scheduled_at END) as next_session_date
      FROM appointments
      WHERE provider_id = $1
      GROUP BY patient_id
    `

    const [patientsResult, statsResult, weekSessionsResult] = await withTimeout(
      Promise.all([
        db.query(patientsQuery, [providerId]),
        db.query(statsQuery, [providerId]),
        db.query(
          `SELECT COUNT(*) as count FROM appointments WHERE provider_id = $1 AND scheduled_at >= $2 AND scheduled_at <= $3`,
          [providerId, weekStart.toISOString(), weekEnd.toISOString()]
        ),
      ]),
      8000,
      'PROVIDER_PATIENTS'
    )

    const patientsRows = patientsResult.rows as PatientRow[]
    const statsRows = statsResult.rows as PatientStatsRow[]
    const sessionsThisWeek = parseInt(weekSessionsResult.rows[0]?.count || '0', 10)

    const statsMap = new Map<
      string,
      { total_sessions: number; last_session_date: Date | null; next_session_date: Date | null }
    >()
    statsRows.forEach((row: PatientStatsRow) => {
      statsMap.set(row.patient_id, {
        total_sessions: parseInt(String(row.total_sessions || '0'), 10),
        last_session_date: row.last_session_date ? new Date(row.last_session_date) : null,
        next_session_date: row.next_session_date ? new Date(row.next_session_date) : null,
      })
    })

    const patientMap = new Map<string, ProviderPatient>()
    const todayTime = today.getTime()

    patientsRows.forEach((row: PatientRow) => {
      const patientId = row.patient_id
      if (!patientId) return

      const stats = statsMap.get(patientId)

      let age: number | undefined
      if (row.date_of_birth) {
        const dob = new Date(row.date_of_birth)
        age = today.getFullYear() - dob.getFullYear()
        const monthDiff = today.getMonth() - dob.getMonth()
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
          age--
        }
      }

      let status: 'Active' | 'Inactive' | 'New' = 'New'
      if (stats?.last_session_date) {
        const lastSessionDate = stats.last_session_date
        const daysSinceLastSession = (todayTime - lastSessionDate.getTime()) / (1000 * 60 * 60 * 24)

        if (daysSinceLastSession < 30) {
          status = 'Active'
        } else if (daysSinceLastSession > 90) {
          status = 'Inactive'
        }
      }

      const patient: ProviderPatient = {
        id: patientId,
        patientId: patientId,
        name:
          row.display_name || `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Patient',
        email: row.email || '',
        phone: row.phone || '',
        age,
        status,
        lastSession: stats?.last_session_date
          ? stats.last_session_date.toISOString().split('T')[0]
          : undefined,
        nextSession: stats?.next_session_date
          ? stats.next_session_date.toISOString().split('T')[0]
          : undefined,
        totalSessions: stats?.total_sessions || 0,
        primaryConcern: 'General Therapy',
        insurance: row.primary_insurance || 'Self Pay',
        avatar: row.avatar_url || undefined,
      }

      patientMap.set(patientId, patient)
    })

    const patients = Array.from(patientMap.values())

    const response: ProviderPatientsApiResponse = {
      patients,
      stats: {
        total: patients.length,
        active: patients.filter(p => p.status === 'Active').length,
        new: patients.filter(p => p.status === 'New').length,
        sessionsThisWeek,
      },
    }

    auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'provider_patients',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json(response, { status: 200 })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined, stack: undefined }
    console.error('Error fetching provider patients:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
      stack: err.stack,
    })

    return NextResponse.json(
      {
        patients: [],
        stats: {
          total: 0,
          active: 0,
          new: 0,
          sessionsThisWeek: 0,
        },
        _error: err.message || 'Failed to fetch provider patients',
      },
      { status: 200 }
    )
  }
}
