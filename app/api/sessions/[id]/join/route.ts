import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { AccessToken } from 'livekit-server-sdk'
import { auditLog } from '@/lib/audit/logger'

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
 * Join a session - Patient or Provider joins the meeting
 * POST /api/sessions/[id]/join
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id

    // Get user ID from query parameter or Authorization header
    const url = new URL(request.url)
    let userId = url.searchParams.get('userId') || url.searchParams.get('uid')

    // If no userId in query, try to verify token
    if (!userId) {
      const authHeader = request.headers.get('Authorization')
      if (authHeader?.startsWith('Bearer ')) {
        try {
          const token = authHeader.split('Bearer ')[1]
          const decodedToken = await auth.verifyIdToken(token)
          userId = decodedToken.uid
        } catch (error) {
          console.error('[Join API] Failed to verify token:', error)
          // Fall through to return error
        }
      }
    }

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized - No user ID provided' }, { status: 401 })
    }

    console.log('[Join API] User joining session:', userId, 'appointment:', appointmentId)

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Get appointment
    const appointmentQuery = `
      SELECT a.id, a.appointment_id, a.provider_id, a.patient_id, a.status, a.room_id, a.livekit_token,
             u.display_name, u.user_type
      FROM appointments a
      INNER JOIN users u ON u.uid = $2
      WHERE a.appointment_id = $1 AND (a.provider_id = $2 OR a.patient_id = $2)
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, userId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]
    const isProvider = appointment.provider_id === userId
    const isPatient = appointment.patient_id === userId

    // Get scheduled_at to validate time
    const appointmentTimeQuery = `
      SELECT scheduled_at, duration_minutes
      FROM appointments
      WHERE appointment_id = $1
      LIMIT 1
    `
    const timeResult = await db.query(appointmentTimeQuery, [appointmentId])
    const scheduledAt = timeResult.rows[0]?.scheduled_at
    const durationMinutes = timeResult.rows[0]?.duration_minutes || 50

    // Validate that the appointment time allows joining (15 minutes before to schedule_at + duration_minutes)
    if (scheduledAt) {
      const now = new Date()
      const scheduledTime = new Date(scheduledAt)
      const fifteenMinutesBefore = new Date(scheduledTime.getTime() - 15 * 60 * 1000)
      const sessionExpiry = new Date(scheduledTime.getTime() + durationMinutes * 60 * 1000)

      if (now.getTime() < fifteenMinutesBefore.getTime()) {
        return NextResponse.json(
          {
            error: 'Session not available yet',
            message: `Session will be available 15 minutes before the scheduled time. Scheduled time: ${scheduledTime.toLocaleString()}`,
            scheduledAt: scheduledAt,
            canJoinAt: fifteenMinutesBefore.toISOString(),
          },
          { status: 400 }
        )
      }

      if (now.getTime() > sessionExpiry.getTime()) {
        return NextResponse.json(
          {
            error: 'Session has expired',
            message: `Session expired ${Math.round((now.getTime() - sessionExpiry.getTime()) / (1000 * 60))} minutes ago.`,
            scheduledAt: scheduledAt,
            expiredAt: sessionExpiry.toISOString(),
          },
          { status: 400 }
        )
      }
    }

    // If patient joins and session is not active, notify provider
    if (isPatient && appointment.status !== 'active') {
      // Check if provider is already in the room
      const providerCheck = await db.query(
        `SELECT COUNT(*) as count FROM appointments 
         WHERE appointment_id = $1 AND status = 'active' AND room_id IS NOT NULL`,
        [appointmentId]
      )

      if (providerCheck.rows[0].count === '0') {
        // Notify provider that patient is waiting
        const notificationId = `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        await db.query(
          `INSERT INTO notifications (notification_id, user_id, notification_type, title, message, action_url, created_at)
           VALUES ($1, $2, 'patient_waiting', 'Patient Waiting', 'Your patient has joined the session and is waiting for you', 
                   $3, NOW())`,
          [
            notificationId,
            appointment.provider_id,
            `/dashboard/provider/sessions?appointmentId=${appointment.appointment_id}`,
          ]
        )
      }
    }

    // Generate or get room name
    const roomName = appointment.room_id || `session-${appointment.appointment_id}`

    // Generate LiveKit token
    const apiKey = process.env.LIVEKIT_API_KEY || 'demo-key'
    const apiSecret = process.env.LIVEKIT_API_SECRET || 'demo-secret'
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || 'wss://your-livekit-server.com'

    const at = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: appointment.display_name || (isProvider ? 'Provider' : 'Patient'),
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

    // Update room_id if not set
    if (!appointment.room_id) {
      await db.query(`UPDATE appointments SET room_id = $1 WHERE id = $2`, [
        roomName,
        appointment.id,
      ])
    }

    await auditLog(db, {
      userId,
      action: 'ACCESS',
      resourceType: 'session',
      resourceId: appointmentId,
      metadata: { isProvider, roomName },
      req: request,
    })

    return NextResponse.json({
      success: true,
      roomId: roomName,
      livekitToken,
      wsUrl,
      isProvider,
      sessionStatus: appointment.status,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error joining session:', err)
    return NextResponse.json({ error: err.message || 'Failed to join session' }, { status: 500 })
  }
}
