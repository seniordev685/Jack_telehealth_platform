/**
 * Server-side notification utility
 * Writes notifications directly to PostgreSQL (no Firebase SDK needed).
 * Use this from API routes. The client-side Firebase listener picks them up
 * via the provider notifications API (/api/provider/notifications).
 */

import { Pool } from 'pg'
import { randomUUID } from 'crypto'

let pool: Pool | null = null

function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error('DATABASE_URL is not configured')
    pool = new Pool({ connectionString })
  }
  return pool
}

export type NotificationType =
  | 'appointment'
  | 'appointment_reminder'
  | 'appointment_cancelled'
  | 'message'
  | 'payment'
  | 'payment_failed'
  | 'note_reminder'
  | 'system'

export async function createServerNotification(
  userId: string,
  type: NotificationType,
  title: string,
  message: string,
  actionUrl?: string
): Promise<string> {
  const db = getPool()
  const notificationId = `notif_${randomUUID()}`

  await db.query(
    `INSERT INTO notifications (
      notification_id, user_id, notification_type, title, message, action_url, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
    [notificationId, userId, type, title, message, actionUrl || null]
  )

  return notificationId
}
