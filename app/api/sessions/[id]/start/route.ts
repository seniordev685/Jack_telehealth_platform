import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { AccessToken } from 'livekit-server-sdk'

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
 * Start a session - Provider accepts and starts the meeting
 * POST /api/sessions/[id]/start
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id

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

    // Verify appointment and provider
    const appointmentQuery = `
      SELECT a.id, a.appointment_id, a.provider_id, a.patient_id, a.status, a.room_id
      FROM appointments a
      WHERE a.appointment_id = $1 AND a.provider_id = $2
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, providerId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    // Get scheduled_at to validate time
    const appointmentTimeQuery = `
      SELECT scheduled_at, duration_minutes
      FROM appointments
      WHERE appointment_id = $1
      LIMIT 1
    `
    const timeResult = await db.query(appointmentTimeQuery, [appointmentId])
    const scheduledAt = timeResult.rows[0]?.scheduled_at
    const _durationMinutes = timeResult.rows[0]?.duration_minutes || 50

    // Validate that the appointment time allows starting (5 minutes before to 60 minutes after)
    if (scheduledAt) {
      const now = new Date()
      const scheduledTime = new Date(scheduledAt)
      const fiveMinutesBefore = new Date(scheduledTime.getTime() - 5 * 60 * 1000)
      const oneHourAfter = new Date(scheduledTime.getTime() + 60 * 60 * 1000)

      if (now.getTime() < fiveMinutesBefore.getTime()) {
        return NextResponse.json(
          {
            error: 'Session not available yet',
            message: `Session will be available 5 minutes before the scheduled time. Scheduled time: ${scheduledTime.toLocaleString()}`,
            scheduledAt: scheduledAt,
            canStartAt: fiveMinutesBefore.toISOString(),
          },
          { status: 400 }
        )
      }

      if (now.getTime() > oneHourAfter.getTime()) {
        return NextResponse.json(
          {
            error: 'Session has ended',
            message: `Session ended ${Math.round((now.getTime() - oneHourAfter.getTime()) / (1000 * 60))} minutes ago.`,
            scheduledAt: scheduledAt,
            endedAt: oneHourAfter.toISOString(),
          },
          { status: 400 }
        )
      }
    }

    // Generate LiveKit room name
    const roomName = `session-${appointment.appointment_id}`
    let roomId = appointment.room_id

    // Create room if it doesn't exist
    if (!roomId) {
      roomId = roomName
      await db.query(`UPDATE appointments SET room_id = $1, status = 'active' WHERE id = $2`, [
        roomId,
        appointment.id,
      ])
    } else {
      // Update status to active
      await db.query(`UPDATE appointments SET status = 'active' WHERE id = $1`, [appointment.id])
    }

    // Generate LiveKit token for provider
    const apiKey = process.env.LIVEKIT_API_KEY || 'demo-key'
    const apiSecret = process.env.LIVEKIT_API_SECRET || 'demo-secret'
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || 'wss://your-livekit-server.com'

    const at = new AccessToken(apiKey, apiSecret, {
      identity: providerId,
      name: 'Provider',
    })

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
      // Note: Recording permissions are handled server-side via Egress API
    })

    const livekitToken = await at.toJwt()

    // Update appointment with token
    await db.query(`UPDATE appointments SET livekit_token = $1 WHERE id = $2`, [
      livekitToken,
      appointment.id,
    ])

    // Create notification for patient that session has started
    const notificationId = `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    await db.query(
      `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
       VALUES ($1, $2, 'session_started', 'Session Started', 'Your provider has joined the session', 
               $3, NOW())`,
      [
        notificationId,
        appointment.patient_id,
        `/dashboard/patient/care-room?appointmentId=${appointment.appointment_id}`,
      ]
    )

    return NextResponse.json({
      success: true,
      roomId,
      livekitToken,
      wsUrl,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error starting session:', error)
    return NextResponse.json({ error: err.message || 'Failed to start session' }, { status: 500 })
  }
}
