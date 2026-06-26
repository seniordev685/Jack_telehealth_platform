/**
 * LiveKit Egress Webhook Handler
 * Handles recording completion events from LiveKit
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { WebhookReceiver } from 'livekit-server-sdk'
import { uploadRecording } from '@/lib/recording/storage'
import { generateSOAPNote, generateSessionSummary, assessRisk } from '@/lib/ai/gemini'
import * as fs from 'fs'
import * as path from 'path'
import * as https from 'https'
import * as http from 'http'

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

export const maxDuration = 60 // 60 seconds timeout for webhook processing

/**
 * Webhook endpoint for LiveKit egress events
 * POST /api/webhooks/livekit-egress
 */
export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET

    if (!apiKey || !apiSecret) {
      return NextResponse.json({ error: 'LiveKit credentials not configured' }, { status: 500 })
    }

    // Create webhook receiver
    const receiver = new WebhookReceiver(apiKey, apiSecret)

    // Get request body and auth header
    const body = await request.text()
    const authHeader = request.headers.get('Authorization')

    if (!authHeader) {
      return NextResponse.json({ error: 'Missing authorization header' }, { status: 401 })
    }

    // Verify webhook signature
    const event = await receiver.receive(body, authHeader)

    console.log('Received LiveKit webhook event:', event.event)

    // Handle different event types
    const egressEvent = event as unknown as EgressEvent & { egressInfo?: EgressEvent }
    if (event.event === 'egress_ended') {
      await handleEgressEnded(egressEvent)
    } else if (event.event === 'egress_started') {
      await handleEgressStarted(egressEvent)
    } else if (event.event === 'egress_updated') {
      await handleEgressUpdated(egressEvent)
    }

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error processing LiveKit webhook:', err)
    return NextResponse.json({ error: err.message || 'Failed to process webhook' }, { status: 500 })
  }
}

/**
 * Handle egress started event
 */
interface EgressEvent {
  egressId?: string
  roomId?: string
  roomName?: string
  status?: string
  startedAt?: number
  updatedAt?: number
  endedAt?: number
  error?: string
  streamId?: string
  file?: {
    filename?: string
    startedAt?: number
    endedAt?: number
    duration?: number
    size?: number
    location?: string
  }
  stream?: { url?: string; startedAt?: number; endedAt?: number; duration?: number }
  [key: string]: unknown
}
async function handleEgressStarted(event: EgressEvent) {
  try {
    const egressInfo = (event as { egressInfo?: EgressEvent }).egressInfo || event
    const egressId = egressInfo.egressId
    const roomName = egressInfo.roomName

    console.log(`Egress started: ${egressId} for room: ${roomName}`)

    const db = getPool()

    // Update recording timestamp (status stays 'processing' until egress ends)
    await db.query(
      `UPDATE session_recordings
       SET updated_at = NOW()
       WHERE livekit_recording_id = $1`,
      [egressId]
    )
  } catch (error) {
    console.error('Error handling egress started:', error)
    throw error
  }
}

/**
 * Handle egress updated event
 */
async function handleEgressUpdated(event: EgressEvent) {
  try {
    const egressInfo = (event as { egressInfo?: EgressEvent }).egressInfo || event
    const egressId = egressInfo.egressId

    console.log(`Egress updated: ${egressId}`)

    // Could add progress tracking here if needed
  } catch (error) {
    console.error('Error handling egress updated:', error)
    throw error
  }
}

/**
 * Handle egress ended event
 */
async function handleEgressEnded(event: EgressEvent) {
  try {
    const egressInfo = (event as { egressInfo?: EgressEvent }).egressInfo || event
    const egressId = egressInfo.egressId
    const fileInfo = egressInfo.file || egressInfo.stream || {}
    const duration = (fileInfo as { duration?: number }).duration || 0
    const size = (fileInfo as { size?: number }).size || 0
    const location = (fileInfo as { location?: string }).location || ''

    console.log(`Egress ended: ${egressId}`)
    console.log(`File location: ${location}`)
    console.log(`Duration: ${duration}s, Size: ${size} bytes`)

    const db = getPool()

    // Get recording info from database
    const recordingQuery = `
      SELECT r.*, a.provider_id, a.patient_id, a.appointment_id as appointment_uuid
      FROM session_recordings r
      JOIN appointments a ON r.appointment_id = a.id
      WHERE r.livekit_recording_id = $1
      LIMIT 1
    `
    const recordingResult = await db.query(recordingQuery, [egressId])

    if (recordingResult.rows.length === 0) {
      console.error(`Recording not found for egress ID: ${egressId}`)
      return
    }

    const recording = recordingResult.rows[0]
    // Use the UUID appointment_id from appointments table
    const appointmentId = recording.appointment_uuid || recording.appointment_id

    console.log(`Processing recording for appointment: ${appointmentId}`)
    console.log(`File location from LiveKit: ${location}`)

    let downloadUrl = location
    let uploadedToStorage = false

    // Determine if we need to download and re-upload
    // LiveKit now uploads directly to GCS (Firebase Storage), so location should be a GCS URL
    const isS3Url = location.includes('s3.amazonaws.com') || location.includes('s3://')
    const isGcsUrl =
      location.includes('storage.googleapis.com') ||
      location.includes('gs://') ||
      location.includes('firebasestorage.googleapis.com')
    const isLocalPath =
      !location.startsWith('http') && !location.startsWith('gs://') && !location.startsWith('s3://')

    console.log(`Location type - S3: ${isS3Url}, GCS: ${isGcsUrl}, Local: ${isLocalPath}`)

    // Create temp directory if it doesn't exist
    const recordingsPath = process.env.RECORDINGS_PATH || '/tmp/recordings'
    if (!fs.existsSync(recordingsPath)) {
      fs.mkdirSync(recordingsPath, { recursive: true })
    }

    const fileExt = recording.recording_type === 'audio' ? 'mp3' : 'mp4'
    const localFilePath = path.join(recordingsPath, `${appointmentId}-${Date.now()}.${fileExt}`)

    try {
      // Download file if it's a remote URL (S3 or other)
      if (isS3Url || (location.startsWith('http') && !isGcsUrl)) {
        console.log(`Downloading recording from remote location: ${location}`)
        await downloadFile(location, localFilePath)
        console.log(`Recording downloaded to: ${localFilePath}`)
      } else if (isLocalPath) {
        // Check if file exists locally
        const existingPath = path.join(recordingsPath, path.basename(location))
        if (fs.existsSync(existingPath)) {
          fs.copyFileSync(existingPath, localFilePath)
          console.log(`Using local recording file: ${existingPath}`)
        } else {
          console.warn(`Local recording file not found: ${existingPath}`)
          // If it's already a GCS URL, use it directly
          if (isGcsUrl) {
            downloadUrl = location
            uploadedToStorage = true
            console.log(`Using existing GCS URL: ${location}`)
          } else {
            throw new Error(`Recording file not found at: ${location}`)
          }
        }
      } else if (isGcsUrl) {
        // Already in GCS (Firebase Storage), use it directly
        // LiveKit uploads directly to GCS, so we can use the URL as-is
        // However, we need to ensure we're using the MP4 file, not any JSON metadata files
        if (location.endsWith('.json')) {
          // If LiveKit provided a JSON file URL, try to find the corresponding media file
          const mediaExt = recording.recording_type === 'audio' ? 'mp3' : 'mp4'
          console.log(
            `Received JSON file URL, looking for corresponding ${mediaExt} file: ${location}`
          )
          const mediaLocation = location.replace(/\.json$/, `.${mediaExt}`)
          downloadUrl = mediaLocation
          console.log(`Using media file URL: ${mediaLocation}`)
        } else {
          downloadUrl = location
        }
        uploadedToStorage = true
        console.log(`Recording already in GCS (Firebase Storage): ${downloadUrl}`)

        // If it's a gs:// URL, we might want to generate a signed URL for better access control
        // But for now, LiveKit should provide a proper URL
        if (downloadUrl.startsWith('gs://')) {
          console.log(
            `Note: Received gs:// URL, LiveKit should provide HTTP URL. Using as-is: ${downloadUrl}`
          )
        }
      }

      // Upload to Firebase Storage if we have a local file
      if (fs.existsSync(localFilePath)) {
        try {
          console.log(`Uploading recording to Firebase Storage: ${localFilePath}`)

          downloadUrl = await uploadRecording({
            appointmentId,
            filePath: localFilePath,
            metadata: {
              providerId: recording.provider_id,
              patientId: recording.patient_id,
              duration,
              startedAt: recording.started_at,
              endedAt: new Date().toISOString(),
            },
          })

          uploadedToStorage = true
          console.log(`Recording uploaded successfully to Firebase Storage: ${downloadUrl}`)

          // Delete local file after successful upload
          const deleteLocal = process.env.DELETE_LOCAL_RECORDINGS !== 'false'
          if (deleteLocal) {
            fs.unlinkSync(localFilePath)
            console.log(`Local recording deleted: ${localFilePath}`)
          }
        } catch (uploadError) {
          console.error('Error uploading recording to Firebase Storage:', uploadError)
          // If upload fails but we have the original location, use that
          if (!downloadUrl || downloadUrl === location) {
            throw uploadError
          }
        }
      }
    } catch (error) {
      console.error('Error processing recording:', error)
      // If we have the original location, use it as fallback
      if (location && !uploadedToStorage) {
        downloadUrl = location
        console.log(`Using original location as fallback: ${location}`)
      } else {
        throw error
      }
    }

    // Update recording in database
    await db.query(
      `UPDATE session_recordings
       SET
         recording_status = 'completed',
         completed_at = NOW(),
         recording_url = $2,
         file_size_bytes = $3,
         duration_seconds = $4,
         updated_at = NOW()
       WHERE livekit_recording_id = $1`,
      [egressId, downloadUrl, size, Math.round(duration)]
    )

    console.log(`Recording completed and saved: ${appointmentId}`)

    // Trigger transcription → AI note generation pipeline (non-blocking fire-and-forget)
    try {
      await triggerTranscription(
        appointmentId,
        recording.provider_id,
        recording.patient_id,
        downloadUrl
      )
    } catch (transcriptionError) {
      console.error('Error triggering transcription:', transcriptionError)
      // Non-blocking — never fail the webhook for transcription errors
      // Fall back to direct AI generation if transcript already exists
      try {
        await triggerAINoteGeneration(
          db,
          recording.provider_id,
          recording.patient_id,
          appointmentId
        )
      } catch (aiError) {
        console.error('Error triggering AI note generation fallback:', aiError)
      }
    }

    // Send notification to provider (optional)
    try {
      await sendRecordingCompletedNotification(recording.provider_id, appointmentId, downloadUrl)
    } catch (notifError) {
      console.error('Error sending notification:', notifError)
      // Don't fail the webhook if notification fails
    }
  } catch (error) {
    console.error('Error handling egress ended:', error)
    throw error
  }
}

/**
 * Download a file from a URL to a local path
 */
function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest)
    const protocol = url.startsWith('https') ? https : http

    const request = protocol.get(url, response => {
      // Handle redirects
      if (
        response.statusCode === 301 ||
        response.statusCode === 302 ||
        response.statusCode === 307 ||
        response.statusCode === 308
      ) {
        const redirectUrl = response.headers.location
        if (redirectUrl) {
          file.close()
          fs.unlinkSync(dest) // Delete the file before retrying
          return downloadFile(redirectUrl, dest).then(resolve).catch(reject)
        }
      }

      if (response.statusCode && response.statusCode !== 200) {
        file.close()
        if (fs.existsSync(dest)) {
          fs.unlinkSync(dest) // Delete the file on error
        }
        reject(
          new Error(
            `Failed to download file: ${response.statusCode} ${response.statusMessage || ''}`
          )
        )
        return
      }

      response.pipe(file)
      file.on('finish', () => {
        file.close()
        resolve()
      })
    })

    request.on('error', err => {
      file.close()
      if (fs.existsSync(dest)) {
        fs.unlinkSync(dest) // Delete the file on error
      }
      reject(err)
    })

    file.on('error', err => {
      request.destroy()
      if (fs.existsSync(dest)) {
        fs.unlinkSync(dest) // Delete the file on error
      }
      reject(err)
    })
  })
}

/**
 * Fire-and-forget call to the internal transcription processing route.
 * The transcription route handles: STT → save transcript → trigger AI notes.
 */
async function triggerTranscription(
  appointmentId: string,
  providerId: string,
  patientId: string,
  recordingUrl: string
) {
  const secret = process.env.TRANSCRIPTION_INTERNAL_SECRET
  if (!secret) {
    console.log(
      '[Transcription] TRANSCRIPTION_INTERNAL_SECRET not configured — skipping transcription'
    )
    throw new Error('TRANSCRIPTION_INTERNAL_SECRET not configured')
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000'

  // Fire-and-forget: we don't await the full response, just confirm it was accepted
  const response = await fetch(`${baseUrl}/api/transcription/process`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-transcription-secret': secret,
    },
    body: JSON.stringify({ appointmentId, providerId, patientId, recordingUrl }),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error')
    throw new Error(`Transcription trigger failed (${response.status}): ${errorText}`)
  }

  console.log(`[Transcription] Triggered for appointment: ${appointmentId}`)
}

/**
 * Trigger AI SOAP note generation after session recording completes.
 * Only runs if:
 *   - GEMINI_API_KEY is configured
 *   - Provider has ai_consent = true
 *   - Patient has not explicitly opted out (ai_consent != false)
 *   - A transcript exists for the appointment
 */
async function triggerAINoteGeneration(
  db: Pool,
  providerId: string,
  patientId: string,
  appointmentId: string
) {
  if (!process.env.GEMINI_API_KEY) {
    console.log('[AI] GEMINI_API_KEY not configured — skipping AI note generation')
    return
  }

  // Check provider consent
  const providerResult = await db.query(
    `SELECT ai_consent FROM provider_profiles WHERE provider_id = $1`,
    [providerId]
  )
  if (!providerResult.rows[0]?.ai_consent) {
    console.log(`[AI] Provider ${providerId} has not consented to AI — skipping`)
    return
  }

  // Check patient has not opted out
  const patientResult = await db.query(
    `SELECT ai_consent FROM patient_profiles WHERE patient_id = $1`,
    [patientId]
  )
  if (patientResult.rows[0]?.ai_consent === false) {
    console.log(`[AI] Patient ${patientId} has opted out of AI — skipping`)
    return
  }

  // Fetch transcript for this appointment
  const transcriptResult = await db.query(
    `SELECT transcript FROM session_transcripts WHERE appointment_id = (
       SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1
     ) ORDER BY created_at DESC LIMIT 1`,
    [appointmentId]
  )

  if (transcriptResult.rows.length === 0 || !transcriptResult.rows[0].transcript) {
    console.log(`[AI] No transcript found for appointment ${appointmentId} — skipping`)
    return
  }

  const transcript = transcriptResult.rows[0].transcript
  console.log(`[AI] Generating SOAP note for appointment ${appointmentId}`)

  // Get appointment DB id and patient id
  const aptResult = await db.query(
    `SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1`,
    [appointmentId]
  )
  if (aptResult.rows.length === 0) return
  const appointmentDbId = aptResult.rows[0].id

  // Generate all three in parallel
  const [soapNote, summary, riskFlags] = await Promise.all([
    generateSOAPNote(transcript),
    generateSessionSummary(transcript),
    assessRisk(transcript),
  ])

  // Upsert AI draft note
  const existingNote = await db.query(`SELECT id FROM clinical_notes WHERE appointment_id = $1`, [
    appointmentDbId,
  ])

  if (existingNote.rows.length > 0) {
    await db.query(
      `UPDATE clinical_notes
       SET subjective = $1, objective = $2, assessment = $3, plan = $4,
           ai_generated = true, ai_draft = true, updated_at = NOW()
       WHERE appointment_id = $5 AND is_signed = false`,
      [soapNote.subjective, soapNote.objective, soapNote.assessment, soapNote.plan, appointmentDbId]
    )
  } else {
    await db.query(
      `INSERT INTO clinical_notes (
        note_id, appointment_id, provider_id, patient_id,
        subjective, objective, assessment, plan,
        is_signed, ai_generated, ai_draft, created_at, updated_at
      ) VALUES (
        'note_' || gen_random_uuid()::text,
        $1, $2, $3, $4, $5, $6, $7,
        false, true, true, NOW(), NOW()
      )`,
      [
        appointmentDbId,
        providerId,
        patientId,
        soapNote.subjective,
        soapNote.objective,
        soapNote.assessment,
        soapNote.plan,
      ]
    )
  }

  // Save summary for both provider and patient
  if (summary) {
    await db
      .query(
        `INSERT INTO session_summaries (
        appointment_id, provider_id, patient_id,
        clinical_summary, patient_summary, created_at
      ) VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (appointment_id) DO UPDATE
        SET clinical_summary = EXCLUDED.clinical_summary,
            patient_summary = EXCLUDED.patient_summary,
            created_at = NOW()`,
        [appointmentDbId, providerId, patientId, summary.clinical, summary.patient]
      )
      .catch(() => {
        // session_summaries table may not exist yet (Package 5) — ignore
      })
  }

  // Save risk flags if any
  if (riskFlags.length > 0) {
    console.log(`[AI] Risk flags detected for appointment ${appointmentId}:`, riskFlags)
    await db
      .query(
        `INSERT INTO risk_flags (
        appointment_id, provider_id, patient_id, flags, created_at
      ) VALUES ($1, $2, $3, $4, NOW())
      ON CONFLICT DO NOTHING`,
        [appointmentDbId, providerId, patientId, JSON.stringify(riskFlags)]
      )
      .catch(() => {
        // risk_flags table may not exist yet (Package 6) — ignore
      })

    // Notify provider of risk flags
    await db
      .query(
        `INSERT INTO notifications (
        notification_id, user_id, notification_type, title, message, action_url, created_at
      ) VALUES (
        gen_random_uuid()::text, $1, 'risk_flag',
        'Risk Flag Detected',
        'AI detected potential risk indicators in your recent session. Please review.',
        $2, NOW()
      )`,
        [providerId, `/dashboard/provider/appointments/${appointmentId}/notes`]
      )
      .catch(() => {})
  }

  // Notify provider that AI draft is ready
  await db
    .query(
      `INSERT INTO notifications (
      notification_id, user_id, notification_type, title, message, action_url, created_at
    ) VALUES (
      gen_random_uuid()::text, $1, 'ai_note_ready',
      'AI Note Draft Ready',
      'An AI-drafted SOAP note is ready for your review.',
      $2, NOW()
    )`,
      [providerId, `/dashboard/provider/appointments/${appointmentId}/notes`]
    )
    .catch(() => {})

  console.log(`[AI] Note generation complete for appointment ${appointmentId}`)
}

/**
 * Send notification when recording is completed
 */
async function sendRecordingCompletedNotification(
  providerId: string,
  appointmentId: string,
  _recordingUrl: string
) {
  try {
    const db = getPool()

    await db.query(
      `INSERT INTO notifications (
        notification_id,
        user_id,
        notification_type,
        title,
        message,
        action_url,
        created_at
      ) VALUES (
        gen_random_uuid()::text,
        $1,
        'recording_ready',
        'Recording Ready',
        'Your session recording is ready to view',
        $2,
        NOW()
      )`,
      [providerId, `/dashboard/provider/appointments/${appointmentId}/recording`]
    )

    console.log(`Notification sent to provider: ${providerId}`)
  } catch (error) {
    console.error('Error sending notification:', error)
    throw error
  }
}
