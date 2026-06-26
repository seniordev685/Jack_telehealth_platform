import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface PatientIdRow {
  patient_id: string
}

interface NoteRow {
  appointment_id: number
}

interface PatientRow {
  uid: string
  display_name?: string
  first_name?: string
  last_name?: string
  avatar_url?: string
  user_type?: string
}

interface AppointmentRow {
  id: number
  appointment_id: string
  patient_id: string
  scheduled_at: Date | string
  duration_minutes?: number
  status: string
  started_at?: Date | string | null
  [key: string]: unknown
}

interface ProviderDashboardApiResponse {
  stats: {
    todaySessions: number
    completedToday: number
    weekSessions: number
    pendingNotes: number
    pendingPayout: number
    nextPayoutDate: string
  }
  todaySchedule: Array<{
    id: number
    appointmentId: string
    patient: {
      name: string
      avatarUrl?: string
      id: string
    }
    scheduledAt: string
    duration: number
    status: string
    noteStatus: 'completed' | 'pending' | null
  }>
  actionRequired: Array<{
    id: number
    appointmentId: string
    type: 'note'
    title: string
    description: string
    priority: 'high' | 'medium' | 'low'
    appointmentIdForLink: string
  }>
  earnings: {
    thisMonth: number
    sessions: number
    sessionEarnings: number
    insuranceClaims: number
    pendingPayout: number
    growth: number
  }
  noteHygiene: {
    completedNotes: number
    pendingNotes: number
    overdueNotes: number
    completionRate: number
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider Dashboard DB query timeout after ${ms}ms: ${label}`)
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
  const uid = url.searchParams.get('uid')

  if (!uid) {
    return NextResponse.json({ error: 'Missing uid parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.log('DATABASE_URL not configured')
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 200 })
  }

  try {
    const db = getPool()

    await db.query('SELECT 1')

    const now = new Date()
    const todayStart = new Date(now)
    todayStart.setHours(0, 0, 0, 0)

    const todayEnd = new Date(now)
    todayEnd.setHours(23, 59, 59, 999)

    const weekStart = new Date(now)
    const dayOfWeek = weekStart.getDay()
    const diff = weekStart.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1) // Adjust to Monday
    weekStart.setDate(diff)
    weekStart.setHours(0, 0, 0, 0)

    const weekEnd = new Date(weekStart)
    weekEnd.setDate(weekEnd.getDate() + 6)
    weekEnd.setHours(23, 59, 59, 999)

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)

    const twoDaysAgo = new Date(now)
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2)

    // Optimized: Get appointments first without expensive JOINs, limit to recent appointments
    const appointmentsQuery = `
      SELECT 
        a.id,
        a.appointment_id,
        a.patient_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.started_at,
        a.copay_amount,
        a.payment_status
      FROM appointments a
      WHERE a.provider_id = $1
      ORDER BY a.scheduled_at DESC
      LIMIT 200
    `

    // Get patient details separately (batch query)
    const patientIdsQuery = `
      SELECT DISTINCT patient_id
      FROM appointments
      WHERE provider_id = $1
      LIMIT 200
    `

    // Get clinical notes separately (batch query) - only signed notes count as completed
    const notesQuery = `
      SELECT
        appointment_id,
        provider_id
      FROM clinical_notes
      WHERE provider_id = $1
        AND is_signed = true
    `

    const [appointmentsResult, patientIdsResult, notesResult] = await withTimeout(
      Promise.all([
        db.query(appointmentsQuery, [uid]),
        db.query(patientIdsQuery, [uid]),
        db.query(notesQuery, [uid]),
      ]),
      8000, // Increased timeout slightly for multiple queries
      'PROVIDER_DASHBOARD_APPOINTMENTS'
    )

    const appointments = appointmentsResult.rows
    const patientIds = patientIdsResult.rows
      .map((row: PatientIdRow) => row.patient_id)
      .filter(Boolean)
    const notesMap = new Map<number, boolean>()
    notesResult.rows.forEach((row: NoteRow) => {
      notesMap.set(row.appointment_id, true)
    })

    // Get patient details in batch (exclude users with role 'provider')
    const patientsMap = new Map<
      string,
      {
        display_name: string
        first_name: string
        last_name: string
        avatar_url?: string
        is_provider: boolean
      }
    >()
    if (patientIds.length > 0) {
      try {
        const patientsQuery = `
          SELECT 
            u.uid,
            u.display_name,
            u.first_name,
            u.last_name,
            u.avatar_url,
            u.user_type
          FROM users u
          WHERE u.uid = ANY($1::varchar[])
        `
        const patientsResult = await db.query(patientsQuery, [patientIds])
        console.log(`[Dashboard] Fetched ${patientsResult.rows.length} patient records`)
        patientsResult.rows.forEach((row: PatientRow) => {
          if (row.avatar_url) {
            console.log(
              `[Dashboard] Patient ${row.display_name || row.uid} has avatar: ${row.avatar_url}`
            )
          } else {
            console.log(`[Dashboard] Patient ${row.display_name || row.uid} has NO avatar`)
          }
          patientsMap.set(row.uid, {
            display_name: row.display_name || '',
            first_name: row.first_name || '',
            last_name: row.last_name || '',
            avatar_url: row.avatar_url || undefined,
            is_provider: row.user_type === 'provider',
          })
        })
      } catch (error) {
        console.warn('Error fetching patient details, continuing without:', error)
      }
    }

    // Auto-update expired appointments based on whether they were actually attended
    const expiredCompletedIds: number[] = []
    const expiredNoShowIds: number[] = []

    appointments.forEach((apt: AppointmentRow) => {
      const scheduledAt = new Date(apt.scheduled_at)
      const duration = apt.duration_minutes || 50
      const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)

      // If session has expired and status is still booked, active, or in-progress
      if (
        now > sessionExpiry &&
        (apt.status === 'booked' || apt.status === 'active' || apt.status === 'in-progress')
      ) {
        // Check if session was actually started (someone joined)
        if (apt.started_at) {
          // Session was attended - mark as completed
          expiredCompletedIds.push(apt.id)
          apt.status = 'completed'
        } else {
          // Session was never started - mark as no_show
          expiredNoShowIds.push(apt.id)
          apt.status = 'no_show'
        }
      }
    })

    // Update completed appointments (sessions that were attended)
    if (expiredCompletedIds.length > 0) {
      db.query(
        `
        UPDATE appointments
        SET status = 'completed', updated_at = NOW()
        WHERE id = ANY($1::int[])
          AND status IN ('booked', 'active', 'in-progress')
          AND started_at IS NOT NULL
        `,
        [expiredCompletedIds]
      )
        .then(() => {
          console.log(
            `Auto-updated ${expiredCompletedIds.length} attended appointments to completed status`
          )
        })
        .catch(error => {
          console.error('Error auto-updating completed appointments:', error)
        })
    }

    // Update no-show appointments (sessions that were never started)
    if (expiredNoShowIds.length > 0) {
      db.query(
        `
        UPDATE appointments
        SET status = 'no_show', updated_at = NOW()
        WHERE id = ANY($1::int[])
          AND status IN ('booked', 'active', 'in-progress')
          AND started_at IS NULL
        `,
        [expiredNoShowIds]
      )
        .then(() => {
          console.log(
            `Auto-updated ${expiredNoShowIds.length} unattended appointments to no_show status`
          )
        })
        .catch(error => {
          console.error('Error auto-updating no_show appointments:', error)
        })
    }

    // Enrich appointments with patient data and note status
    interface EnrichedAppointmentRow extends AppointmentRow {
      patient_display_name?: string
      patient_first_name?: string
      patient_last_name?: string
      patient_full_name?: string
      patient_avatar_url?: string
      note_status?: 'completed' | 'pending' | null
    }
    const enrichedAppointments: EnrichedAppointmentRow[] = appointments.map(
      (apt: AppointmentRow) => {
        const patient = patientsMap.get(apt.patient_id) || {
          display_name: '',
          first_name: '',
          last_name: '',
          avatar_url: undefined,
        }
        const hasNote = notesMap.has(apt.id)

        // Construct full name: use display_name if available, otherwise combine first_name + last_name
        const fullName =
          patient.display_name || `${patient.first_name} ${patient.last_name}`.trim() || 'Patient'

        return {
          ...apt,
          patient_display_name: patient.display_name,
          patient_first_name: patient.first_name,
          patient_last_name: patient.last_name,
          patient_full_name: fullName,
          patient_avatar_url: patient.avatar_url,
          note_status:
            apt.status === 'completed' || apt.status === 'needs_note'
              ? hasNote
                ? 'completed'
                : 'pending'
              : null,
        }
      }
    )

    let todaySessions = 0
    let completedToday = 0
    let weekSessions = 0
    let pendingNotes = 0
    let monthSessions = 0

    const todaySchedule: ProviderDashboardApiResponse['todaySchedule'] = []
    const actionRequired: ProviderDashboardApiResponse['actionRequired'] = []

    let completedNotes = 0
    let pendingNotesCount = 0
    let overdueNotes = 0

    console.log(`[Dashboard] Processing ${enrichedAppointments.length} appointments...`)

    enrichedAppointments.forEach((apt: EnrichedAppointmentRow) => {
      const scheduledAt = new Date(apt.scheduled_at)

      // Skip appointments where the "patient" is actually a provider
      const patient = patientsMap.get(apt.patient_id)
      if (patient?.is_provider) {
        console.warn(
          `[Dashboard] Skipping appointment ${apt.appointment_id} - patient_id ${apt.patient_id} is a provider, not a patient`
        )
        return
      }

      // Log appointments with needs_note status
      if (apt.status === 'needs_note') {
        console.log(
          `[Dashboard] Found needs_note appointment: ${apt.appointment_id}, note_status: ${apt.note_status}`
        )
      }

      if (scheduledAt >= todayStart && scheduledAt <= todayEnd) {
        todaySessions++
        if (apt.status === 'completed') {
          completedToday++
        }

        // Calculate actual status based on time
        const duration = apt.duration_minutes || 50
        const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)
        const fifteenMinutesBefore = new Date(scheduledAt.getTime() - 15 * 60 * 1000)

        let displayStatus = apt.status

        // Override status based on time if status is booked, active, or in_progress
        if (apt.status === 'booked' || apt.status === 'active' || apt.status === 'in_progress') {
          if (now > sessionExpiry) {
            // Session has expired - if it was active/in_progress, mark as needs_note
            displayStatus =
              apt.status === 'active' || apt.status === 'in_progress' ? 'needs_note' : 'completed'
          } else if (now >= scheduledAt && now <= sessionExpiry) {
            // Session is currently happening
            displayStatus = 'in-progress'
          } else if (now >= fifteenMinutesBefore && now < scheduledAt) {
            // Can join soon (within 15 minutes of start)
            displayStatus = 'upcoming'
          }
        }

        todaySchedule.push({
          id: apt.id,
          appointmentId: apt.appointment_id,
          patient: {
            name: apt.patient_full_name || 'Patient',
            avatarUrl: apt.patient_avatar_url || undefined,
            id: apt.patient_id,
          },
          scheduledAt: scheduledAt.toISOString(),
          duration: apt.duration_minutes || 50,
          status: displayStatus,
          noteStatus: apt.note_status as 'completed' | 'pending' | null,
        })
      }

      if (scheduledAt >= weekStart && scheduledAt <= weekEnd) {
        weekSessions++
      }

      // Count pending notes: includes both "completed" and "needs_note" statuses with pending notes
      if (apt.status === 'needs_note') {
        pendingNotes++
        console.log(
          `[Dashboard] Incrementing pendingNotes for ${apt.appointment_id}, total: ${pendingNotes}`
        )

        const isOverdue = scheduledAt < twoDaysAgo
        actionRequired.push({
          id: apt.id,
          appointmentId: apt.appointment_id,
          type: 'note',
          title: 'Complete session note',
          description: `${apt.patient_full_name || 'Patient'} - Session on ${scheduledAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
          priority: isOverdue ? 'high' : 'medium',
          appointmentIdForLink: String(apt.id),
        })
      }

      // Track note hygiene stats
      if (apt.status === 'completed' || apt.status === 'needs_note') {
        if (apt.note_status === 'completed') {
          completedNotes++
        } else if (apt.note_status === 'pending') {
          if (scheduledAt < twoDaysAgo) {
            overdueNotes++
          } else {
            pendingNotesCount++
          }
        }
      }

      if (scheduledAt >= monthStart && scheduledAt <= monthEnd && apt.status === 'completed') {
        monthSessions++
      }
    })

    console.log(
      `[Dashboard] Final pending notes counts - pendingNotes: ${pendingNotes}, pendingNotesCount: ${pendingNotesCount}, overdueNotes: ${overdueNotes}`
    )

    todaySchedule.sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    )

    actionRequired.sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 }
      return priorityOrder[a.priority] - priorityOrder[b.priority]
    })

    const limitedActionRequired = actionRequired.slice(0, 5)

    // Get earnings from provider_ledger (the actual source of truth)
    let totalEarnings = 0
    let pendingPayout = 0
    let sessionEarnings = 0
    let insuranceClaims = 0
    let lastMonthEarnings = 0

    try {
      // Query for this month's earnings
      const thisMonthEarningsQuery = `
        SELECT 
          COALESCE(SUM(CASE WHEN entry_type = 'session' AND status = 'cleared' THEN amount ELSE 0 END), 0) as total_cleared
        FROM provider_ledger pl
        WHERE pl.provider_id = $1
          AND pl.created_at >= $2
          AND pl.created_at <= $3
      `

      // Query for ALL TIME balance (for pending payout calculation)
      const allTimeBalanceQuery = `
        SELECT 
          COALESCE(SUM(CASE WHEN entry_type = 'session' AND status = 'cleared' THEN amount ELSE 0 END), 0) as total_cleared,
          COALESCE(SUM(CASE WHEN entry_type = 'payout' THEN amount ELSE 0 END), 0) as total_paid_out
        FROM provider_ledger pl
        WHERE pl.provider_id = $1
      `

      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)

      console.log(`[Dashboard] Fetching earnings for provider ${uid}`)

      const [thisMonthResult, lastMonthResult, allTimeResult] = await Promise.all([
        db.query(thisMonthEarningsQuery, [uid, monthStart, monthEnd]),
        db.query(thisMonthEarningsQuery, [uid, lastMonthStart, lastMonthEnd]),
        db.query(allTimeBalanceQuery, [uid]),
      ])

      console.log(`[Dashboard] This month earnings:`, thisMonthResult.rows[0])
      console.log(`[Dashboard] Last month earnings:`, lastMonthResult.rows[0])
      console.log(`[Dashboard] All time balance:`, allTimeResult.rows[0])

      // This month's earnings for display
      totalEarnings = parseFloat(thisMonthResult.rows[0]?.total_cleared || '0')
      lastMonthEarnings = parseFloat(lastMonthResult.rows[0]?.total_cleared || '0')

      // Pending payout = ALL cleared earnings EVER - ALL payouts EVER
      const allTimeTotalCleared = parseFloat(allTimeResult.rows[0]?.total_cleared || '0')
      const allTimeTotalPaidOut = parseFloat(allTimeResult.rows[0]?.total_paid_out || '0')
      pendingPayout = allTimeTotalCleared - allTimeTotalPaidOut

      // For display purposes: split earnings (this is illustrative)
      sessionEarnings = totalEarnings * 0.7 // ~70% from sessions
      insuranceClaims = totalEarnings * 0.3 // ~30% from insurance

      console.log(
        `[Dashboard] Calculated: thisMonth=${totalEarnings}, pending=${pendingPayout} (cleared=${allTimeTotalCleared} - payouts=${allTimeTotalPaidOut})`
      )
    } catch (earningsError) {
      console.error('[Dashboard] Error fetching earnings from provider_ledger:', earningsError)
      // Leave at 0 if error
    }

    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 15)
    const nextPayoutDate = nextMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

    const totalNotes = completedNotes + pendingNotesCount + overdueNotes
    const completionRate = totalNotes > 0 ? Math.round((completedNotes / totalNotes) * 100) : 0

    // Calculate growth percentage
    const growth =
      lastMonthEarnings > 0
        ? Math.round(((totalEarnings - lastMonthEarnings) / lastMonthEarnings) * 100)
        : 0

    const response: ProviderDashboardApiResponse = {
      stats: {
        todaySessions,
        completedToday,
        weekSessions,
        pendingNotes,
        pendingPayout: Math.round(pendingPayout),
        nextPayoutDate,
      },
      todaySchedule,
      actionRequired: limitedActionRequired,
      earnings: {
        thisMonth: Math.round(totalEarnings),
        sessions: monthSessions,
        sessionEarnings: Math.round(sessionEarnings),
        insuranceClaims: Math.round(insuranceClaims),
        pendingPayout: Math.round(pendingPayout),
        growth,
      },
      noteHygiene: {
        completedNotes,
        pendingNotes: pendingNotesCount,
        overdueNotes,
        completionRate,
      },
    }

    auditLog(db, {
      userId: uid,
      action: 'READ',
      resourceType: 'dashboard_provider',
      req: request,
    })

    return NextResponse.json(response, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string; stack?: string }
    console.error('Error fetching provider dashboard data:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
      stack: pgError?.stack,
    })

    // Return empty data structure instead of mock data when database fails
    console.log('Database error - returning empty provider dashboard data')
    return NextResponse.json(
      {
        stats: {
          todaySessions: 0,
          completedToday: 0,
          weekSessions: 0,
          pendingNotes: 0,
          pendingPayout: 0,
          nextPayoutDate: '',
        },
        todaySchedule: [],
        actionRequired: [],
        nextSession: null,
      },
      { status: 200 }
    )
  }
}
