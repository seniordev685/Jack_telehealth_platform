import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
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
 * Get all recordings for a session
 * GET /api/sessions/[id]/recordings
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id

    // Authenticate user
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Verify user has access to this appointment (patient or provider)
    const appointmentQuery = `
      SELECT a.id, a.appointment_id, a.patient_id, a.provider_id
      FROM appointments a
      WHERE a.appointment_id = $1
        AND (a.patient_id = $2 OR a.provider_id = $2)
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, userId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    // Get all recordings for this appointment
    const recordingsQuery = `
      SELECT 
        recording_id,
        livekit_recording_id,
        recording_url,
        duration_seconds,
        file_size_bytes,
        recording_status,
        created_at,
        completed_at
      FROM session_recordings
      WHERE appointment_id = $1
      ORDER BY created_at DESC
    `
    const recordingsResult = await db.query(recordingsQuery, [appointment.id])

    await auditLog(db, {
      userId,
      action: 'READ',
      resourceType: 'recording',
      resourceId: appointmentId,
      metadata: { count: recordingsResult.rows.length },
      req: request,
    })

    return NextResponse.json({
      success: true,
      recordings: recordingsResult.rows,
      appointmentId: appointmentId,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error fetching recordings:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch recordings' },
      { status: 500 }
    )
  }
}
