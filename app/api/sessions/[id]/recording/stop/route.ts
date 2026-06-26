import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { auth } from '@/lib/firebase/admin'
import { EgressClient } from 'livekit-server-sdk'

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
 * Stop recording a session
 * POST /api/sessions/[id]/recording/stop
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
      SELECT a.id, a.appointment_id, a.provider_id
      FROM appointments a
      WHERE a.appointment_id = $1 AND a.provider_id = $2
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, providerId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]
    const appointmentDbId = appointment.id // Get the integer ID

    // Get recording info - use correct column names from schema
    const recordingQuery = `
      SELECT livekit_recording_id, recording_status
      FROM session_recordings
      WHERE appointment_id = $1 AND recording_status = 'processing'
      LIMIT 1
    `
    const recordingResult = await db.query(recordingQuery, [appointmentDbId])

    if (recordingResult.rows.length === 0) {
      return NextResponse.json({ error: 'No active recording found' }, { status: 404 })
    }

    const recording = recordingResult.rows[0]
    const egressId = recording.livekit_recording_id

    // Initialize LiveKit Egress Client
    const livekitHost =
      process.env.NEXT_PUBLIC_LIVEKIT_URL?.replace('wss://', 'https://').replace(
        'ws://',
        'http://'
      ) || ''
    const apiKey = process.env.LIVEKIT_API_KEY || ''
    const apiSecret = process.env.LIVEKIT_API_SECRET || ''

    if (!livekitHost || !apiKey || !apiSecret) {
      return NextResponse.json({ error: 'LiveKit configuration missing' }, { status: 500 })
    }

    const egressClient = new EgressClient(livekitHost, apiKey, apiSecret)

    // Stop recording
    await egressClient.stopEgress(egressId)

    // Update recording status - use correct column names from schema
    await db.query(
      `UPDATE session_recordings
       SET recording_status = 'completed', completed_at = NOW()
       WHERE appointment_id = $1 AND livekit_recording_id = $2`,
      [appointmentDbId, egressId]
    )

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'recording',
      metadata: { appointmentId, action: 'stop', egressId },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Recording stopped',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error stopping recording:', error)

    // Provide helpful error messages
    let errorMessage = err.message || 'Failed to stop recording'

    if (err.message?.includes('not found') || err.message?.includes('No recording')) {
      errorMessage = 'Recording not found. It may have already been stopped.'
    } else if (err.message?.includes('egress') || err.message?.includes('LiveKit')) {
      errorMessage =
        'Recording service temporarily unavailable. The recording may have already stopped.'
    }

    return NextResponse.json(
      {
        error: errorMessage,
        details: process.env.NODE_ENV === 'development' ? err.message : undefined,
      },
      { status: 500 }
    )
  }
}
