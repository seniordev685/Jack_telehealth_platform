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
 * Search for existing patients by name or email
 * Only returns patients who have already signed up (user_type = 'patient')
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const query = searchParams.get('q') || ''
    const limit = parseInt(searchParams.get('limit') || '20', 10)

    if (!query || query.trim().length < 2) {
      return NextResponse.json({ patients: [] }, { status: 200 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Search for patients by name or email
    // Only return users who are patients (user_type = 'patient')
    const searchQuery = `
      SELECT 
        u.uid,
        u.email,
        u.first_name,
        u.last_name,
        u.display_name,
        u.phone,
        u.avatar_url,
        pp.date_of_birth,
        pp.primary_insurance
      FROM users u
      LEFT JOIN patient_profiles pp ON u.uid = pp.patient_id
      WHERE u.user_type = 'patient'
        AND (
          LOWER(u.email) LIKE LOWER($1)
          OR LOWER(u.first_name) LIKE LOWER($1)
          OR LOWER(u.last_name) LIKE LOWER($1)
          OR LOWER(u.display_name) LIKE LOWER($1)
          OR LOWER(CONCAT(u.first_name, ' ', u.last_name)) LIKE LOWER($1)
        )
      ORDER BY 
        CASE 
          WHEN LOWER(u.email) = LOWER($2) THEN 1
          WHEN LOWER(u.email) LIKE LOWER($2 || '%') THEN 2
          WHEN LOWER(u.display_name) LIKE LOWER($2 || '%') THEN 3
          ELSE 4
        END,
        u.display_name ASC
      LIMIT $3
    `

    const searchTerm = `%${query.trim()}%`
    const exactTerm = query.trim()

    const result = await db.query(searchQuery, [searchTerm, exactTerm, limit])

    interface PatientSearchRow {
      uid: string
      email: string
      display_name?: string
      first_name?: string
      last_name?: string
      phone?: string
      avatar_url?: string
      date_of_birth?: Date | string
      primary_insurance?: string
    }
    const patients = result.rows.map((row: PatientSearchRow) => ({
      id: row.uid,
      email: row.email,
      name:
        row.display_name || `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Patient',
      firstName: row.first_name || '',
      lastName: row.last_name || '',
      phone: row.phone || '',
      avatar: row.avatar_url || undefined,
      dateOfBirth: row.date_of_birth || undefined,
      insurance: row.primary_insurance || undefined,
    }))

    auditLog(db, {
      userId: 'system',
      action: 'READ',
      resourceType: 'patient_search',
      metadata: { query },
      req: request,
    })

    return NextResponse.json({ patients }, { status: 200 })
  } catch (error: unknown) {
    interface PostgreSQLError {
      message?: string
      code?: string
      detail?: string
    }
    const pgError = error as PostgreSQLError
    console.error('Error searching patients:', {
      message: pgError?.message || (error instanceof Error ? error.message : 'Unknown error'),
      code: pgError?.code,
      detail: pgError?.detail,
    })

    return NextResponse.json(
      {
        error:
          pgError?.message ||
          (error instanceof Error ? error.message : 'Failed to search patients'),
        patients: [],
      },
      { status: 500 }
    )
  }
}
