import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { generateAccessToken, createLivekitRoom } from '@/lib/livekit/room-manager'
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
 * GET /api/sessions/[id]
 * Retrieves session details and generates LiveKit access token
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: appointmentId } = await params

    // Get user ID from query parameter, header, or x-user-id header
    const url = new URL(request.url)
    const userIdFromQuery = url.searchParams.get('userId')
    const uidFromQuery = url.searchParams.get('uid')
    const userIdFromHeader = request.headers.get('x-user-id')

    const userId = userIdFromQuery || uidFromQuery || userIdFromHeader

    console.log('[Session API] Request details:', {
      url: request.url,
      appointmentId,
      userIdFromQuery,
      uidFromQuery,
      userIdFromHeader,
      finalUserId: userId,
      allQueryParams: Object.fromEntries(url.searchParams.entries()),
    })

    if (!userId) {
      console.error('[Session API] No user ID provided - request URL:', request.url)
      return NextResponse.json({ error: 'Unauthorized - No user ID provided' }, { status: 401 })
    }

    console.log('[Session API] Fetching session for user:', userId, 'appointment:', appointmentId)

    const db = getPool()

    // Fetch appointment details
    const appointmentQuery = `
      SELECT 
        a.id,
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.room_id,
        a.video_link,
        a.cal_com_event_id,
        u_patient.first_name as patient_first_name,
        u_patient.last_name as patient_last_name,
        u_patient.email as patient_email,
        u_patient.avatar_url as patient_avatar_url,
        u_patient.phone as patient_phone,
        u_provider.first_name as provider_first_name,
        u_provider.last_name as provider_last_name,
        u_provider.email as provider_email,
        (
          SELECT string_agg(ps.specialty, ', ')
          FROM provider_specialties ps
          WHERE ps.provider_id = a.provider_id
        ) as provider_specialties
      FROM appointments a
      LEFT JOIN users u_patient ON a.patient_id = u_patient.uid
      LEFT JOIN users u_provider ON a.provider_id = u_provider.uid
      LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      WHERE a.appointment_id = $1
      LIMIT 1
    `

    console.log('[Session API] Querying appointment with ID:', appointmentId)
    const result = await db.query(appointmentQuery, [appointmentId])
    console.log('[Session API] Query result rows:', result.rows.length)

    if (result.rows.length === 0) {
      console.error('[Session API] No appointment found with ID:', appointmentId)
      return NextResponse.json({ error: 'Session not found' }, { status: 404 })
    }

    const appointment = result.rows[0]
    console.log('[Session API] Found appointment:', {
      id: appointment.id,
      appointment_id: appointment.appointment_id,
      patient_id: appointment.patient_id,
      provider_id: appointment.provider_id,
      status: appointment.status,
    })

    // Verify user is part of this appointment
    if (appointment.patient_id !== userId && appointment.provider_id !== userId) {
      console.error('[Session API] User not authorized:', {
        userId,
        patient_id: appointment.patient_id,
        provider_id: appointment.provider_id,
      })
      return NextResponse.json(
        { error: 'Unauthorized - You are not part of this session' },
        { status: 403 }
      )
    }

    console.log(
      '[Session API] User authorized as:',
      appointment.provider_id === userId ? 'provider' : 'patient'
    )

    // Determine user role
    const userRole = appointment.provider_id === userId ? 'provider' : 'patient'

    // If room doesn't exist, create it
    let roomId = appointment.room_id
    let videoLink = appointment.video_link

    if (!roomId) {
      console.log(`Creating LiveKit room for appointment ${appointmentId}`)
      try {
        const livekitRoom = await createLivekitRoom({
          appointmentId,
          scheduledAt: new Date(appointment.scheduled_at),
          providerId: appointment.provider_id,
          patientId: appointment.patient_id,
        })

        roomId = livekitRoom.roomId
        videoLink = livekitRoom.url

        // Update appointment with room details
        const updateQuery = `
          UPDATE appointments
          SET room_id = $1, video_link = $2, updated_at = NOW()
          WHERE appointment_id = $3
        `
        await db.query(updateQuery, [roomId, videoLink, appointmentId])

        console.log(`LiveKit room created: ${roomId}`)
      } catch (livekitError: unknown) {
        const err = livekitError instanceof Error ? livekitError : { message: 'Unknown error' }
        console.error('Error creating LiveKit room:', livekitError)
        return NextResponse.json(
          {
            error: 'Failed to create video room',
            details: err.message,
          },
          { status: 500 }
        )
      }
    }

    // Generate access token for this user
    console.log(
      '[Session API] Generating access token for room:',
      roomId,
      'user:',
      userId,
      'role:',
      userRole
    )
    const accessToken = await generateAccessToken(roomId, userId, userRole)
    console.log('[Session API] Access token generated successfully')

    // Return session details
    const responseData = {
      success: true,
      session: {
        appointmentId: appointment.appointment_id,
        roomId,
        roomName: roomId,
        accessToken,
        scheduledAt: appointment.scheduled_at,
        durationMinutes: appointment.duration_minutes,
        status: appointment.status,
        videoLink,
        patient: {
          id: appointment.patient_id,
          firstName: appointment.patient_first_name,
          lastName: appointment.patient_last_name,
          email: appointment.patient_email,
          phone: appointment.patient_phone,
          avatarUrl: appointment.patient_avatar_url,
        },
        provider: {
          id: appointment.provider_id,
          firstName: appointment.provider_first_name,
          lastName: appointment.provider_last_name,
          email: appointment.provider_email,
          specialties: appointment.provider_specialties,
        },
        userRole,
      },
    }

    await auditLog(db, {
      userId,
      action: 'READ',
      resourceType: 'session',
      resourceId: appointmentId,
      metadata: { userRole },
      req: request,
    })

    console.log('[Session API] Returning session data successfully')
    return NextResponse.json(responseData)
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', stack: undefined, name: undefined, code: undefined }
    console.error('[Session API] Error fetching session details:', {
      message: err.message,
      stack: err.stack,
      name: err.name,
      code: (err as { code?: string }).code,
      appointmentId: params ? (await params).id : 'unknown',
    })
    return NextResponse.json(
      {
        error: 'Failed to fetch session details',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}
