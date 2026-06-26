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
    const {
      uid,
      email,
      firstName,
      lastName,
      displayName,
      phone,
      dateOfBirth,
      primaryInsurance,
      insuranceMemberId,
      insuranceTier,
      emergencyContactName,
      emergencyContactPhone,
      aiConsent,
      aiConsentAt,
    } = body

    console.log('[Patient Onboarding] Starting onboarding for uid:', uid)

    if (!uid || !email) {
      console.error('[Patient Onboarding] Missing required fields:', {
        hasUid: !!uid,
        hasEmail: !!email,
      })
      return NextResponse.json({ error: 'Missing required fields: uid, email' }, { status: 400 })
    }

    if (!firstName || !lastName) {
      console.error('[Patient Onboarding] Missing first or last name')
      return NextResponse.json({ error: 'First name and last name are required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      console.error('[Patient Onboarding] DATABASE_URL not configured')
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    await db.query('BEGIN')

    try {
      // Check if user exists
      const checkUserQuery = `SELECT uid FROM users WHERE uid = $1`
      const userCheck = await db.query(checkUserQuery, [uid])

      console.log('[Patient Onboarding] User exists:', userCheck.rows.length > 0)

      if (userCheck.rows.length === 0) {
        // User doesn't exist, create them
        console.log('[Patient Onboarding] Creating new user in database')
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
          VALUES ($1, $2, $3, $4, $5, $6, 'patient', true, NOW(), NOW())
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
        // User exists, update them
        console.log('[Patient Onboarding] Updating existing user')
        const updateUserQuery = `
          UPDATE users
          SET 
            email = $1,
            first_name = COALESCE($2, first_name),
            last_name = COALESCE($3, last_name),
            display_name = COALESCE($4, display_name),
            phone = COALESCE($5, phone),
            user_type = 'patient',
            onboarding_completed = true,
            updated_at = NOW()
          WHERE uid = $6
        `
        await db.query(updateUserQuery, [email, firstName, lastName, displayName, phone, uid])
      }

      // Insert or update patient profile
      console.log('[Patient Onboarding] Upserting patient profile')
      const upsertPatientQuery = `
        INSERT INTO patient_profiles (
          patient_id,
          user_id,
          date_of_birth,
          primary_insurance,
          insurance_member_id,
          insurance_tier,
          emergency_contact_name,
          emergency_contact_phone,
          ai_consent,
          ai_consent_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
        ON CONFLICT (patient_id) DO UPDATE SET
          user_id = COALESCE(EXCLUDED.user_id, patient_profiles.user_id),
          date_of_birth = COALESCE(EXCLUDED.date_of_birth, patient_profiles.date_of_birth),
          primary_insurance = COALESCE(EXCLUDED.primary_insurance, patient_profiles.primary_insurance),
          insurance_member_id = COALESCE(EXCLUDED.insurance_member_id, patient_profiles.insurance_member_id),
          insurance_tier = COALESCE(EXCLUDED.insurance_tier, patient_profiles.insurance_tier),
          emergency_contact_name = COALESCE(EXCLUDED.emergency_contact_name, patient_profiles.emergency_contact_name),
          emergency_contact_phone = COALESCE(EXCLUDED.emergency_contact_phone, patient_profiles.emergency_contact_phone),
          ai_consent = EXCLUDED.ai_consent,
          ai_consent_at = EXCLUDED.ai_consent_at,
          updated_at = NOW()
      `
      await db.query(upsertPatientQuery, [
        uid, // patient_id
        uid, // user_id (same as patient_id)
        dateOfBirth || null,
        primaryInsurance || null,
        insuranceMemberId || null,
        insuranceTier || 'basic',
        emergencyContactName || null,
        emergencyContactPhone || null,
        aiConsent === true,
        aiConsentAt || null,
      ])

      await db.query('COMMIT')

      console.log('[Patient Onboarding] Onboarding completed successfully for uid:', uid)
      auditLog(db, {
        userId: uid,
        action: 'WRITE',
        resourceType: 'patient_profile',
        resourceId: uid,
        req: request,
      })

      return NextResponse.json({
        success: true,
        message: 'Patient onboarding completed successfully',
      })
    } catch (error: unknown) {
      const err = error as { message?: string; code?: string; detail?: string; hint?: string }
      await db.query('ROLLBACK')
      console.error('[Patient Onboarding] Transaction error:', error)
      console.error('[Patient Onboarding] Error details:', {
        message: err?.message,
        code: err?.code,
        detail: err?.detail,
        hint: err?.hint,
      })
      return NextResponse.json(
        {
          error: 'Failed to complete patient onboarding',
          details: err?.message || 'Unknown error',
        },
        { status: 500 }
      )
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Patient Onboarding] Outer error:', error)
    return NextResponse.json(
      {
        error: 'Failed to process patient onboarding',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}
