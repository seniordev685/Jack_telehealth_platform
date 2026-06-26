/**
 * Session Transcript API
 * GET  /api/sessions/[id]/transcript — Returns the transcript for a given appointment.
 * POST /api/sessions/[id]/transcript — Re-triggers transcription when a recording exists but no transcript does.
 *
 * Provider-only — authenticated via Firebase token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { auditLog } from '@/lib/audit/logger'
import { listRecordings } from '@/lib/recording/storage'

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

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: appointmentId } = await params

    // Authenticate
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Verify the user is the provider for this appointment
    const aptResult = await db.query(
      `SELECT id FROM appointments WHERE appointment_id = $1 AND provider_id = $2 LIMIT 1`,
      [appointmentId, userId]
    )

    if (aptResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointmentDbId = aptResult.rows[0].id

    // Fetch transcript
    const transcriptResult = await db.query(
      `SELECT transcript, status, word_count, duration_seconds, confidence, created_at, completed_at
       FROM session_transcripts
       WHERE appointment_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [appointmentDbId]
    )

    if (transcriptResult.rows.length === 0) {
      return NextResponse.json({ error: 'No transcript found' }, { status: 404 })
    }

    const row = transcriptResult.rows[0]

    if (row.status === 'processing') {
      return NextResponse.json(
        { error: 'Transcript is still being processed', status: 'processing' },
        { status: 202 }
      )
    }

    if (row.status === 'failed') {
      return NextResponse.json(
        { error: 'Transcription failed. Click "Generate AI Note" to retry.', status: 'failed' },
        { status: 422 }
      )
    }

    // Transcript completed but is empty — no speech was detected
    if (!row.transcript || row.transcript.trim() === '') {
      return NextResponse.json(
        {
          error:
            'No speech was detected in the recording. The session may not have had audible audio, or the recording format could not be processed.',
          status: 'empty',
          wordCount: 0,
        },
        { status: 422 }
      )
    }

    return NextResponse.json({
      transcript: row.transcript,
      wordCount: row.word_count,
      durationSeconds: row.duration_seconds,
      confidence: row.confidence,
      completedAt: row.completed_at,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Transcript API] Error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch transcript' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/sessions/[id]/transcript
 * Re-trigger transcription for a session that has a completed recording but no transcript.
 * This handles the case where the egress webhook failed to trigger transcription.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: appointmentId } = await params

    // Authenticate
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Verify the user is the provider for this appointment
    const aptResult = await db.query(
      `SELECT a.id, a.appointment_id, a.provider_id, a.patient_id
       FROM appointments a
       WHERE a.appointment_id = $1 AND a.provider_id = $2 LIMIT 1`,
      [appointmentId, userId]
    )

    if (aptResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = aptResult.rows[0]
    const appointmentDbId = appointment.id

    // Check if a completed transcript already exists
    const existingTranscript = await db.query(
      `SELECT status, updated_at FROM session_transcripts WHERE appointment_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [appointmentDbId]
    )

    if (existingTranscript.rows.length > 0) {
      const status = existingTranscript.rows[0].status
      if (status === 'completed') {
        return NextResponse.json({ error: 'Transcript already exists' }, { status: 409 })
      }
      if (status === 'processing') {
        // If stuck in processing for more than 10 minutes, allow retry
        const updatedAt = existingTranscript.rows[0].updated_at
        const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000)
        if (updatedAt && new Date(updatedAt) > tenMinutesAgo) {
          return NextResponse.json(
            { error: 'Transcript is already being processed', status: 'processing' },
            { status: 202 }
          )
        }
        console.log(`[Transcript] Processing stuck since ${updatedAt} — allowing retry`)
      }
      // If status is 'failed', 'pending', or stuck 'processing', allow retry
    }

    // Find a recording for this appointment (any status, as long as it has a URL)
    // The recording may still be 'processing' if the egress webhook failed to update it
    const recordingResult = await db.query(
      `SELECT recording_url, recording_status FROM session_recordings
       WHERE appointment_id = $1 AND recording_url IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      [appointmentDbId]
    )

    let recordingUrl: string | null = null

    if (recordingResult.rows.length > 0) {
      recordingUrl = recordingResult.rows[0].recording_url
      console.log(`[Transcript] Found recording in DB: ${recordingUrl}`)
    } else {
      // Fallback: check Firebase Storage directly.
      // LiveKit uploads recordings directly to GCS, but the egress webhook may have
      // failed to update the DB. The storage convention is recordings/{appointmentId}/.
      console.log(
        `[Transcript] No recording in DB for appointment ${appointmentId} — checking Firebase Storage`
      )
      try {
        const storageFiles = await listRecordings(appointmentId)
        // Filter to media files (MP4, M4A), skip JSON metadata
        const mediaFiles = storageFiles
          .filter(f => f.name.endsWith('.mp4') || f.name.endsWith('.m4a'))
          .sort((a, b) => b.size - a.size)

        if (mediaFiles.length > 0) {
          // Prefer the largest file (most likely the full-length recording)
          recordingUrl = mediaFiles[0].fullPath
          console.log(
            `[Transcript] Found recording in Firebase Storage: ${recordingUrl} (${mediaFiles[0].size} bytes, ${mediaFiles.length} total media files)`
          )
        }
      } catch (storageError) {
        console.error('[Transcript] Firebase Storage fallback failed:', storageError)
      }
    }

    if (!recordingUrl) {
      return NextResponse.json({ error: 'No recording found' }, { status: 404 })
    }

    // Trigger transcription via the internal processing route
    const secret = process.env.TRANSCRIPTION_INTERNAL_SECRET
    if (!secret) {
      return NextResponse.json({ error: 'Transcription service not configured' }, { status: 500 })
    }

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000'

    const transcriptionRes = await fetch(`${baseUrl}/api/transcription/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-transcription-secret': secret,
      },
      body: JSON.stringify({
        appointmentId: appointment.appointment_id,
        providerId: appointment.provider_id,
        patientId: appointment.patient_id,
        recordingUrl,
      }),
    })

    if (!transcriptionRes.ok) {
      const errorText = await transcriptionRes.text().catch(() => 'Unknown error')
      console.error('[Transcript API] Transcription trigger failed:', errorText)
      return NextResponse.json({ error: 'Failed to start transcription' }, { status: 500 })
    }

    auditLog(db, {
      userId,
      action: 'WRITE',
      resourceType: 'transcript',
      resourceId: appointmentId,
      metadata: { action: 'retrigger' },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Transcription started. This may take a few minutes.',
      status: 'processing',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Transcript API] Retrigger error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to trigger transcription' },
      { status: 500 }
    )
  }
}
