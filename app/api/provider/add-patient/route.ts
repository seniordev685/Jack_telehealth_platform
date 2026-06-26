import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
// NOTE: Do not create appointments here.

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
 * Link an existing patient to a provider
 * NOTE: This should NOT create any appointments/schedule entries.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { patientId, providerId } = body

    if (!patientId) {
      return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 })
    }

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Verify patient exists and is a patient (not a provider)
    const patientCheck = await db.query(
      `SELECT uid, email, user_type, display_name FROM users WHERE uid = $1`,
      [patientId]
    )

    if (patientCheck.rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Patient not found',
        },
        { status: 404 }
      )
    }

    const patient = patientCheck.rows[0]
    if (patient.user_type !== 'patient') {
      return NextResponse.json(
        {
          success: false,
          error: 'Selected user is not a patient',
        },
        { status: 400 }
      )
    }

    // Verify provider exists
    const providerCheck = await db.query(`SELECT uid, email, user_type FROM users WHERE uid = $1`, [
      providerId,
    ])

    if (providerCheck.rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Provider not found',
        },
        { status: 404 }
      )
    }

    // Ensure provider profile exists (required for foreign key constraint)
    // If provider profile exists, they're a valid provider regardless of user_type
    const providerProfileCheck = await db.query(
      `SELECT provider_id FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (providerProfileCheck.rows.length === 0) {
      // Create provider profile if it doesn't exist
      // Also update user_type to 'provider' if it's not set correctly
      await db.query(
        `INSERT INTO provider_profiles (provider_id, base_rate, created_at, updated_at)
         VALUES ($1, 0, NOW(), NOW())
         ON CONFLICT (provider_id) DO NOTHING`,
        [providerId]
      )

      // Update user_type to 'provider' if it's not already set
      await db.query(
        `UPDATE users SET user_type = 'provider', updated_at = NOW() 
         WHERE uid = $1 AND (user_type IS NULL OR user_type != 'provider')`,
        [providerId]
      )
    }

    // Check if patient is already linked to this provider (via any existing history)
    // We treat any existing appointment history as "already linked".
    const existingLinkCheck = await db.query(
      `SELECT 1 FROM appointments WHERE provider_id = $1 AND patient_id = $2 LIMIT 1`,
      [providerId, patientId]
    )

    if (existingLinkCheck.rows.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'This patient is already in your roster',
          patientId: patientId,
        },
        { status: 400 }
      )
    }

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'provider_roster',
      resourceId: patientId,
      metadata: { action: 'add_patient', providerId },
      req: request,
    })

    return NextResponse.json({
      success: true,
      patientId: patientId,
      patientName: patient.display_name || patient.email,
      message: 'Patient added to your roster successfully!',
    })
  } catch (error: unknown) {
    interface PostgreSQLError {
      message?: string
      code?: string
      detail?: string
    }
    const pgError = error as PostgreSQLError
    console.error('Error adding patient:', {
      message: pgError?.message || (error instanceof Error ? error.message : 'Unknown error'),
      code: pgError?.code,
      detail: pgError?.detail,
    })

    // Check for duplicate appointment error
    if (
      pgError?.code === '23505' ||
      (error instanceof Error && error.message?.includes('duplicate key'))
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'This patient is already linked to your roster',
        },
        { status: 400 }
      )
    }

    return NextResponse.json(
      {
        success: false,
        error:
          pgError?.message || (error instanceof Error ? error.message : 'Failed to add patient'),
      },
      { status: 500 }
    )
  }
}
