import { NextResponse } from 'next/server'
import { Pool } from 'pg'

interface NotificationApiResponse {
  notifications: Array<{
    id: string
    notificationId: string
    type: string
    title: string
    message: string
    time: string
    timestamp: string
    read: boolean
    urgent?: boolean
    actionUrl?: string
  }>
  stats: {
    unread: number
    appointments: number
    notes: number
    payments: number
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider Notifications DB query timeout after ${ms}ms: ${label}`)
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

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        notifications: [],
        stats: {
          unread: 0,
          appointments: 0,
          notes: 0,
          payments: 0,
        },
      },
      { status: 200 }
    )
  }

  try {
    const pool = getPool()

    // Fetch notifications for the provider
    const notificationsQuery = `
      SELECT 
        id,
        notification_id,
        notification_type,
        title,
        message,
        is_read,
        read_at,
        action_url,
        created_at
      FROM notifications
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 100
    `

    const notificationsResult = await withTimeout(
      pool.query(notificationsQuery, [providerId]),
      10000,
      'fetch_notifications'
    )

    const notifications = notificationsResult.rows.map(row => {
      const createdAt = new Date(row.created_at)
      const now = new Date()
      const timeDiff = now.getTime() - createdAt.getTime()

      // Calculate time ago string
      let timeAgo = ''
      if (timeDiff < 60000) {
        timeAgo = 'just now'
      } else if (timeDiff < 3600000) {
        const minutes = Math.floor(timeDiff / 60000)
        timeAgo = `${minutes} minute${minutes !== 1 ? 's' : ''} ago`
      } else if (timeDiff < 86400000) {
        const hours = Math.floor(timeDiff / 3600000)
        timeAgo = `${hours} hour${hours !== 1 ? 's' : ''} ago`
      } else {
        const days = Math.floor(timeDiff / 86400000)
        timeAgo = `${days} day${days !== 1 ? 's' : ''} ago`
      }

      return {
        id: row.notification_id || row.id.toString(),
        notificationId: row.notification_id,
        type: row.notification_type || 'system',
        title: row.title || 'Notification',
        message: row.message || '',
        time: timeAgo,
        timestamp: createdAt.toISOString(),
        read: row.is_read || false,
        urgent: row.notification_type === 'note' && !row.is_read && timeDiff > 86400000, // Urgent if note reminder > 24h old and unread
        actionUrl: row.action_url || undefined,
      }
    })

    // Calculate stats
    const stats = {
      unread: notifications.filter(n => !n.read).length,
      appointments: notifications.filter(
        n => n.type === 'appointment' || n.type === 'appointment_reminder'
      ).length,
      notes: notifications.filter(n => n.type === 'note' || n.type === 'note_reminder').length,
      payments: notifications.filter(n => n.type === 'payment').length,
    }

    const response: NotificationApiResponse = {
      notifications,
      stats,
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error('Error fetching provider notifications:', error)
    // Return empty array if table doesn't exist yet
    return NextResponse.json(
      {
        notifications: [],
        stats: {
          unread: 0,
          appointments: 0,
          notes: 0,
          payments: 0,
        },
      },
      { status: 200 }
    )
  }
}

export async function PATCH(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  try {
    const body = await request.json()
    const { notificationId, markAllRead } = body

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const pool = getPool()

    if (markAllRead) {
      // Mark all unread notifications as read
      const updateQuery = `
        UPDATE notifications
        SET is_read = true,
            read_at = CURRENT_TIMESTAMP
        WHERE user_id = $1
          AND is_read = false
      `
      await pool.query(updateQuery, [providerId])
      return NextResponse.json({ success: true, message: 'All notifications marked as read' })
    } else if (notificationId) {
      // Mark single notification as read
      const updateQuery = `
        UPDATE notifications
        SET is_read = true,
            read_at = CURRENT_TIMESTAMP
        WHERE user_id = $1
          AND notification_id = $2
      `
      await pool.query(updateQuery, [providerId, notificationId])
      return NextResponse.json({ success: true, message: 'Notification marked as read' })
    } else {
      return NextResponse.json({ error: 'Missing notificationId or markAllRead' }, { status: 400 })
    }
  } catch (error) {
    console.error('Error updating notification:', error)
    return NextResponse.json(
      {
        error: 'Failed to update notification',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')
  const notificationId = url.searchParams.get('notificationId')

  if (!providerId || !notificationId) {
    return NextResponse.json(
      { error: 'Missing providerId or notificationId parameter' },
      { status: 400 }
    )
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const pool = getPool()

    const deleteQuery = `
      DELETE FROM notifications
      WHERE user_id = $1
        AND notification_id = $2
    `

    await pool.query(deleteQuery, [providerId, notificationId])

    return NextResponse.json({ success: true, message: 'Notification deleted' })
  } catch (error) {
    console.error('Error deleting notification:', error)
    return NextResponse.json(
      {
        error: 'Failed to delete notification',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
