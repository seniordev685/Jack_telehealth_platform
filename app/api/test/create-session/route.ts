import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { createLivekitRoom } from '@/lib/livekit/room-manager'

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
 * POST /api/test/create-session
 * Creates a test session between test patient and provider
 * Scheduled to start 5 minutes from now
 */
export async function POST(_request: NextRequest) {
  try {
    const db = getPool()

    // Test user IDs
    const patientId = 'C5TXG81wvFXmoSFBEob0YY7XQyG2'
    const providerId = 'SfumQxcYhFMY6dCtrp0BOoLpTHx1'
    const durationMinutes = 60
    const status = 'booked'

    // Calculate scheduled time: 5 minutes from now
    const now = new Date()
    const scheduledAt = new Date(now.getTime() + 5 * 60 * 1000) // 5 minutes from now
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

    // Generate unique appointment ID
    const appointmentId = `appt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    // Verify users exist
    const patientCheck = await db.query(
      'SELECT uid, first_name, last_name FROM users WHERE uid = $1 LIMIT 1',
      [patientId]
    )
    if (patientCheck.rows.length === 0) {
      return NextResponse.json({ error: 'Test patient not found' }, { status: 404 })
    }

    const providerCheck = await db.query(
      'SELECT uid, first_name, last_name FROM users WHERE uid = $1 LIMIT 1',
      [providerId]
    )
    if (providerCheck.rows.length === 0) {
      return NextResponse.json({ error: 'Test provider not found' }, { status: 404 })
    }

    // Insert appointment into database
    const insertQuery = `
      INSERT INTO appointments (
        appointment_id,
        patient_id,
        provider_id,
        scheduled_at,
        duration_minutes,
        status,
        copay_amount,
        payment_status,
        hold_expires_at,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NULL, 'pending', NULL, NOW(), NOW())
      RETURNING id, appointment_id, scheduled_at
    `

    const insertResult = await db.query(insertQuery, [
      appointmentId,
      patientId,
      providerId,
      scheduledAtUTC.toISOString(),
      durationMinutes,
      status,
    ])

    if (insertResult.rows.length === 0) {
      return NextResponse.json({ error: 'Failed to create appointment' }, { status: 500 })
    }

    // Create LiveKit room for the appointment
    let roomId: string | null = null
    let videoLink: string | null = null

    try {
      console.log(`Creating LiveKit room for test appointment ${appointmentId}`)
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
      const errorMessage = livekitError instanceof Error ? livekitError.message : 'Unknown error'
      console.error('Error creating LiveKit room:', errorMessage)
      // Don't fail the whole appointment creation if LiveKit room creation fails
      // Room can be created later if needed
    }

    console.log('Test session created successfully:', {
      appointmentId: insertResult.rows[0]?.appointment_id,
      patientId,
      providerId,
      scheduledAt: insertResult.rows[0]?.scheduled_at,
      roomId,
    })

    return NextResponse.json({
      success: true,
      message: 'Test session created successfully',
      appointment: {
        appointmentId: insertResult.rows[0]?.appointment_id,
        id: insertResult.rows[0]?.id,
        patientId,
        providerId,
        scheduledAt: insertResult.rows[0]?.scheduled_at,
        durationMinutes,
        status,
        roomId,
        videoLink,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating test session:', error)
    return NextResponse.json(
      { error: 'Failed to create test session', details: err.message },
      { status: 500 }
    )
  }
}
