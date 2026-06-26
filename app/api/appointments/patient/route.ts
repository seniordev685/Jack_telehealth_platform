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

/**
 * GET - Fetch appointments for a specific patient and provider
 * Query params: patientId, providerId
 * Used by provider to view a patient's schedule
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const patientId = searchParams.get('patientId')
    const providerId = searchParams.get('providerId')

    if (!patientId) {
      return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 })
    }

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ appointments: [] }, { status: 200 })
    }

    const db = getPool()
    await db.query('SELECT 1') // Test connection

    // Query appointments for this patient with this provider
    const appointmentsQuery = `
      SELECT
        a.id,
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.scheduled_at,
        a.started_at,
        a.ended_at,
        a.duration_minutes,
        a.status,
        a.payment_status,
        a.copay_amount,
        a.room_id,
        a.cal_com_event_id,
        u.display_name as patient_name,
        u.avatar_url as patient_avatar
      FROM appointments a
      LEFT JOIN users u ON a.patient_id = u.uid
      WHERE a.patient_id = $1
        AND a.provider_id = $2
      ORDER BY a.scheduled_at DESC
      LIMIT 100
    `

    const result = await db.query(appointmentsQuery, [patientId, providerId])

    interface AppointmentRow {
      id: number
      appointment_id: string
      patient_id: string
      provider_id: string
      scheduled_at: Date | string
      started_at?: Date | string
      ended_at?: Date | string
      duration_minutes?: number
      status?: string
      payment_status?: string
      copay_amount?: number | string
      room_id?: string
      cal_com_event_id?: string
      patient_name?: string
      patient_avatar?: string
    }
    const appointments = result.rows.map((row: AppointmentRow) => ({
      id: String(row.id),
      appointmentId: row.appointment_id,
      patientId: row.patient_id,
      providerId: row.provider_id,
      scheduledAt: row.scheduled_at,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      duration: Number(row.duration_minutes || 50),
      status: row.status || 'booked',
      paymentStatus: row.payment_status,
      copayAmount: row.copay_amount ? Number(row.copay_amount) : undefined,
      roomId: row.room_id,
      calComEventId: row.cal_com_event_id,
      patient: {
        name: row.patient_name || 'Patient',
        avatarUrl: row.patient_avatar,
      },
    }))

    await auditLog(db, {
      userId: patientId,
      action: 'READ',
      resourceType: 'appointment',
      metadata: { count: appointments.length },
      req: request,
    })

    return NextResponse.json({
      appointments,
      count: appointments.length,
    })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string; hint?: string }
    console.error('Error fetching patient appointments:', {
      message: err?.message,
      code: err?.code,
      detail: err?.detail,
    })

    return NextResponse.json(
      {
        error: err?.message || 'Failed to fetch appointments',
        appointments: [],
      },
      { status: 500 }
    )
  }
}
