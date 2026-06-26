import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { appointmentId, newScheduledAt, calComEventId, startTime, endTime } = body

    if (!appointmentId) {
      return NextResponse.json({ error: 'Missing appointmentId' }, { status: 400 })
    }

    const scheduledAt = startTime ? new Date(startTime) : new Date(newScheduledAt)
    const end = endTime ? new Date(endTime) : new Date(scheduledAt.getTime() + 50 * 60 * 1000)
    const durationMinutes = Math.round((end.getTime() - scheduledAt.getTime()) / (1000 * 60))

    const now = new Date()

    if (scheduledAt <= now) {
      return NextResponse.json(
        { error: 'New appointment time must be in the future' },
        { status: 400 }
      )
    }

    const db = getPool()

    const findQuery = `
      SELECT id, appointment_id, status, cal_com_event_id, scheduled_at
      FROM appointments
      WHERE appointment_id = $1
      LIMIT 1
    `
    const findResult = await db.query(findQuery, [appointmentId])

    if (findResult.rows.length === 0) {
      console.error(`Appointment not found: ${appointmentId}`)
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = findResult.rows[0]
    if (
      appointment.status !== 'booked' &&
      appointment.status !== 'pending' &&
      appointment.status !== 'confirmed'
    ) {
      return NextResponse.json(
        { error: `Cannot reschedule appointment with status: ${appointment.status}` },
        { status: 400 }
      )
    }

    const updateQuery = `
      UPDATE appointments
      SET scheduled_at = $1,
          duration_minutes = $2,
          updated_at = NOW()
      WHERE id = $3
      RETURNING appointment_id, scheduled_at
    `
    const updateResult = await db.query(updateQuery, [
      scheduledAt.toISOString(),
      durationMinutes,
      appointment.id,
    ])

    await auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: appointmentId,
      metadata: { newScheduledAt: scheduledAt.toISOString() },
      req: request,
    })

    if (calComEventId && calComEventId !== appointment.cal_com_event_id) {
      console.log(
        `Updating cal_com_event_id from ${appointment.cal_com_event_id} to ${calComEventId}`
      )
      const updateEventIdQuery = `
        UPDATE appointments
        SET cal_com_event_id = $1
        WHERE id = $2
      `
      await db.query(updateEventIdQuery, [calComEventId, appointment.id])
    }

    return NextResponse.json({
      success: true,
      appointment: {
        appointmentId: updateResult.rows[0].appointment_id,
        scheduledAt: updateResult.rows[0].scheduled_at,
        updatedAt: new Date().toISOString(),
      },
      message: 'Appointment rescheduled successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Appointment reschedule error:', error)
    return NextResponse.json(
      { error: 'Failed to reschedule appointment', details: err.message },
      { status: 500 }
    )
  }
}
