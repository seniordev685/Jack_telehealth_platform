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

function getOptionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      uid,
      email,
      firstName,
      lastName,
      displayName,
      phone,
      npi,
      credentials,
      bio,
      baseRate,
      practiceName,
      sessionLength,
      calComUsername,
      calComApiKey,
      specialties,
      insurancePanels,
      aiConsent,
      aiConsentAt,
    } = body

    if (!uid || !email) {
      return NextResponse.json({ error: 'Missing required fields: uid, email' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()
    const normalizedPhone = getOptionalText(phone)
    const normalizedNpi = getOptionalText(npi)
    const normalizedCredentials = getOptionalText(credentials)
    const normalizedPracticeName = getOptionalText(practiceName)
    const normalizedCalComUsername = getOptionalText(calComUsername)
    const normalizedCalComApiKey =
      calComApiKey === 'oauth_connected' ? 'oauth_connected' : getOptionalText(calComApiKey)

    // Check if NPI already exists (if NPI is provided)
    if (normalizedNpi) {
      const checkNpiQuery = `
        SELECT provider_id 
        FROM provider_profiles 
        WHERE npi = $1 AND provider_id != $2
      `
      const npiCheckResult = await db.query(checkNpiQuery, [normalizedNpi, uid])

      if (npiCheckResult.rows.length > 0) {
        return NextResponse.json(
          {
            error:
              'A provider with this NPI number already exists. Please use a different NPI number or contact support if you believe this is an error.',
          },
          { status: 409 } // 409 Conflict
        )
      }
    }

    // Start a transaction
    await db.query('BEGIN')

    try {
      // 1. Update users table with user info and mark onboarding as completed
      const updateUserQuery = `
        UPDATE users
        SET 
          email = $1,
          first_name = COALESCE($2, first_name),
          last_name = COALESCE($3, last_name),
          display_name = COALESCE($4, display_name),
          phone = COALESCE($5, phone),
          user_type = 'provider',
          onboarding_completed = true,
          updated_at = NOW()
        WHERE uid = $6
      `
      await db.query(updateUserQuery, [
        email,
        firstName,
        lastName,
        displayName,
        normalizedPhone,
        uid,
      ])

      // 2. Update or insert provider profile
      // Note: OAuth tokens are already saved during callback, so we only update username
      // We don't overwrite cal_com_api_key if it's the OAuth placeholder
      const isOAuthConnected =
        normalizedCalComApiKey === 'oauth_connected' || !normalizedCalComApiKey

      const upsertProviderQuery = isOAuthConnected
        ? `
          INSERT INTO provider_profiles (
            provider_id,
            user_id,
            npi,
            credentials,
            bio,
            base_rate,
            practice_name,
            session_length_minutes,
            cal_com_username,
            ai_consent,
            ai_consent_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
          ON CONFLICT (provider_id) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            npi = COALESCE(EXCLUDED.npi, provider_profiles.npi),
            credentials = COALESCE(EXCLUDED.credentials, provider_profiles.credentials),
            bio = EXCLUDED.bio,
            base_rate = EXCLUDED.base_rate,
            practice_name = EXCLUDED.practice_name,
            session_length_minutes = EXCLUDED.session_length_minutes,
            cal_com_username = EXCLUDED.cal_com_username,
            ai_consent = EXCLUDED.ai_consent,
            ai_consent_at = EXCLUDED.ai_consent_at,
            updated_at = NOW()
        `
        : `
          INSERT INTO provider_profiles (
            provider_id,
            user_id,
            npi,
            credentials,
            bio,
            base_rate,
            practice_name,
            session_length_minutes,
            cal_com_username,
            cal_com_api_key,
            ai_consent,
            ai_consent_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
          ON CONFLICT (provider_id) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            npi = COALESCE(EXCLUDED.npi, provider_profiles.npi),
            credentials = COALESCE(EXCLUDED.credentials, provider_profiles.credentials),
            bio = EXCLUDED.bio,
            base_rate = EXCLUDED.base_rate,
            practice_name = EXCLUDED.practice_name,
            session_length_minutes = EXCLUDED.session_length_minutes,
            cal_com_username = EXCLUDED.cal_com_username,
            cal_com_api_key = EXCLUDED.cal_com_api_key,
            ai_consent = EXCLUDED.ai_consent,
            ai_consent_at = EXCLUDED.ai_consent_at,
            updated_at = NOW()
        `

      const queryParams = isOAuthConnected
        ? [
            uid, // provider_id
            uid, // user_id (same value)
            normalizedNpi,
            normalizedCredentials,
            bio || null,
            baseRate || 0,
            normalizedPracticeName,
            sessionLength || 50,
            normalizedCalComUsername,
            aiConsent === true,
            aiConsentAt || null,
          ]
        : [
            uid, // provider_id
            uid, // user_id (same value)
            normalizedNpi,
            normalizedCredentials,
            bio || null,
            baseRate || 0,
            normalizedPracticeName,
            sessionLength || 50,
            normalizedCalComUsername,
            normalizedCalComApiKey,
            aiConsent === true,
            aiConsentAt || null,
          ]

      await db.query(upsertProviderQuery, queryParams)

      // 3. Delete existing specialties and insert new ones
      if (specialties && Array.isArray(specialties) && specialties.length > 0) {
        await db.query(`DELETE FROM provider_specialties WHERE provider_id = $1`, [uid])

        for (const specialty of specialties) {
          await db.query(
            `INSERT INTO provider_specialties (provider_id, specialty, created_at)
             VALUES ($1, $2, NOW())
             ON CONFLICT (provider_id, specialty) DO NOTHING`,
            [uid, specialty]
          )
        }
      }

      // 4. Update insurance panels
      if (insurancePanels && Array.isArray(insurancePanels)) {
        // Delete existing panels for this provider
        await db.query(`DELETE FROM provider_insurance_panels WHERE provider_id = $1`, [uid])

        // Insert enabled panels
        for (const panel of insurancePanels) {
          if (panel.enabled && panel.id) {
            await db.query(
              `INSERT INTO provider_insurance_panels (provider_id, insurance_provider, is_enabled, created_at, updated_at)
               VALUES ($1, $2, true, NOW(), NOW())
               ON CONFLICT (provider_id, insurance_provider) DO UPDATE SET
                 is_enabled = true,
                 updated_at = NOW()`,
              [uid, panel.id]
            )
          }
        }
      }

      // Commit transaction
      await db.query('COMMIT')

      auditLog(db, {
        userId: uid,
        action: 'WRITE',
        resourceType: 'provider_profile',
        resourceId: uid,
        req: request,
      })

      return NextResponse.json({
        success: true,
        message: 'Provider onboarding completed successfully',
      })
    } catch (error: unknown) {
      // Rollback transaction on error
      await db.query('ROLLBACK')

      const err =
        error instanceof Error
          ? error
          : { code: undefined, constraint: undefined, message: 'Unknown error' }
      // Check for unique constraint violation on NPI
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
          { status: 409 } // 409 Conflict
        )
      }

      throw error
    }
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { code: undefined, constraint: undefined, message: 'Unknown error' }
    console.error('Provider onboarding error:', err)

    // Check for unique constraint violation on NPI (fallback check)
    if (
      'code' in err &&
      err.code === '23505' &&
      (('constraint' in err && String(err.constraint).includes('npi')) ||
        err.message?.includes('npi'))
    ) {
      return NextResponse.json(
        {
          error:
            'A provider with this NPI number already exists. Please use a different NPI number or contact support if you believe this is an error.',
        },
        { status: 409 } // 409 Conflict
      )
    }

    return NextResponse.json(
      {
        error: 'Failed to complete provider onboarding',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
