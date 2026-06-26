import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { auditLog } from '@/lib/audit/logger'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error('DATABASE_URL is not configured')
    pool = new Pool({ connectionString })
  }
  return pool
}

/**
 * GET /api/provider/patient-context/[patientId]
 *
 * Returns a pre-session patient context packet for the provider:
 *   - Patient profile (name, avatar, insurance)
 *   - Last 5 completed clinical session summaries (newest first)
 *   - Any unreviewed AI risk flags for this patient
 *
 * Fulfills PRD §4.4: "As a Provider, I want to review an AI-generated
 * summary of a patient's historical themes before a session begins."
 *
 * Auth: Firebase Bearer token (provider-only).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ patientId: string }> }
) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decoded = await auth.verifyIdToken(token)
    const providerId = decoded.uid

    const { patientId } = await params

    if (!patientId) {
      return NextResponse.json({ error: 'patientId is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({
        patient: null,
        sessionHistory: [],
        unreviewedRiskFlags: [],
      })
    }

    const db = getPool()

    // Verify provider has at least one appointment with this patient
    const accessCheck = await db.query(
      `SELECT 1 FROM appointments
       WHERE provider_id = $1 AND patient_id = $2
       LIMIT 1`,
      [providerId, patientId]
    )
    if (accessCheck.rows.length === 0) {
      return NextResponse.json(
        { error: 'No shared appointment history with this patient' },
        { status: 403 }
      )
    }

    // Fetch patient profile
    const patientResult = await db.query(
      `SELECT
         u.uid,
         u.display_name,
         u.first_name,
         u.last_name,
         u.avatar_url,
         pp.primary_insurance
       FROM users u
       LEFT JOIN patient_profiles pp ON pp.patient_id = u.uid
       WHERE u.uid = $1`,
      [patientId]
    )
    const patientRow = patientResult.rows[0]
    const patient = patientRow
      ? {
          uid: patientRow.uid,
          displayName:
            patientRow.display_name ||
            `${patientRow.first_name || ''} ${patientRow.last_name || ''}`.trim() ||
            'Patient',
          firstName: patientRow.first_name || null,
          lastName: patientRow.last_name || null,
          avatarUrl: patientRow.avatar_url || null,
          primaryInsurance: patientRow.primary_insurance || null,
        }
      : null

    // Fetch last 5 completed session summaries for this patient with this provider
    const summaryResult = await db.query(
      `SELECT
         a.appointment_id,
         a.scheduled_at,
         ss.clinical_summary,
         ss.patient_summary,
         ss.created_at
       FROM session_summaries ss
       JOIN appointments a ON ss.appointment_id = a.id
       WHERE ss.provider_id = $1
         AND ss.patient_id = $2
         AND ss.clinical_summary IS NOT NULL
       ORDER BY a.scheduled_at DESC
       LIMIT 5`,
      [providerId, patientId]
    )
    const sessionHistory = summaryResult.rows.map(row => ({
      appointmentId: row.appointment_id,
      scheduledAt: row.scheduled_at,
      clinicalSummary: row.clinical_summary,
      patientSummary: row.patient_summary,
      createdAt: row.created_at,
    }))

    // Fetch unreviewed risk flags for this patient (provider-scoped)
    const flagsResult = await db.query(
      `SELECT
         rf.id,
         a.appointment_id,
         rf.flags,
         rf.created_at
       FROM risk_flags rf
       JOIN appointments a ON rf.appointment_id = a.id
       WHERE rf.provider_id = $1
         AND rf.patient_id = $2
         AND rf.reviewed = false
       ORDER BY rf.created_at DESC`,
      [providerId, patientId]
    )
    const unreviewedRiskFlags = flagsResult.rows.map(row => ({
      id: row.id,
      appointmentId: row.appointment_id,
      flags: row.flags,
      createdAt: row.created_at,
    }))

    await auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'patient_context',
      resourceId: patientId,
      metadata: {
        sessionHistoryCount: sessionHistory.length,
        unreviewedFlagsCount: unreviewedRiskFlags.length,
      },
      req: request,
    })

    return NextResponse.json({
      patient,
      sessionHistory,
      unreviewedRiskFlags,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[PatientContext] Error:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to fetch patient context' },
      { status: 500 }
    )
  }
}
