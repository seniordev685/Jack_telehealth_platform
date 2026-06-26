/**
 * Check for patients waiting in sessions
 * GET /api/notifications/patient-waiting
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'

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

export async function GET(request: NextRequest) {
  try {
    // Authenticate provider
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Find unread patient_waiting notifications for this provider,
    // but only for appointments that are still active (not ended/needs_note/completed)
    const notificationsQuery = `
      SELECT
        n.notification_id,
        n.message,
        n.action_url,
        n.created_at,
        a.appointment_id,
        u.display_name as patient_name
      FROM notifications n
      JOIN appointments a ON n.action_url LIKE '%' || a.appointment_id || '%'
      JOIN users u ON a.patient_id = u.uid
      WHERE n.user_id = $1
        AND n.notification_type = 'patient_waiting'
        AND n.is_read = false
        AND n.created_at > NOW() - INTERVAL '15 minutes'
        AND a.status IN ('booked', 'active')
      ORDER BY n.created_at DESC
    `

    const result = await db.query(notificationsQuery, [providerId])

    const waitingPatients = result.rows.map(row => ({
      appointmentId: row.appointment_id,
      patientName: row.patient_name,
      message: row.message,
      timestamp: row.created_at,
    }))

    return NextResponse.json({ waitingPatients })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error checking for waiting patients:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to check for waiting patients' },
      { status: 500 }
    )
  }
}
