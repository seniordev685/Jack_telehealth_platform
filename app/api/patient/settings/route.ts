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

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const patientId = url.searchParams.get('patientId')

  if (!patientId) {
    return NextResponse.json({ error: 'Missing patientId parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const db = getPool()

    // Fetch user data
    const userQuery = `
      SELECT 
        u.uid,
        u.email,
        u.first_name,
        u.last_name,
        u.display_name,
        u.phone,
        u.avatar_url
      FROM users u
      WHERE u.uid = $1
    `
    const userResult = await db.query(userQuery, [patientId])

    if (userResult.rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const userRow = userResult.rows[0]

    // Fetch patient profile
    const patientQuery = `
      SELECT 
        pp.date_of_birth,
        pp.primary_insurance,
        pp.insurance_member_id,
        pp.insurance_tier
      FROM patient_profiles pp
      WHERE pp.patient_id = $1
    `
    const patientResult = await db.query(patientQuery, [patientId])
    const patientRow = patientResult.rows[0] || {}

    // Fetch notification preferences
    let notificationPreferences = {
      email: true,
      sms: false,
      newAppointments: true,
      cancellations: true,
      payments: true,
    }

    try {
      const settingsColumnsCheck = await db.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'users' 
        AND column_name = 'notification_preferences'
      `)
      if (settingsColumnsCheck.rows.length > 0) {
        const settingsQuery = `
          SELECT notification_preferences
          FROM users
          WHERE uid = $1
        `
        const settingsResult = await db.query(settingsQuery, [patientId])
        if (settingsResult.rows.length > 0 && settingsResult.rows[0].notification_preferences) {
          const prefs = settingsResult.rows[0].notification_preferences
          if (typeof prefs === 'object') {
            notificationPreferences = {
              email: prefs.email !== false,
              sms: prefs.sms || false,
              newAppointments: prefs.newAppointments !== false,
              cancellations: prefs.cancellations !== false,
              payments: prefs.payments !== false,
            }
          }
        }
      }
    } catch (error) {
      console.warn('Could not fetch notification preferences:', error)
    }

    // Fetch privacy settings
    let privacySettings = {
      profileVisibility: true,
      sessionRecording: false,
      dataSharing: false,
      showEmail: true,
      showPhone: false,
    }

    try {
      const privacyColumnsCheck = await db.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'users' 
        AND column_name = 'privacy_settings'
      `)
      if (privacyColumnsCheck.rows.length > 0) {
        const privacyQuery = `
          SELECT privacy_settings
          FROM users
          WHERE uid = $1
        `
        const privacyResult = await db.query(privacyQuery, [patientId])
        if (privacyResult.rows.length > 0 && privacyResult.rows[0].privacy_settings) {
          const privacy = privacyResult.rows[0].privacy_settings
          if (typeof privacy === 'object') {
            privacySettings = {
              profileVisibility: privacy.profileVisibility !== false,
              sessionRecording: privacy.sessionRecording || false,
              dataSharing: privacy.dataSharing || false,
              showEmail: privacy.showEmail !== false,
              showPhone: privacy.showPhone || false,
            }
          }
        }
      }
    } catch (error) {
      console.warn('Could not fetch privacy settings:', error)
    }

    // Format date of birth
    let dateOfBirth = ''
    if (patientRow.date_of_birth) {
      const dob = new Date(patientRow.date_of_birth)
      dateOfBirth = dob.toISOString().split('T')[0] // Format as YYYY-MM-DD
    }

    await auditLog(db, {
      userId: patientId,
      action: 'READ',
      resourceType: 'patient_profile',
      resourceId: patientId,
      req: request,
    })

    return NextResponse.json({
      profile: {
        firstName: userRow.first_name || '',
        lastName: userRow.last_name || '',
        email: userRow.email || '',
        phone: userRow.phone || '',
        dateOfBirth,
        timezone: 'est', // Default timezone, can be stored in patient_profiles if needed
        avatarUrl: userRow.avatar_url || '',
        primaryInsurance: patientRow.primary_insurance || '',
        insuranceMemberId: patientRow.insurance_member_id || '',
        insuranceTier: patientRow.insurance_tier || 'basic',
      },
      notifications: notificationPreferences,
      privacySettings,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error fetching patient settings:', error)
    return NextResponse.json(
      {
        error: 'Failed to fetch patient settings',
        details: err.message,
      },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const url = new URL(request.url)
  const patientId = url.searchParams.get('patientId')
  const section = url.searchParams.get('section') || 'profile'

  if (!patientId) {
    return NextResponse.json({ error: 'Missing patientId parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const body = await request.json()
    const db = getPool()

    await db.query('BEGIN')

    try {
      if (section === 'profile') {
        const {
          firstName,
          lastName,
          phone,
          dateOfBirth,
          timezone: _timezone,
          avatarUrl,
          primaryInsurance,
          insuranceMemberId,
          insuranceTier,
        } = body

        // Update users table
        // Note: timezone is not stored in users table, it's just used for display
        const updateUserQuery = `
          UPDATE users
          SET 
            first_name = $1,
            last_name = $2,
            display_name = $3,
            phone = $4,
            avatar_url = $5,
            updated_at = NOW()
          WHERE uid = $6
        `
        await db.query(updateUserQuery, [
          firstName || null,
          lastName || null,
          `${firstName || ''} ${lastName || ''}`.trim() || null,
          phone || null,
          avatarUrl || null,
          patientId,
        ])

        // Update or create patient profile
        const checkPatientQuery = `
          SELECT patient_id FROM patient_profiles WHERE patient_id = $1
        `
        const checkResult = await db.query(checkPatientQuery, [patientId])

        if (checkResult.rows.length > 0) {
          // Update existing patient profile
          const patientUpdateQuery = `
            UPDATE patient_profiles
            SET 
              date_of_birth = COALESCE($1, date_of_birth),
              primary_insurance = COALESCE($2, primary_insurance),
              insurance_member_id = COALESCE($3, insurance_member_id),
              insurance_tier = COALESCE($4, insurance_tier),
              updated_at = NOW()
            WHERE patient_id = $5
          `
          await db.query(patientUpdateQuery, [
            dateOfBirth || null,
            primaryInsurance || null,
            insuranceMemberId || null,
            insuranceTier || 'basic',
            patientId,
          ])
        } else {
          // Create patient profile if it doesn't exist
          const insertPatientQuery = `
            INSERT INTO patient_profiles (
              patient_id, 
              date_of_birth, 
              primary_insurance,
              insurance_member_id,
              insurance_tier,
              created_at, 
              updated_at
            )
            VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
          `
          await db.query(insertPatientQuery, [
            patientId,
            dateOfBirth || null,
            primaryInsurance || null,
            insuranceMemberId || null,
            insuranceTier || 'basic',
          ])
        }

        await db.query('COMMIT')
        await auditLog(db, {
          userId: patientId,
          action: 'WRITE',
          resourceType: 'patient_profile',
          resourceId: patientId,
          metadata: { section: 'profile' },
          req: request,
        })
        return NextResponse.json({ success: true, message: 'Profile updated successfully' })
      } else if (section === 'notifications') {
        const { notifications } = body

        // Check if notification_preferences column exists
        const columnCheckQuery = `
          SELECT column_name 
          FROM information_schema.columns 
          WHERE table_name = 'users' 
          AND column_name = 'notification_preferences'
        `
        const columnCheckResult = await db.query(columnCheckQuery)
        const columnExists = columnCheckResult.rows.length > 0

        if (!columnExists) {
          // Add the column if it doesn't exist
          const addColumnQuery = `
            ALTER TABLE users 
            ADD COLUMN notification_preferences JSONB DEFAULT '{
              "email": true,
              "sms": false,
              "newAppointments": true,
              "cancellations": true,
              "payments": true
            }'::jsonb
          `
          await db.query(addColumnQuery)
        }

        // Update notification preferences
        const updateQuery = `
          UPDATE users
          SET notification_preferences = $1::jsonb,
              updated_at = NOW()
          WHERE uid = $2
        `
        await db.query(updateQuery, [JSON.stringify(notifications), patientId])

        await db.query('COMMIT')
        await auditLog(db, {
          userId: patientId,
          action: 'WRITE',
          resourceType: 'patient_profile',
          resourceId: patientId,
          metadata: { section: 'notifications' },
          req: request,
        })
        return NextResponse.json({
          success: true,
          message: 'Notification preferences updated successfully',
        })
      } else if (section === 'privacy') {
        const { privacy } = body

        // Check if privacy_settings column exists
        const columnCheckQuery = `
          SELECT column_name 
          FROM information_schema.columns 
          WHERE table_name = 'users' 
          AND column_name = 'privacy_settings'
        `
        const columnCheckResult = await db.query(columnCheckQuery)
        const columnExists = columnCheckResult.rows.length > 0

        if (!columnExists) {
          // Add the column if it doesn't exist
          const addColumnQuery = `
            ALTER TABLE users 
            ADD COLUMN privacy_settings JSONB DEFAULT '{
              "profileVisibility": true,
              "sessionRecording": false,
              "dataSharing": false,
              "showEmail": true,
              "showPhone": false
            }'::jsonb
          `
          await db.query(addColumnQuery)
        }

        // Update privacy settings
        const updateQuery = `
          UPDATE users
          SET privacy_settings = $1::jsonb,
              updated_at = NOW()
          WHERE uid = $2
        `
        await db.query(updateQuery, [JSON.stringify(privacy), patientId])

        await db.query('COMMIT')
        await auditLog(db, {
          userId: patientId,
          action: 'WRITE',
          resourceType: 'patient_profile',
          resourceId: patientId,
          metadata: { section: 'privacy' },
          req: request,
        })
        return NextResponse.json({
          success: true,
          message: 'Privacy settings updated successfully',
        })
      } else {
        await db.query('ROLLBACK')
        return NextResponse.json({ error: 'Invalid section' }, { status: 400 })
      }
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error updating patient settings:', error)
    return NextResponse.json(
      {
        error: 'Failed to update patient settings',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
