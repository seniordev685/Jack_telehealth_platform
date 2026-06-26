import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import {
  generateSOAPNote,
  generateSessionSummary,
  assessRisk,
  SessionContext,
} from '@/lib/ai/gemini'
import { auditLog } from '@/lib/audit/logger'
import { randomUUID } from 'crypto'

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
 * Generate AI-drafted SOAP note from a session transcript.
 * Provider-only. Checks provider.ai_consent before running.
 * POST /api/ai/generate-notes
 * Body: { appointmentId, transcript }
 */
export async function POST(request: NextRequest) {
  try {
    // Authenticate — provider only
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    const body = await request.json()
    const { appointmentId, transcript } = body

    if (!appointmentId || !transcript) {
      return NextResponse.json(
        { error: 'appointmentId and transcript are required' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({ error: 'GEMINI_API_KEY not configured' }, { status: 500 })
    }

    const db = getPool()

    // Check provider ai_consent
    const providerResult = await db.query(
      `SELECT ai_consent FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ error: 'Provider not found' }, { status: 404 })
    }

    if (!providerResult.rows[0].ai_consent) {
      return NextResponse.json(
        { error: 'Provider has not consented to AI-assisted features' },
        { status: 403 }
      )
    }

    // Check patient ai_consent — skip if patient opted out
    const appointmentResult = await db.query(
      `SELECT a.id, a.patient_id, pp.ai_consent as patient_ai_consent
       FROM appointments a
       LEFT JOIN patient_profiles pp ON pp.patient_id = a.patient_id
       WHERE a.appointment_id = $1 AND a.provider_id = $2`,
      [appointmentId, providerId]
    )

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const {
      id: appointmentDbId,
      patient_id: patientId,
      patient_ai_consent,
    } = appointmentResult.rows[0]

    // patient_ai_consent NULL means not yet set (default allow); false means explicit opt-out
    if (patient_ai_consent === false) {
      return NextResponse.json(
        { error: 'Patient has opted out of AI-assisted features' },
        { status: 403 }
      )
    }

    // Fetch session context for better Gemini prompts
    let sessionContext: SessionContext | undefined
    try {
      const contextResult = await db.query(
        `SELECT u.first_name as provider_first, u.last_name as provider_last,
                pp.credentials, a.scheduled_at, a.duration_minutes,
                pu.first_name as patient_first
         FROM appointments a
         JOIN users u ON u.uid = a.provider_id
         LEFT JOIN provider_profiles pp ON pp.provider_id = a.provider_id
         JOIN users pu ON pu.uid = a.patient_id
         WHERE a.appointment_id = $1`,
        [appointmentId]
      )
      if (contextResult.rows.length > 0) {
        const row = contextResult.rows[0]
        const specialtiesResult = await db.query(
          `SELECT specialty FROM provider_specialties WHERE provider_id = $1`,
          [providerId]
        )
        sessionContext = {
          therapistName: `${row.provider_first || ''} ${row.provider_last || ''}`.trim(),
          therapistCredentials: row.credentials || null,
          therapistSpecialties: specialtiesResult.rows.map(
            (r: { specialty: string }) => r.specialty
          ),
          clientFirstName: row.patient_first || '',
          sessionDate: row.scheduled_at?.toISOString() || new Date().toISOString(),
          sessionDuration: row.duration_minutes || 50,
        }
      }
    } catch (contextError) {
      console.warn('[AI Generate Notes] Could not fetch session context:', contextError)
      // Non-fatal — generate without context
    }

    // Generate SOAP note, summary, and risk assessment in parallel
    const [soapNote, summary, riskFlags] = await Promise.all([
      generateSOAPNote(transcript, sessionContext),
      generateSessionSummary(transcript, sessionContext),
      assessRisk(transcript, sessionContext),
    ])

    // Save AI draft to clinical_notes (upsert)
    const noteId = `note_${randomUUID()}`

    const existingNote = await db.query(
      `SELECT id, note_id FROM clinical_notes WHERE appointment_id = $1`,
      [appointmentDbId]
    )

    if (existingNote.rows.length > 0) {
      // Update existing draft — only if not already signed
      await db.query(
        `UPDATE clinical_notes
         SET subjective = $1, objective = $2, assessment = $3, plan = $4,
             ai_generated = true, ai_draft = true, updated_at = NOW()
         WHERE appointment_id = $5 AND is_signed = false`,
        [
          soapNote.subjective,
          soapNote.objective,
          soapNote.assessment,
          soapNote.plan,
          appointmentDbId,
        ]
      )
    } else {
      // Insert new AI draft
      await db.query(
        `INSERT INTO clinical_notes (
          note_id, appointment_id, provider_id, patient_id,
          subjective, objective, assessment, plan,
          is_signed, ai_generated, ai_draft, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, true, true, NOW(), NOW())`,
        [
          noteId,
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

    // Save session summary so patients can see it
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
        .catch((err: unknown) => {
          console.warn('[AI Generate Notes] Failed to save session summary:', err)
        })
    }

    // Save risk flags if any detected
    if (riskFlags.length > 0) {
      await db
        .query(
          `INSERT INTO risk_flags (
            appointment_id, provider_id, patient_id, flags, created_at
          ) VALUES ($1, $2, $3, $4, NOW())
          ON CONFLICT DO NOTHING`,
          [appointmentDbId, providerId, patientId, JSON.stringify(riskFlags)]
        )
        .catch((err: unknown) => {
          console.warn('[AI Generate Notes] Failed to save risk flags:', err)
        })
    }

    await auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'clinical_note',
      resourceId: appointmentId,
      metadata: { aiGenerated: true, riskFlagsCount: riskFlags.length },
      req: request,
    })

    return NextResponse.json({
      success: true,
      soapNote,
      summary,
      riskFlags,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[AI Generate Notes] Error:', error)
    return NextResponse.json({ error: err.message || 'Failed to generate notes' }, { status: 500 })
  }
}
