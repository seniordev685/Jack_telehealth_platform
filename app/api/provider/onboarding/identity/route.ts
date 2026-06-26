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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { uid, email, firstName, lastName, displayName, phone, npi, credentials } = body

    if (!uid || !email) {
      return NextResponse.json({ error: 'Missing required fields: uid, email' }, { status: 400 })
    }

    if (!firstName || !lastName) {
      return NextResponse.json({ error: 'First name and last name are required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    if (npi && npi.trim()) {
      const checkNpiQuery = `
        SELECT provider_id
        FROM provider_profiles
        WHERE npi = $1 AND provider_id != $2
      `
      const npiCheckResult = await db.query(checkNpiQuery, [npi.trim(), uid])

      if (npiCheckResult.rows.length > 0) {
        return NextResponse.json(
          {
            error:
              'A provider with this NPI number already exists. Please use a different NPI number or contact support if you believe this is an error.',
          },
          { status: 409 }
        )
      }
    }

    await db.query('BEGIN')

    try {
      const checkUserQuery = `SELECT uid FROM users WHERE uid = $1`
      const userCheck = await db.query(checkUserQuery, [uid])

      if (userCheck.rows.length === 0) {
        const createUserQuery = `
          INSERT INTO users (
            uid,
            email,
            first_name,
            last_name,
            display_name,
            phone,
            user_type,
            onboarding_completed,
            created_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, 'provider', false, NOW(), NOW())
        `
        await db.query(createUserQuery, [
          uid,
          email,
          firstName,
          lastName,
          displayName || `${firstName} ${lastName}`,
          phone || null,
        ])
      } else {
        const updateUserQuery = `
          UPDATE users
          SET
            email = $1,
            first_name = COALESCE($2, first_name),
            last_name = COALESCE($3, last_name),
            display_name = COALESCE($4, display_name),
            phone = COALESCE($5, phone),
            user_type = 'provider',
            onboarding_completed = false,
            updated_at = NOW()
          WHERE uid = $6
        `
        await db.query(updateUserQuery, [email, firstName, lastName, displayName, phone, uid])
      }

      const upsertProviderQuery = `
        INSERT INTO provider_profiles (
          provider_id,
          user_id,
          npi,
          credentials,
          updated_at
        )
        VALUES ($1, $2, $3, $4, NOW())
        ON CONFLICT (provider_id) DO UPDATE SET
          user_id = COALESCE(EXCLUDED.user_id, provider_profiles.user_id),
          npi = COALESCE(EXCLUDED.npi, provider_profiles.npi),
          credentials = COALESCE(EXCLUDED.credentials, provider_profiles.credentials),
          updated_at = NOW()
      `
      await db.query(upsertProviderQuery, [uid, uid, npi || null, credentials || null])

      await db.query('COMMIT')

      auditLog(db, {
        userId: uid,
        action: 'WRITE',
        resourceType: 'provider_identity',
        resourceId: uid,
        req: request,
      })

      return NextResponse.json({
        success: true,
        message: 'Identity details saved',
      })
    } catch (error: unknown) {
      await db.query('ROLLBACK')

      const err =
        error instanceof Error
          ? error
          : { code: undefined, constraint: undefined, message: 'Unknown error' }
      if (
        'code' in err &&
        err.code === '23505' &&
        'constraint' in err &&
        String(err.constraint).includes('npi')
      ) {
        return NextResponse.json(
          {
            error:
              'A provider with this NPI number already exists. Please use a different NPI number or contact support if you believe this is an error.',
          },
          { status: 409 }
        )
      }

      throw error
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Provider identity save error:', err)
    return NextResponse.json(
      {
        error: 'Failed to save identity details',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
