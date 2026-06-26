import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

// Opt-in flag: only use the real database when explicitly enabled.
// By default (no env set), the dashboard will use fast, safe mock data
// and will NOT attempt any DB connection.

interface DashboardApiResponse {
  stats: {
    upcomingSessions: number
    totalSessions: number
    unreadMessages: number
    nextSessionTime: string | null
  }
  upcomingSessions: Array<{
    id: string
    appointmentId: string
    provider: {
      displayName: string
      avatarUrl?: string
    }
    scheduledAt: string
    duration: number
    status: string
    paymentStatus?: string
  }>
  recentMessages: Array<{
    id: string
    from: string
    avatar?: string
    preview: string
    time: string
    unread: boolean
  }>
  billing: {
    nextPayment: {
      amount: number
      dueDate: string
    } | null
    recentTransactions: Array<{
      id: string
      description: string
      amount: number
      date: string
    }>
  }
}

// Simple timeout helper so DB issues don't hang the dashboard for minutes
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)

      console.warn(`Dashboard DB query timeout after ${ms}ms: ${label}`)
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

function formatRelativeTime(date: Date): string {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMinutes = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMinutes / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffMinutes < 1) return 'just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  return `${diffDays}d ago`
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const uid = url.searchParams.get('uid')

  // Helper: always-available safe mock data (used when DB is missing or errors)
  const _buildFallback = (): DashboardApiResponse => {
    const now = new Date()
    const in40Minutes = new Date(now.getTime() + 40 * 60 * 1000)
    const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)

    return {
      stats: {
        upcomingSessions: 2,
        totalSessions: 24,
        unreadMessages: 5,
        nextSessionTime: '40m',
      },
      upcomingSessions: [
        {
          id: 'upcoming-1',
          appointmentId: 'apt-1',
          provider: {
            displayName: 'Dr. Sarah Chen',
            avatarUrl: '/asian-woman-doctor.png',
          },
          scheduledAt: in40Minutes.toISOString(),
          duration: 50,
          status: 'booked',
        },
        {
          id: 'upcoming-2',
          appointmentId: 'apt-2',
          provider: {
            displayName: 'Dr. Marcus Williams',
            avatarUrl: '/black-man-doctor.jpg',
          },
          scheduledAt: in3Days.toISOString(),
          duration: 50,
          status: 'booked',
        },
      ],
      recentMessages: [
        {
          id: 'msg-1',
          from: 'Dr. Sarah Chen',
          avatar: '/asian-woman-doctor.png',
          preview:
            'Thank you for sharing that during our last session. I wanted to follow up with a few resources...',
          time: '2h ago',
          unread: true,
        },
        {
          id: 'msg-2',
          from: 'Jack Teletherapy Support',
          avatar: '/customer-support-icon.png',
          preview:
            "Your insurance verification has been completed. You're all set for your next visit.",
          time: '1d ago',
          unread: true,
        },
        {
          id: 'msg-3',
          from: 'Dr. Marcus Williams',
          avatar: '/black-man-doctor.jpg',
          preview:
            'Here are the grounding exercises we discussed. Try them this week and let me know...',
          time: '3d ago',
          unread: false,
        },
      ],
      billing: {
        nextPayment: {
          amount: 35.0,
          dueDate: in3Days.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }),
        },
        recentTransactions: [
          {
            id: 'txn-1',
            description: 'Session with Dr. Chen',
            amount: 35.0,
            date: now.toLocaleDateString(),
          },
          {
            id: 'txn-2',
            description: 'Session with Dr. Williams',
            amount: 40.0,
            date: in3Days.toLocaleDateString(),
          },
        ],
      },
    }
  }

  // If we don't have a UID, return empty data
  if (!uid) {
    return NextResponse.json(
      {
        stats: {
          upcomingSessions: 0,
          totalSessions: 0,
          unreadMessages: 0,
          nextSessionTime: null,
        },
        upcomingSessions: [],
        recentMessages: [],
        billing: {
          nextPayment: null,
          recentTransactions: [],
        },
      },
      { status: 200 }
    )
  }

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        stats: {
          upcomingSessions: 0,
          totalSessions: 0,
          unreadMessages: 0,
          nextSessionTime: null,
        },
        upcomingSessions: [],
        recentMessages: [],
        billing: {
          nextPayment: null,
          recentTransactions: [],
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

    // Log the UID being used for debugging
    console.log('Dashboard API: Fetching data for uid:', uid)

    // 1) Today's sessions AND future sessions (to show next session even if today's are done)
    // Optimized: Use INNER JOIN and ensure indexes are used
    // Filter to show:
    // - All of today's sessions (including completed ones)
    // - Future sessions (for next session card)
    const upcomingPromise = db.query(
      `
      SELECT
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.payment_status,
        a.started_at,
        a.ended_at,
        u.display_name AS provider_name,
        u.avatar_url AS provider_avatar
      FROM appointments a
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE a.patient_id = $1
        AND a.status IN ('booked', 'scheduled', 'active', 'completed', 'in_progress', 'needs_note', 'no_show')
        AND (
          DATE(a.scheduled_at) = CURRENT_DATE
          OR (a.scheduled_at >= CURRENT_DATE AND a.status IN ('booked', 'scheduled', 'active', 'in_progress'))
        )
      ORDER BY a.scheduled_at ASC
      LIMIT 20
      `,
      [uid]
    )

    const totalSessionsPromise = db.query(
      `
      SELECT COUNT(*)::int AS count
      FROM appointments
      WHERE patient_id = $1
        AND status IN ('booked', 'active', 'needs_note', 'completed', 'no_show')
      `,
      [uid]
    )

    // Get unread message count from Firestore (messages are stored there, not in SQL)
    const unreadMessagesPromise = (async () => {
      try {
        // Import Firestore dynamically to avoid edge runtime issues
        const { db: firestoreDb } = await import('@/lib/firebase/config')
        const { collection, query, where, getDocs } = await import('firebase/firestore')

        if (!firestoreDb) {
          console.warn('Firestore not initialized, returning 0 unread messages')
          return { rows: [{ count: 0 }] }
        }

        // Query all conversations where this user is a participant
        const conversationsRef = collection(firestoreDb, 'conversations')
        const q = query(conversationsRef, where('participantIds', 'array-contains', uid))

        const snapshot = await getDocs(q)

        // Sum up unread counts for this user across all conversations
        let totalUnread = 0
        snapshot.forEach(doc => {
          const data = doc.data()
          const unreadCount = data.unreadCount?.[uid] || 0
          totalUnread += unreadCount
        })

        return { rows: [{ count: totalUnread }] }
      } catch (error) {
        console.error('Error fetching unread messages from Firestore:', error)
        return { rows: [{ count: 0 }] }
      }
    })()

    // 2) Recent messages
    // Optimized: Use INNER JOIN and ensure indexes are used
    const recentMessagesPromise = db.query(
      `
      SELECT 
        m.message_id,
        m.message_text,
        m.is_read,
        m.created_at,
        u.display_name AS sender_name,
        u.avatar_url AS sender_avatar
      FROM care_coordination_messages m
      INNER JOIN users u ON m.sender_id = u.uid
      WHERE m.patient_id = $1
      ORDER BY m.created_at DESC
      LIMIT 3
      `,
      [uid]
    )

    // 3) Billing: next payment & recent transactions
    // Optimized: Use INNER JOIN and ensure indexes are used
    const nextPaymentPromise = db.query(
      `
      SELECT 
        b.amount,
        a.copay_amount,
        a.scheduled_at
      FROM patient_billing b
      INNER JOIN appointments a ON b.appointment_id = a.id
      WHERE b.patient_id = $1
        AND b.status = 'pending'
      ORDER BY a.scheduled_at ASC
      LIMIT 1
      `,
      [uid]
    )

    const recentTransactionsPromise = db.query(
      `
      SELECT 
        b.billing_id,
        b.amount,
        b.created_at,
        u.display_name AS provider_name
      FROM patient_billing b
      INNER JOIN appointments a ON b.appointment_id = a.id
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE b.patient_id = $1
      ORDER BY b.created_at DESC
      LIMIT 2
      `,
      [uid]
    )

    const [
      upcomingResult,
      totalSessionsResult,
      unreadMessagesResult,
      recentMessagesResult,
      nextPaymentResult,
      recentTransactionsResult,
    ] = await withTimeout(
      Promise.all([
        upcomingPromise,
        totalSessionsPromise,
        unreadMessagesPromise,
        recentMessagesPromise,
        nextPaymentPromise,
        recentTransactionsPromise,
      ]),
      10000, // Increased timeout to 10 seconds for better reliability
      'DASHBOARD_PATIENT_QUERIES'
    )

    interface UpcomingAppointmentRow {
      id: number
      appointment_id: string
      scheduled_at: Date | string
      duration_minutes?: number
      status?: string
      payment_status?: string
      started_at?: Date | string | null
      ended_at?: Date | string | null
      provider_name?: string
      provider_avatar?: string
    }
    const upcomingRows = upcomingResult.rows as UpcomingAppointmentRow[]

    // Auto-update expired appointments based on whether they were actually attended
    const expiredCompletedIds: number[] = []
    const expiredNoShowIds: number[] = []

    upcomingRows.forEach(row => {
      const scheduledAt = new Date(row.scheduled_at)
      const duration = row.duration_minutes || 50
      const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)
      const currentTime = new Date()

      // If session has expired and status is still booked, active, or in-progress
      if (
        currentTime > sessionExpiry &&
        (row.status === 'booked' || row.status === 'active' || row.status === 'in-progress')
      ) {
        // Check if session was actually started (someone joined)
        if (row.started_at) {
          // Session was attended - mark as completed
          expiredCompletedIds.push(row.id)
          row.status = 'completed'
        } else {
          // Session was never started - mark as no_show
          expiredNoShowIds.push(row.id)
          row.status = 'no_show'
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

    // Compute next session time (relative)
    let nextSessionTime: string | null = null
    if (upcomingRows.length > 0) {
      const scheduled = new Date(upcomingRows[0].scheduled_at)
      const now = new Date()
      const diff = scheduled.getTime() - now.getTime()
      if (diff > 0) {
        const minutes = Math.floor(diff / 60000)
        const hours = Math.floor(minutes / 60)
        const days = Math.floor(hours / 24)
        if (days > 0) {
          nextSessionTime = `${days}d ${hours % 24}h`
        } else if (hours > 0) {
          nextSessionTime = `${hours}h ${minutes % 60}m`
        } else {
          nextSessionTime = `${minutes}m`
        }
      } else {
        nextSessionTime = 'Now'
      }
    }

    const upcomingSessions = upcomingRows.map(row => ({
      id: String(row.id),
      appointmentId: row.appointment_id as string,
      provider: {
        displayName: (row.provider_name as string) || 'Provider',
        avatarUrl: (row.provider_avatar as string) || undefined,
      },
      scheduledAt: (row.scheduled_at as Date).toISOString(),
      duration: Number(row.duration_minutes ?? 50),
      status: row.status as string,
      paymentStatus: row.payment_status || undefined,
      endedAt: row.ended_at ? (row.ended_at as Date).toISOString() : null,
    }))

    interface RecentMessageRow {
      message_id: string | number
      sender_name?: string
      sender_avatar?: string
      message_text?: string
      created_at: Date | string
      is_read?: boolean
    }
    const recentMessages = (recentMessagesResult.rows as RecentMessageRow[]).map(row => {
      const createdAt = row.created_at as Date
      return {
        id: row.message_id as string,
        from: (row.sender_name as string) || 'Unknown',
        avatar: (row.sender_avatar as string) || undefined,
        preview: String(row.message_text ?? '').slice(0, 80),
        time: formatRelativeTime(createdAt),
        unread: !row.is_read,
      }
    })

    const nextPaymentRow = nextPaymentResult.rows[0]
    const nextPayment = nextPaymentRow
      ? {
          amount: Number(nextPaymentRow.copay_amount ?? nextPaymentRow.amount ?? 0),
          dueDate: (nextPaymentRow.scheduled_at as Date).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }),
        }
      : null

    interface RecentTransactionRow {
      billing_id: string | number
      provider_name?: string
      amount?: number | string
      created_at: Date | string
    }
    const recentTransactions = (recentTransactionsResult.rows as RecentTransactionRow[]).map(
      row => ({
        id: row.billing_id as string,
        description: `Session with ${(row.provider_name as string) || 'Provider'}`,
        amount: Number(row.amount ?? 0),
        date: (row.created_at as Date).toLocaleDateString('en-US'),
      })
    )

    const response: DashboardApiResponse = {
      stats: {
        upcomingSessions: upcomingRows.length,
        totalSessions: totalSessionsResult.rows[0]?.count ?? 0,
        unreadMessages: unreadMessagesResult.rows[0]?.count ?? 0,
        nextSessionTime,
      },
      upcomingSessions,
      recentMessages,
      billing: {
        nextPayment,
        recentTransactions,
      },
    }

    const body = { ...response, uid }

    auditLog(db, {
      userId: uid,
      action: 'READ',
      resourceType: 'dashboard_patient',
      req: request,
    })

    return NextResponse.json(body, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    // Log detailed error information
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Patient dashboard DB timed out after 5s:', error.message)
    } else {
      const pgError = error as { code?: string; detail?: string; hint?: string }
      console.error('Error loading patient dashboard data from PostgreSQL:', {
        uid,
        message: err.message,
        code: pgError?.code,
        detail: pgError?.detail,
        hint: pgError?.hint,
        stack: err instanceof Error ? err.stack : undefined,
      })
    }

    // Return empty data instead of mock data when database fails
    console.error('Database error - returning empty data structure for uid:', uid)
    return NextResponse.json(
      {
        stats: {
          upcomingSessions: 0,
          totalSessions: 0,
          unreadMessages: 0,
          nextSessionTime: null,
        },
        upcomingSessions: [],
        recentMessages: [],
        billing: {
          nextPayment: null,
          recentTransactions: [],
        },
        uid,
        _error: error instanceof Error ? error.message : 'Database connection failed',
      },
      { status: 200 }
    )
  }
}
