/**
 * Internal Transcription Processing Route
 * POST /api/transcription/process
 *
 * Called by the LiveKit egress webhook after a recording completes.
 * Downloads audio → Speech-to-Text → saves transcript → triggers AI note generation.
 *
 * This is a server-to-server endpoint, authenticated via TRANSCRIPTION_INTERNAL_SECRET.
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { transcribeAudio, toGcsUri } from '@/lib/transcription/transcribe'
import { extractAudioFromMp4 } from '@/lib/transcription/extract-audio'
import { getTranscriptionContext } from '@/lib/transcription/context'
import { generateSOAPNote, generateSessionSummary, assessRisk } from '@/lib/ai/gemini'
import { auditLog } from '@/lib/audit/logger'

export const maxDuration = 300 // 5 minutes for long transcriptions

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
  // Authenticate internal request
  const secret = request.headers.get('x-transcription-secret')
  if (!secret || secret !== process.env.TRANSCRIPTION_INTERNAL_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const { appointmentId, providerId, patientId, recordingUrl } = body

  if (!appointmentId || !providerId || !patientId || !recordingUrl) {
    return NextResponse.json(
      { error: 'appointmentId, providerId, patientId, and recordingUrl are required' },
      { status: 400 }
    )
  }

  const db = getPool()

  // Get appointment DB ID
  const aptResult = await db.query(
    `SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1`,
    [appointmentId]
  )
  if (aptResult.rows.length === 0) {
    return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
  }
  const appointmentDbId = aptResult.rows[0].id

  // Insert pending transcript row
  await db.query(
    `INSERT INTO session_transcripts (appointment_id, provider_id, patient_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, 'processing', NOW(), NOW())
     ON CONFLICT (appointment_id) DO UPDATE
       SET status = 'processing', error_message = NULL, updated_at = NOW()`,
    [appointmentDbId, providerId, patientId]
  )

  console.log(`[Transcription] Processing started for appointment: ${appointmentId}`)

  try {
    // Fetch participant context for phrase hints and AI prompts
    const context = await getTranscriptionContext(db, providerId, patientId, appointmentId)

    // Convert recording URL to GCS URI
    let gcsUri = toGcsUri(recordingUrl)
    console.log(`[Transcription] Recording URI: ${gcsUri}`)

    // For video recordings (MP4), extract audio before sending to Speech-to-Text.
    // Google Cloud STT V2 cannot reliably handle MP4 video containers —
    // it needs a pure audio file. Audio-only recordings are already MP3 from LiveKit.
    if (gcsUri.endsWith('.mp4')) {
      console.log(`[Transcription] Video MP4 detected — extracting audio before STT`)
      gcsUri = await extractAudioFromMp4(gcsUri, appointmentId)
      console.log(`[Transcription] Audio extracted. New URI: ${gcsUri}`)
    }

    // Run Speech-to-Text
    const result = await transcribeAudio(gcsUri, context)

    console.log(
      `[Transcription] Result: wordCount=${result.wordCount}, duration=${result.durationSeconds}s, confidence=${result.averageConfidence}, transcriptLength=${result.transcript.length}`
    )

    // Save completed transcript
    await db.query(
      `UPDATE session_transcripts
       SET transcript = $1,
           raw_results = $2,
           duration_seconds = $3,
           word_count = $4,
           confidence = $5,
           status = 'completed',
           completed_at = NOW(),
           updated_at = NOW()
       WHERE appointment_id = $6`,
      [
        result.transcript,
        JSON.stringify(result.rawResults),
        result.durationSeconds,
        result.wordCount,
        result.averageConfidence,
        appointmentDbId,
      ]
    )

    console.log(`[Transcription] Saved transcript for appointment: ${appointmentId}`)

    // Audit log
    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'transcript',
      resourceId: appointmentId,
      metadata: {
        wordCount: result.wordCount,
        durationSeconds: result.durationSeconds,
        confidence: result.averageConfidence,
      },
      req: request,
    })

    // Trigger AI note generation — transcript now exists in DB
    try {
      await triggerAINoteGeneration(db, providerId, patientId, appointmentId, context)
    } catch (aiError) {
      console.error('[Transcription] AI note generation failed:', aiError)
      // Non-blocking — transcript was saved successfully
    }

    return NextResponse.json({ success: true, wordCount: result.wordCount })
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown transcription error'
    console.error(`[Transcription] Failed for appointment ${appointmentId}:`, error)

    // Mark transcript as failed
    await db.query(
      `UPDATE session_transcripts
       SET status = 'failed', error_message = $1, updated_at = NOW()
       WHERE appointment_id = $2`,
      [errorMessage, appointmentDbId]
    )

    // Notify provider of failure
    await db
      .query(
        `INSERT INTO notifications (
          notification_id, user_id, notification_type, title, message, action_url, created_at
        ) VALUES (
          gen_random_uuid()::text, $1, 'transcription_failed',
          'Transcription Failed',
          'Automatic transcription could not be completed for your recent session. You can still write notes manually.',
          $2, NOW()
        )`,
        [providerId, `/dashboard/provider/appointments/${appointmentId}/notes`]
      )
      .catch(() => {})

    return NextResponse.json(
      { error: 'Transcription failed', details: errorMessage },
      { status: 500 }
    )
  }
}

/**
 * Trigger AI SOAP note generation after transcript is saved.
 * Adapted from the egress webhook's triggerAINoteGeneration — now with context enrichment.
 */
async function triggerAINoteGeneration(
  db: Pool,
  providerId: string,
  patientId: string,
  appointmentId: string,
  context: import('@/lib/transcription/context').TranscriptionContext | null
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

  // Fetch transcript (now guaranteed to exist)
  const transcriptResult = await db.query(
    `SELECT transcript FROM session_transcripts WHERE appointment_id = (
       SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1
     ) AND status = 'completed' ORDER BY created_at DESC LIMIT 1`,
    [appointmentId]
  )

  if (transcriptResult.rows.length === 0 || !transcriptResult.rows[0].transcript) {
    console.log(`[AI] No transcript found for appointment ${appointmentId} — skipping`)
    return
  }

  const transcript = transcriptResult.rows[0].transcript
  console.log(`[AI] Generating SOAP note for appointment ${appointmentId}`)

  // Get appointment DB id
  const aptResult = await db.query(
    `SELECT id FROM appointments WHERE appointment_id = $1 LIMIT 1`,
    [appointmentId]
  )
  if (aptResult.rows.length === 0) return
  const appointmentDbId = aptResult.rows[0].id

  // Build session context for Gemini
  const sessionContext = context
    ? {
        therapistName: `${context.therapist.firstName} ${context.therapist.lastName}`.trim(),
        therapistCredentials: context.therapist.credentials,
        therapistSpecialties: context.therapist.specialties,
        clientFirstName: context.client.firstName,
        sessionDate: context.appointment.scheduledAt,
        sessionDuration: context.appointment.durationMinutes,
      }
    : undefined

  // Generate all three in parallel — with context
  const [soapNote, summary, riskFlags] = await Promise.all([
    generateSOAPNote(transcript, sessionContext),
    generateSessionSummary(transcript, sessionContext),
    assessRisk(transcript, sessionContext),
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

  // Save summary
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
              updated_at = NOW()`,
        [appointmentDbId, providerId, patientId, summary.clinical, summary.patient]
      )
      .catch(() => {})
  }

  // Save risk flags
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
      .catch(() => {})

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
