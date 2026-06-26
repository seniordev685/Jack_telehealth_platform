/**
 * Transcription Context
 * Fetches participant names, roles, and specialties from DB
 * for use as STT phrase hints and Gemini prompt context.
 */

import { Pool } from 'pg'

export interface TranscriptionContext {
  therapist: {
    firstName: string
    lastName: string
    credentials: string | null
    specialties: string[]
    bio: string | null
  }
  client: {
    firstName: string
    lastName: string
  }
  appointment: {
    scheduledAt: string
    durationMinutes: number
  }
}

/**
 * Fetches therapist profile, patient name, and appointment info
 * from the database for use in STT phrase hints and Gemini prompts.
 */
export async function getTranscriptionContext(
  db: Pool,
  providerId: string,
  patientId: string,
  appointmentId: string
): Promise<TranscriptionContext | null> {
  try {
    // Fetch therapist profile
    const providerResult = await db.query(
      `SELECT u.first_name, u.last_name, pp.credentials, pp.bio
       FROM users u
       LEFT JOIN provider_profiles pp ON pp.provider_id = u.uid
       WHERE u.uid = $1`,
      [providerId]
    )

    // Fetch patient name
    const patientResult = await db.query(`SELECT first_name, last_name FROM users WHERE uid = $1`, [
      patientId,
    ])

    // Fetch appointment details
    const appointmentResult = await db.query(
      `SELECT scheduled_at, duration_minutes
       FROM appointments
       WHERE appointment_id = $1`,
      [appointmentId]
    )

    // Fetch provider specialties
    const specialtiesResult = await db.query(
      `SELECT specialty FROM provider_specialties WHERE provider_id = $1`,
      [providerId]
    )

    const provider = providerResult.rows[0]
    const patient = patientResult.rows[0]
    const appointment = appointmentResult.rows[0]

    if (!provider || !patient) {
      console.warn('[Transcription] Could not find provider or patient profile for context')
      return null
    }

    return {
      therapist: {
        firstName: provider.first_name || '',
        lastName: provider.last_name || '',
        credentials: provider.credentials || null,
        specialties: specialtiesResult.rows.map((r: { specialty: string }) => r.specialty),
        bio: provider.bio || null,
      },
      client: {
        firstName: patient.first_name || '',
        lastName: patient.last_name || '',
      },
      appointment: {
        scheduledAt: appointment?.scheduled_at?.toISOString() || new Date().toISOString(),
        durationMinutes: appointment?.duration_minutes || 50,
      },
    }
  } catch (error) {
    console.error('[Transcription] Error fetching context:', error)
    return null
  }
}

/**
 * Build phrase hints for Google Cloud STT from participant context.
 * These boost recognition accuracy for names, credentials, and clinical terms.
 */
export function buildPhraseHints(context: TranscriptionContext | null): string[] {
  if (!context) return []

  const phrases: string[] = []

  // Participant names
  if (context.therapist.firstName) phrases.push(context.therapist.firstName)
  if (context.therapist.lastName) phrases.push(context.therapist.lastName)
  if (context.client.firstName) phrases.push(context.client.firstName)
  if (context.client.lastName) phrases.push(context.client.lastName)

  // Credentials (e.g., LCSW, PsyD, PhD, LPC, LMFT)
  if (context.therapist.credentials) {
    phrases.push(context.therapist.credentials)
  }

  // Specialties (e.g., CBT, EMDR, DBT)
  for (const specialty of context.therapist.specialties) {
    phrases.push(specialty)
  }

  // Common therapy vocabulary
  phrases.push(
    'cognitive behavioral therapy',
    'CBT',
    'EMDR',
    'DBT',
    'mindfulness',
    'coping strategies',
    'treatment plan',
    'therapeutic goals',
    'presenting concern',
    'psychoeducation',
    'grounding techniques',
    'exposure therapy',
    'trauma',
    'anxiety',
    'depression',
    'PTSD',
    'suicidal ideation',
    'self-harm',
    'substance use',
    'relapse prevention'
  )

  return phrases
}
