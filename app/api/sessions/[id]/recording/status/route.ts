/**
 * Get recording status for a session
 * GET /api/sessions/[id]/recording/status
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

    // Verify user has access to this appointment
    const accessQuery = `
      SELECT 1
      FROM appointments
      WHERE appointment_id = $1 AND (patient_id = $2 OR provider_id = $2)
      LIMIT 1
    `
    const accessResult = await db.query(accessQuery, [appointmentId, userId])

    if (accessResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    // Look up the integer DB id for this appointment
    const aptResult = await db.query(
      `SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1`,
      [appointmentId]
    )
    if (aptResult.rows.length === 0) {
      return NextResponse.json({ recording: null, message: 'Appointment not found' })
    }
    const appointmentDbId = aptResult.rows[0].id

    // Get recording status
    const recordingQuery = `
      SELECT
        r.id,
        r.recording_id,
        r.appointment_id,
        r.livekit_recording_id,
        r.recording_status,
        r.recording_url,
        r.file_size_bytes,
        r.duration_seconds,
        r.created_at,
        r.completed_at,
        r.updated_at
      FROM session_recordings r
      WHERE r.appointment_id = $1
      ORDER BY r.created_at DESC
      LIMIT 1
    `
    const recordingResult = await db.query(recordingQuery, [appointmentDbId])

    if (recordingResult.rows.length === 0) {
      return NextResponse.json({
        recording: null,
        message: 'No recording found for this session',
      })
    }

    const recording = recordingResult.rows[0]

    return NextResponse.json({
      recording: {
        id: recording.id,
        recordingId: recording.recording_id,
        appointmentId: recording.appointment_id,
        egressId: recording.livekit_recording_id,
        status: recording.recording_status,
        endedAt: recording.completed_at,
        recordingUrl: recording.recording_url,
        fileSizeBytes: recording.file_size_bytes,
        durationSeconds: recording.duration_seconds,
        createdAt: recording.created_at,
        updatedAt: recording.updated_at,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error getting recording status:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to get recording status' },
      { status: 500 }
    )
  }
}
