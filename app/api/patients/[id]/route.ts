import { NextResponse } from 'next/server'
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
 * Get patient profile details
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: patientId } = await params

    if (!patientId) {
      return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Get patient user info and profile
    const patientQuery = `
      SELECT 
        u.uid,
        u.email,
        u.first_name,
        u.last_name,
        u.display_name,
        u.phone,
        u.avatar_url,
        u.created_at,
        pp.date_of_birth,
        pp.primary_insurance,
        pp.insurance_member_id,
        pp.insurance_tier,
        pp.emergency_contact_name,
        pp.emergency_contact_phone
      FROM users u
      LEFT JOIN patient_profiles pp ON u.uid = pp.patient_id
      WHERE u.uid = $1 AND u.user_type = 'patient'
    `

    const result = await db.query(patientQuery, [patientId])

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Patient not found' }, { status: 404 })
    }

    const patient = result.rows[0]

    await auditLog(db, {
      userId: 'system',
      action: 'READ',
      resourceType: 'patient_profile',
      resourceId: patientId,
      req: request,
    })

    // Calculate age if date of birth is available
    let age: number | undefined
    if (patient.date_of_birth) {
      const dob = new Date(patient.date_of_birth)
      const today = new Date()
      age = today.getFullYear() - dob.getFullYear()
      const monthDiff = today.getMonth() - dob.getMonth()
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age--
      }
    }

    // Get appointment statistics
    const statsQuery = `
      SELECT 
        COUNT(*) as total_sessions,
        MAX(scheduled_at) as last_session_date,
        MIN(CASE WHEN scheduled_at > NOW() THEN scheduled_at END) as next_session_date
      FROM appointments
      WHERE patient_id = $1
    `

    const statsResult = await db.query(statsQuery, [patientId])
    const stats = statsResult.rows[0]

    return NextResponse.json({
      patient: {
        id: patient.uid,
        email: patient.email,
        firstName: patient.first_name,
        lastName: patient.last_name,
        displayName:
          patient.display_name || `${patient.first_name || ''} ${patient.last_name || ''}`.trim(),
        phone: patient.phone,
        avatar: patient.avatar_url,
        dateOfBirth: patient.date_of_birth,
        age,
        primaryInsurance: patient.primary_insurance,
        insuranceMemberId: patient.insurance_member_id,
        insuranceTier: patient.insurance_tier,
        emergencyContactName: patient.emergency_contact_name,
        emergencyContactPhone: patient.emergency_contact_phone,
        createdAt: patient.created_at,
        stats: {
          totalSessions: parseInt(stats.total_sessions || '0', 10),
          lastSession: stats.last_session_date,
          nextSession: stats.next_session_date,
        },
      },
    })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined, hint: undefined }
    const pgError = error as { code?: string; detail?: string; hint?: string }
    console.error('Error fetching patient profile:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })

    return NextResponse.json(
      {
        error: err.message || 'Failed to fetch patient profile',
      },
      { status: 500 }
    )
  }
}
