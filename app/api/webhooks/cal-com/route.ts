import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import crypto from 'crypto'
import { createLivekitRoom, deleteLivekitRoom } from '@/lib/livekit/room-manager'

interface CalComAttendee {
  email?: string
  name?: string
}

interface CalComBookingPayload {
  id?: string
  uid?: string
  bookingId?: string
  startTime?: string
  endTime?: string
  attendees?: CalComAttendee[]
  organizer?: {
    email?: string
    name?: string
  }
  rescheduleUid?: string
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

/**
 * Cal.com Webhook Handler
 *
 * Receives booking events from Cal.com and saves them to the database.
 *
 * Webhook events:
 * - BOOKING_CREATED: When a new appointment is booked
 * - BOOKING_CANCELLED: When an appointment is cancelled
 * - BOOKING_RESCHEDULED: When an appointment is rescheduled
 *
 * To set up the webhook in Cal.com:
 * 1. Go to Settings > Webhooks
 * 2. Add webhook URL: https://yourdomain.com/api/webhooks/cal-com
 * 3. Select events: BOOKING_CREATED, BOOKING_CANCELLED, BOOKING_RESCHEDULED
 * 4. (Optional) Add webhook secret for verification
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    const webhookSecret = process.env.CAL_COM_WEBHOOK_SECRET
    if (webhookSecret) {
      const signature = request.headers.get('cal-signature')
      if (!signature) {
        console.warn('Cal.com webhook missing signature header')
        return NextResponse.json({ error: 'Missing signature' }, { status: 401 })
      }

      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(body))
        .digest('hex')

      if (signature !== expectedSignature) {
        console.warn('Cal.com webhook signature verification failed')
        return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
      }
    }

    const { triggerEvent, payload } = body

    if (!triggerEvent || !payload) {
      return NextResponse.json({ error: 'Missing triggerEvent or payload' }, { status: 400 })
    }

    const db = getPool()

    switch (triggerEvent) {
      case 'BOOKING_CREATED':
        return await handleBookingCreated(db, payload)

      case 'BOOKING_CANCELLED':
        return await handleBookingCancelled(db, payload)

      case 'BOOKING_RESCHEDULED':
        return await handleBookingRescheduled(db, payload)

      default:
        console.log(`Unhandled Cal.com webhook event: ${triggerEvent}`)
        return NextResponse.json({ message: `Event ${triggerEvent} not handled` }, { status: 200 })
    }
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error processing Cal.com webhook:', error)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}

async function handleBookingCreated(db: Pool, payload: CalComBookingPayload) {
  try {
    const { id: calComEventId, startTime, endTime, attendees, organizer } = payload

    if (!calComEventId || !startTime) {
      console.error('Missing required fields in Cal.com booking payload:', {
        hasId: !!calComEventId,
        hasStartTime: !!startTime,
        payloadKeys: Object.keys(payload || {}),
      })
      return NextResponse.json(
        { error: 'Missing required booking fields (id or startTime)' },
        { status: 400 }
      )
    }

    let patientEmail: string | null = null

    if (attendees && Array.isArray(attendees) && attendees.length > 0) {
      const organizerEmail = organizer?.email?.toLowerCase()
      const patientAttendee = attendees.find((a: CalComAttendee) => {
        const attendeeEmail = a?.email?.toLowerCase()
        return attendeeEmail && attendeeEmail !== organizerEmail
      })

      if (patientAttendee?.email) {
        patientEmail = patientAttendee.email
      } else if (attendees[0]?.email) {
        patientEmail = attendees[0].email
      }
    }

    if (!patientEmail) {
      console.error('No patient email found in attendees:', { attendees, organizer })
      return NextResponse.json(
        { error: 'Patient email not found in booking attendees' },
        { status: 400 }
      )
    }

    const providerCalComUsername =
      (organizer as { username?: string; email?: string })?.username ||
      (organizer as { username?: string; email?: string })?.email?.split('@')[0] ||
      (payload as { user?: { username?: string } })?.user?.username

    if (!providerCalComUsername) {
      console.error('No provider cal.com username found')
      return NextResponse.json({ error: 'Provider cal.com username not found' }, { status: 400 })
    }

    const patientQuery = `
      SELECT uid, email, user_type
      FROM users
      WHERE LOWER(email) = LOWER($1)
      AND user_type = 'patient'
      LIMIT 1
    `
    const patientResult = await db.query(patientQuery, [patientEmail])

    if (patientResult.rows.length === 0) {
      console.warn(`Patient not found for email: ${patientEmail}`)
      return NextResponse.json(
        {
          error: 'Patient not found',
          message: `No patient account found for email: ${patientEmail}. Patient must sign up first.`,
        },
        { status: 404 }
      )
    }

    const patientId = patientResult.rows[0].uid

    const providerQuery = `
      SELECT pp.provider_id, pp.base_rate, u.uid
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE pp.cal_com_username = $1
      AND u.user_type = 'provider'
      AND u.is_active = TRUE
      LIMIT 1
    `
    const providerResult = await db.query(providerQuery, [providerCalComUsername])

    if (providerResult.rows.length === 0) {
      console.error(`Provider not found for cal.com username: ${providerCalComUsername}`)
      return NextResponse.json(
        {
          error: 'Provider not found',
          message: `No provider found with cal.com username: ${providerCalComUsername}`,
        },
        { status: 404 }
      )
    }

    const providerId = providerResult.rows[0].provider_id
    const baseRate = parseFloat(providerResult.rows[0].base_rate || '0')

    if (!startTime || !endTime) {
      return NextResponse.json({ error: 'Missing startTime or endTime' }, { status: 400 })
    }

    const start = new Date(startTime)
    const end = new Date(endTime)
    const durationMinutes = Math.round((end.getTime() - start.getTime()) / (1000 * 60))

    const existingAppointmentQuery = `
      SELECT id, appointment_id
      FROM appointments
      WHERE cal_com_event_id = $1
      LIMIT 1
    `
    const existingResult = await db.query(existingAppointmentQuery, [calComEventId.toString()])

    if (existingResult.rows.length > 0) {
      return NextResponse.json({
        success: true,
        message: 'Appointment already exists',
        appointmentId: existingResult.rows[0].appointment_id,
      })
    }

    let copayAmount: number | null = null
    try {
      const patientProfileQuery = `
        SELECT primary_insurance
        FROM patient_profiles
        WHERE patient_id = $1
        LIMIT 1
      `
      const profileResult = await db.query(patientProfileQuery, [patientId])

      if (profileResult.rows.length > 0 && profileResult.rows[0].primary_insurance) {
        const _insurance = profileResult.rows[0].primary_insurance.toLowerCase()
        copayAmount = baseRate * 0.2 // Example: 20% copay
      }
    } catch (error) {
      console.warn('Error calculating copay:', error)
    }

    const appointmentId = `appt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    const insertQuery = `
      INSERT INTO appointments (
        appointment_id,
        patient_id,
        provider_id,
        scheduled_at,
        duration_minutes,
        status,
        cal_com_event_id,
        copay_amount,
        payment_status,
        hold_expires_at,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      RETURNING id, appointment_id, scheduled_at
    `

    const scheduledAt = new Date(startTime)
    const scheduledAtUTC = new Date(
      Date.UTC(
        scheduledAt.getUTCFullYear(),
        scheduledAt.getUTCMonth(),
        scheduledAt.getUTCDate(),
        scheduledAt.getUTCHours(),
        scheduledAt.getUTCMinutes(),
        scheduledAt.getUTCSeconds(),
        scheduledAt.getUTCMilliseconds()
      )
    )

    const now = new Date()
    const holdExpiresAt = scheduledAtUTC > now ? new Date(now.getTime() + 10 * 60 * 1000) : null

    const insertResult = await db.query(insertQuery, [
      appointmentId,
      patientId,
      providerId,
      scheduledAtUTC.toISOString(),
      durationMinutes,
      'booked',
      calComEventId.toString(),
      copayAmount,
      'pending',
      holdExpiresAt ? holdExpiresAt.toISOString() : null,
    ])

    // Create LiveKit room for the appointment
    let roomId: string | null = null
    let videoLink: string | null = null

    try {
      console.log(`Creating LiveKit room for appointment ${appointmentId}`)
      const livekitRoom = await createLivekitRoom({
        appointmentId,
        scheduledAt: scheduledAtUTC,
        providerId,
        patientId,
      })

      roomId = livekitRoom.roomId
      videoLink = livekitRoom.url

      // Update appointment with LiveKit room details
      const updateQuery = `
        UPDATE appointments
        SET room_id = $1, video_link = $2, updated_at = NOW()
        WHERE appointment_id = $3
      `
      await db.query(updateQuery, [roomId, videoLink, appointmentId])

      console.log(`LiveKit room created: ${roomId}, URL: ${videoLink}`)
    } catch (livekitError: unknown) {
      console.error('Error creating LiveKit room:', livekitError)
      // Don't fail the whole booking if LiveKit room creation fails
      // Room can be created later if needed
    }

    auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: appointmentId,
      metadata: { trigger: 'cal_com_booking_created', calComEventId, patientId, providerId },
    })

    return NextResponse.json({
      success: true,
      message: 'Appointment created successfully',
      appointmentId: insertResult.rows[0].appointment_id,
      id: insertResult.rows[0].id,
      roomId,
      videoLink,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error handling booking created:', error)
    return NextResponse.json(
      { error: 'Failed to create appointment', details: err.message },
      { status: 500 }
    )
  }
}

async function handleBookingCancelled(db: Pool, payload: CalComBookingPayload) {
  try {
    const { id: calComEventId } = payload

    if (!calComEventId) {
      return NextResponse.json({ error: 'Missing cal.com event ID' }, { status: 400 })
    }

    const findQuery = `
      SELECT id, appointment_id, status, room_id
      FROM appointments
      WHERE cal_com_event_id = $1
      LIMIT 1
    `
    const findResult = await db.query(findQuery, [calComEventId.toString()])

    if (findResult.rows.length === 0) {
      console.warn(`Appointment not found for cancelled Cal.com event: ${calComEventId}`)
      return NextResponse.json({
        success: true,
        message: 'Appointment not found (may have been already cancelled)',
      })
    }

    const appointmentId = findResult.rows[0].id
    const currentStatus = findResult.rows[0].status
    const roomId = findResult.rows[0].room_id

    if (currentStatus === 'cancelled' || currentStatus === 'completed') {
      return NextResponse.json({
        success: true,
        message: 'Appointment already in final state',
      })
    }

    const updateQuery = `
      UPDATE appointments
      SET status = 'cancelled',
          updated_at = NOW()
      WHERE id = $1
      RETURNING appointment_id
    `
    const updateResult = await db.query(updateQuery, [appointmentId])

    const cancellationQuery = `
      INSERT INTO appointment_cancellations (
        appointment_id,
        cancelled_by,
        cancellation_reason,
        cancelled_at
      )
      VALUES ($1, $2, $3, NOW())
    `
    await db.query(cancellationQuery, [appointmentId, 'system', 'Cancelled via Cal.com'])

    // Delete LiveKit room if it exists
    if (roomId) {
      try {
        console.log(`Deleting LiveKit room: ${roomId}`)
        await deleteLivekitRoom(roomId)
        console.log(`LiveKit room deleted successfully`)
      } catch (livekitError: unknown) {
        console.error('Error deleting LiveKit room:', livekitError)
        // Don't fail the cancellation if room deletion fails
      }
    }

    auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: updateResult.rows[0].appointment_id,
      metadata: { trigger: 'cal_com_booking_cancelled', calComEventId },
    })

    return NextResponse.json({
      success: true,
      message: 'Appointment cancelled successfully',
      appointmentId: updateResult.rows[0].appointment_id,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error handling booking cancelled:', error)
    return NextResponse.json(
      { error: 'Failed to cancel appointment', details: err.message },
      { status: 500 }
    )
  }
}

async function handleBookingRescheduled(db: Pool, payload: CalComBookingPayload) {
  try {
    const calComEventId = payload.id || payload.uid || payload.bookingId
    const rescheduleUid = payload.rescheduleUid
    const startTime = payload.startTime
    const endTime = payload.endTime

    if (!startTime) {
      console.error('❌ Missing startTime in reschedule webhook')
      return NextResponse.json({ error: 'Missing required field: startTime' }, { status: 400 })
    }

    let findResult

    if (rescheduleUid) {
      const findQuery = `
        SELECT id, appointment_id, status, cal_com_event_id, scheduled_at, room_id, provider_id, patient_id
        FROM appointments
        WHERE cal_com_event_id = $1
        LIMIT 1
      `
      findResult = await db.query(findQuery, [rescheduleUid.toString()])
    }

    if (!findResult || findResult.rows.length === 0) {
      if (calComEventId) {
        const findQuery = `
          SELECT id, appointment_id, status, cal_com_event_id, scheduled_at, room_id, provider_id, patient_id
          FROM appointments
          WHERE cal_com_event_id = $1
          LIMIT 1
        `
        findResult = await db.query(findQuery, [calComEventId.toString()])
      }
    }

    if (!findResult || findResult.rows.length === 0) {
      const fallbackQuery = `
        SELECT id, appointment_id, status, cal_com_event_id, scheduled_at, room_id, provider_id, patient_id
        FROM appointments
        WHERE status IN ('booked', 'pending', 'confirmed')
          AND scheduled_at > NOW() - INTERVAL '2 days'
          AND scheduled_at < NOW() + INTERVAL '30 days'
        ORDER BY created_at DESC
        LIMIT 3
      `
      const fallbackResult = await db.query(fallbackQuery)

      if (fallbackResult.rows.length === 1) {
        findResult = fallbackResult
      }
    }

    if (!findResult || findResult.rows.length === 0) {
      console.error(`❌ FAILED: Appointment not found after all attempts`)
      console.error(`Tried: rescheduleUid=${rescheduleUid}, calComEventId=${calComEventId}`)
      return NextResponse.json(
        { error: 'Appointment not found', triedIds: { rescheduleUid, calComEventId } },
        { status: 404 }
      )
    }

    const appointmentId = findResult.rows[0].id
    const appointmentUid = findResult.rows[0].appointment_id
    const oldCalComEventId = findResult.rows[0].cal_com_event_id
    const _oldScheduledAt = findResult.rows[0].scheduled_at
    const existingRoomId = findResult.rows[0].room_id
    const providerId = findResult.rows[0].provider_id
    const patientId = findResult.rows[0].patient_id

    const start = new Date(startTime)
    const end = endTime ? new Date(endTime) : new Date(start.getTime() + 50 * 60 * 1000)
    const durationMinutes = Math.round((end.getTime() - start.getTime()) / (1000 * 60))

    const updateQuery = `
      UPDATE appointments
      SET scheduled_at = $1,
          duration_minutes = $2,
          cal_com_event_id = $3,
          updated_at = NOW()
      WHERE id = $4
      RETURNING appointment_id, scheduled_at, cal_com_event_id
    `
    const newEventId = calComEventId || oldCalComEventId
    const updateResult = await db.query(updateQuery, [
      start.toISOString(),
      durationMinutes,
      newEventId,
      appointmentId,
    ])

    // Create LiveKit room if it doesn't exist yet
    let roomId = existingRoomId
    let videoLink: string | null = null

    if (!existingRoomId && appointmentUid && providerId && patientId) {
      try {
        console.log(`Creating LiveKit room for rescheduled appointment ${appointmentUid}`)
        const livekitRoom = await createLivekitRoom({
          appointmentId: appointmentUid,
          scheduledAt: start,
          providerId,
          patientId,
        })

        roomId = livekitRoom.roomId
        videoLink = livekitRoom.url

        // Update appointment with LiveKit room details
        const roomUpdateQuery = `
          UPDATE appointments
          SET room_id = $1, video_link = $2, updated_at = NOW()
          WHERE id = $3
        `
        await db.query(roomUpdateQuery, [roomId, videoLink, appointmentId])

        console.log(`LiveKit room created for rescheduled appointment: ${roomId}`)
      } catch (livekitError: unknown) {
        console.error('Error creating LiveKit room for rescheduled appointment:', livekitError)
        // Don't fail the reschedule if LiveKit room creation fails
      }
    }

    auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: updateResult.rows[0].appointment_id,
      metadata: {
        trigger: 'cal_com_booking_rescheduled',
        newScheduledAt: updateResult.rows[0].scheduled_at,
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Appointment rescheduled successfully',
      appointmentId: updateResult.rows[0].appointment_id,
      scheduledAt: updateResult.rows[0].scheduled_at,
      roomId,
      videoLink,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error handling booking rescheduled:', error)
    return NextResponse.json(
      { error: 'Failed to reschedule appointment', details: err.message },
      { status: 500 }
    )
  }
}
