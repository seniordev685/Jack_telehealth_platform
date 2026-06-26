import { NextRequest, NextResponse } from 'next/server'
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
 * Remove a patient from provider's roster
 * This deletes all appointments between the provider and patient
 */
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const patientId = searchParams.get('patientId')
    const providerId = searchParams.get('providerId')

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

    // Verify patient exists
    const patientCheck = await db.query(`SELECT uid FROM users WHERE uid = $1`, [patientId])

    if (patientCheck.rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Patient not found',
        },
        { status: 404 }
      )
    }

    // Delete all appointments between this provider and patient
    // This effectively removes the patient from the provider's roster
    const deleteAppointmentsQuery = `
      DELETE FROM appointments
      WHERE provider_id = $1 AND patient_id = $2
      RETURNING id
    `

    const result = await db.query(deleteAppointmentsQuery, [providerId, patientId])

    auditLog(db, {
      userId: providerId,
      action: 'DELETE',
      resourceType: 'provider_roster',
      resourceId: patientId,
      metadata: { providerId, deletedAppointments: result.rows.length },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Patient removed from your roster successfully',
      deletedAppointments: result.rows.length,
    })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined }
    console.error('Error removing patient:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
    })

    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to remove patient',
      },
      { status: 500 }
    )
  }
}
