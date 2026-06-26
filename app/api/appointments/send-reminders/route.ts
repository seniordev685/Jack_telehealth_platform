import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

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

/**
 * Send appointment reminders (30 minutes and 1 minute before)
 * This endpoint should be called by a cron job every minute
 * GET /api/appointments/send-reminders
 */
export async function GET(request: NextRequest) {
  try {
    // Verify cron secret to prevent unauthorized access
    const authHeader = request.headers.get('Authorization')
    const cronSecret = process.env.CRON_SECRET || 'your-secret-key'

    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()
    const now = new Date()

    // Calculate time windows for 30-minute and 1-minute reminders
    const thirtyMinutesFromNow = new Date(now.getTime() + 30 * 60 * 1000)
    const thirtyOneMinutesFromNow = new Date(now.getTime() + 31 * 60 * 1000)
    const oneMinuteFromNow = new Date(now.getTime() + 1 * 60 * 1000)
    const twoMinutesFromNow = new Date(now.getTime() + 2 * 60 * 1000)

    let sentCount = 0

    // ============ 30-MINUTE REMINDERS ============
    // Find appointments scheduled between 30 and 31 minutes from now
    const thirtyMinQuery = `
      SELECT 
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.scheduled_at,
        p.display_name as patient_name,
        prov.display_name as provider_name
      FROM appointments a
      INNER JOIN users p ON a.patient_id = p.uid
      INNER JOIN users prov ON a.provider_id = prov.uid
      WHERE a.status IN ('booked', 'confirmed')
        AND a.scheduled_at >= $1
        AND a.scheduled_at < $2
    `
    const thirtyMinResult = await db.query(thirtyMinQuery, [
      thirtyMinutesFromNow.toISOString(),
      thirtyOneMinutesFromNow.toISOString(),
    ])

    for (const appointment of thirtyMinResult.rows) {
      const { appointment_id, patient_id, provider_id, scheduled_at, patient_name, provider_name } =
        appointment
      const formattedTime = new Date(scheduled_at).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })

      // Check if 30-minute reminder already sent
      const checkQuery = `
        SELECT 1 FROM notifications 
        WHERE user_id = $1 
          AND notification_type = 'appointment_reminder_30'
          AND action_url LIKE $2
        LIMIT 1
      `

      // Send to patient
      const patientExists = await db.query(checkQuery, [patient_id, `%${appointment_id}%`])
      if (patientExists.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [
            `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            patient_id,
            'appointment_reminder_30',
            'Appointment in 30 Minutes',
            `Your appointment with ${provider_name || 'your provider'} starts at ${formattedTime}`,
            `/dashboard/patient/appointments/${appointment_id}`,
          ]
        )
        sentCount++
      }

      // Send to provider
      const providerExists = await db.query(checkQuery, [provider_id, `%${appointment_id}%`])
      if (providerExists.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [
            `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            provider_id,
            'appointment_reminder_30',
            'Appointment in 30 Minutes',
            `Your appointment with ${patient_name || 'your patient'} starts at ${formattedTime}`,
            `/dashboard/provider/schedule`,
          ]
        )
        sentCount++
      }
    }

    // ============ 1-MINUTE REMINDERS ============
    // Find appointments scheduled between 1 and 2 minutes from now
    const oneMinQuery = `
      SELECT 
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.scheduled_at,
        p.display_name as patient_name,
        prov.display_name as provider_name
      FROM appointments a
      INNER JOIN users p ON a.patient_id = p.uid
      INNER JOIN users prov ON a.provider_id = prov.uid
      WHERE a.status IN ('booked', 'confirmed')
        AND a.scheduled_at >= $1
        AND a.scheduled_at < $2
    `
    const oneMinResult = await db.query(oneMinQuery, [
      oneMinuteFromNow.toISOString(),
      twoMinutesFromNow.toISOString(),
    ])

    for (const appointment of oneMinResult.rows) {
      const { appointment_id, patient_id, provider_id, scheduled_at, patient_name, provider_name } =
        appointment
      const formattedTime = new Date(scheduled_at).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })

      // Check if 1-minute reminder already sent
      const checkQuery = `
        SELECT 1 FROM notifications 
        WHERE user_id = $1 
          AND notification_type = 'appointment_reminder_1'
          AND action_url LIKE $2
        LIMIT 1
      `

      // Send to patient
      const patientExists = await db.query(checkQuery, [patient_id, `%${appointment_id}%`])
      if (patientExists.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [
            `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            patient_id,
            'appointment_reminder_1',
            'Appointment Starting Now!',
            `Your appointment with ${provider_name || 'your provider'} is starting at ${formattedTime}. Join now!`,
            `/dashboard/patient/care-room?session=${appointment_id}`,
          ]
        )
        sentCount++
      }

      // Send to provider
      const providerExists = await db.query(checkQuery, [provider_id, `%${appointment_id}%`])
      if (providerExists.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [
            `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            provider_id,
            'appointment_reminder_1',
            'Appointment Starting Now!',
            `Your appointment with ${patient_name || 'your patient'} is starting at ${formattedTime}. Join now!`,
            `/dashboard/provider/sessions/active?session=${appointment_id}`,
          ]
        )
        sentCount++
      }
    }

    return NextResponse.json({
      success: true,
      message: `Sent ${sentCount} reminders`,
      thirtyMinuteAppointments: thirtyMinResult.rows.length,
      oneMinuteAppointments: oneMinResult.rows.length,
      timestamp: now.toISOString(),
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error sending reminders:', error)
    return NextResponse.json({ error: err.message || 'Failed to send reminders' }, { status: 500 })
  }
}
