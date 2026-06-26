import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface SpecialtyRow {
  specialty: string
}

interface BadgeRow {
  badge_type: string
}

interface InsuranceRow {
  insurance_provider: string
  is_enabled: boolean
}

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
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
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
    const userResult = await db.query(userQuery, [providerId])

    if (userResult.rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const _userRow = userResult.rows[0]

    // Check if introduction_video_url column exists, if not create it
    const columnCheck = await db.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'provider_profiles' 
      AND column_name = 'introduction_video_url'
    `)
    const hasIntroductionVideo = columnCheck.rows.length > 0

    if (!hasIntroductionVideo) {
      // Add column if it doesn't exist
      try {
        await db.query(`
          ALTER TABLE provider_profiles
          ADD COLUMN IF NOT EXISTS introduction_video_url TEXT
        `)
      } catch (error) {
        console.warn('Could not add introduction_video_url column:', error)
      }
    }

    const introductionVideoSelect = 'pp.introduction_video_url,'

    // Fetch provider profile
    const providerQuery = `
      SELECT 
        pp.npi,
        pp.credentials,
        pp.bio,
        pp.base_rate,
        pp.session_length_minutes,
        pp.timezone,
        pp.practice_name,
        pp.cal_com_username,
        pp.cal_com_access_token,
        pp.cal_com_api_key,
        pp.video_sessions_enabled,
        pp.voice_sessions_enabled,
        pp.text_sessions_enabled,
        pp.session_recording_enabled,
        pp.ai_consent,
        ${introductionVideoSelect}
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        u.avatar_url
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE pp.provider_id = $1
    `
    const providerResult = await db.query(providerQuery, [providerId])
    const providerRow = providerResult.rows[0] || {}

    // Fetch specialties
    const specialtiesQuery = `
      SELECT specialty
      FROM provider_specialties
      WHERE provider_id = $1
      ORDER BY specialty
    `
    const specialtiesResult = await db.query(specialtiesQuery, [providerId])
    const specialties = specialtiesResult.rows.map((r: SpecialtyRow) => r.specialty)

    // Fetch identity badges
    const badgesQuery = `
      SELECT badge_type
      FROM provider_identity_badges
      WHERE provider_id = $1
      ORDER BY badge_type
    `
    const badgesResult = await db.query(badgesQuery, [providerId])
    const identityBadges = badgesResult.rows.map((r: BadgeRow) => r.badge_type)

    // Fetch insurance panels
    const insuranceQuery = `
      SELECT 
        insurance_provider,
        is_enabled
      FROM provider_insurance_panels
      WHERE provider_id = $1
      ORDER BY insurance_provider
    `
    const insuranceResult = await db.query(insuranceQuery, [providerId])

    // Map insurance provider IDs to names
    const insuranceNameMap: Record<string, string> = {
      aetna: 'Aetna',
      bcbs: 'Blue Cross Blue Shield',
      cigna: 'Cigna',
      united: 'United Healthcare',
      humana: 'Humana',
    }

    const insurancePanels = insuranceResult.rows.map((r: InsuranceRow) => ({
      id: r.insurance_provider,
      name:
        insuranceNameMap[r.insurance_provider] ||
        r.insurance_provider.charAt(0).toUpperCase() + r.insurance_provider.slice(1),
      enabled: r.is_enabled,
    }))

    // Fetch notification preferences
    let notificationPreferences = {
      email: true,
      sms: false,
      newAppointments: true,
      cancellations: true,
      noteReminders: true,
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
        const settingsResult = await db.query(settingsQuery, [providerId])
        if (settingsResult.rows.length > 0 && settingsResult.rows[0].notification_preferences) {
          const prefs = settingsResult.rows[0].notification_preferences
          if (typeof prefs === 'object') {
            notificationPreferences = {
              email: prefs.email !== false,
              sms: prefs.sms || false,
              newAppointments: prefs.newAppointments !== false,
              cancellations: prefs.cancellations !== false,
              noteReminders: prefs.noteReminders !== false,
              payments: prefs.payments !== false,
            }
          }
        }
      }
    } catch (error) {
      console.warn('Could not fetch notification preferences:', error)
    }

    auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'provider_settings',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json({
      profile: {
        firstName: providerRow.first_name || '',
        lastName: providerRow.last_name || '',
        email: providerRow.email || '',
        phone: providerRow.phone || '',
        avatarUrl: providerRow.avatar_url || '',
        npi: providerRow.npi || '',
        credentials: providerRow.credentials || '',
        bio: providerRow.bio || '',
        introductionVideoUrl: providerRow.introduction_video_url || null,
        specialties,
        identityBadges,
      },
      practice: {
        practiceName: providerRow.practice_name || '',
        timezone: providerRow.timezone || 'America/New_York',
        defaultSessionLength: String(providerRow.session_length_minutes || 50),
        baseRate: String(providerRow.base_rate || 0),
        calComUsername: providerRow.cal_com_username || '',
        hasCalComOAuth: !!providerRow.cal_com_access_token,
        calComApiKey: providerRow.cal_com_api_key || '',
        videoSessions: providerRow.video_sessions_enabled !== false,
        voiceOnlySessions: providerRow.voice_sessions_enabled !== false,
        textBasedSessions: providerRow.text_sessions_enabled || false,
        sessionRecording: providerRow.session_recording_enabled || false,
        aiConsent: providerRow.ai_consent || false,
      },
      insurancePanels,
      notifications: notificationPreferences,
    })
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error fetching provider settings:', error)
    return NextResponse.json(
      {
        error: 'Failed to fetch provider settings',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')
  const section = url.searchParams.get('section') || 'profile'

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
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
          npi,
          credentials,
          bio,
          specialties,
          identityBadges,
          avatarUrl,
        } = body

        // Build dynamic update queries based on what's provided
        // firstName, lastName, npi, credentials are immutable after onboarding (not sent from frontend)
        const userUpdates: string[] = []
        const userValues: (string | null)[] = []
        let userParamCount = 1

        if (firstName !== undefined) {
          userUpdates.push(`first_name = $${userParamCount++}`)
          userValues.push(firstName || null)
        }
        if (lastName !== undefined) {
          userUpdates.push(`last_name = $${userParamCount++}`)
          userValues.push(lastName || null)
        }
        if (firstName !== undefined && lastName !== undefined) {
          userUpdates.push(`display_name = $${userParamCount++}`)
          userValues.push(`${firstName || ''} ${lastName || ''}`.trim() || null)
        }
        if (phone !== undefined) {
          userUpdates.push(`phone = $${userParamCount++}`)
          userValues.push(phone || null)
        }
        if (avatarUrl !== undefined) {
          userUpdates.push(`avatar_url = $${userParamCount++}`)
          userValues.push(avatarUrl || null)
        }

        // Update users table only if there are fields to update
        if (userUpdates.length > 0) {
          userUpdates.push(`updated_at = NOW()`)
          userValues.push(providerId)
          const updateUserQuery = `
            UPDATE users
            SET ${userUpdates.join(', ')}
            WHERE uid = $${userParamCount}
          `
          await db.query(updateUserQuery, userValues)
        }

        // Build provider profile updates
        const providerUpdates: string[] = []
        const providerValues: (string | number | null)[] = []
        let providerParamCount = 1

        if (npi !== undefined) {
          providerUpdates.push(`npi = $${providerParamCount++}`)
          providerValues.push(npi || null)
        }
        if (credentials !== undefined) {
          providerUpdates.push(`credentials = $${providerParamCount++}`)
          providerValues.push(credentials || null)
        }
        if (bio !== undefined) {
          providerUpdates.push(`bio = $${providerParamCount++}`)
          providerValues.push(bio || null)
        }

        // Update provider profile only if there are fields to update
        if (providerUpdates.length > 0) {
          providerUpdates.push(`updated_at = NOW()`)
          providerValues.push(providerId)
          const updateProviderQuery = `
            UPDATE provider_profiles
            SET ${providerUpdates.join(', ')}
            WHERE provider_id = $${providerParamCount}
          `
          await db.query(updateProviderQuery, providerValues)
        }

        // Update specialties
        if (specialties && Array.isArray(specialties)) {
          await db.query(`DELETE FROM provider_specialties WHERE provider_id = $1`, [providerId])
          for (const specialty of specialties) {
            await db.query(
              `INSERT INTO provider_specialties (provider_id, specialty, created_at)
               VALUES ($1, $2, NOW())
               ON CONFLICT (provider_id, specialty) DO NOTHING`,
              [providerId, specialty]
            )
          }
        }

        // Update identity badges - always delete existing and insert new ones
        await db.query(`DELETE FROM provider_identity_badges WHERE provider_id = $1`, [providerId])

        if (identityBadges && Array.isArray(identityBadges) && identityBadges.length > 0) {
          // Filter out empty badges and normalize to lowercase
          const validBadges = identityBadges
            .map(badge => (typeof badge === 'string' ? badge.trim().toLowerCase() : ''))
            .filter(badge => badge.length > 0)

          for (const badge of validBadges) {
            await db.query(
              `INSERT INTO provider_identity_badges (provider_id, badge_type, created_at)
               VALUES ($1, $2, NOW())
               ON CONFLICT (provider_id, badge_type) DO NOTHING`,
              [providerId, badge]
            )
          }
        }
      } else if (section === 'practice') {
        const {
          practiceName,
          timezone,
          defaultSessionLength,
          baseRate,
          calComUsername,
          calComApiKey,
          videoSessions,
          voiceOnlySessions,
          textBasedSessions,
          sessionRecording,
          aiConsent,
        } = body

        const updateProviderQuery = `
          UPDATE provider_profiles
          SET
            practice_name = $1,
            timezone = $2,
            session_length_minutes = $3,
            base_rate = $4,
            cal_com_username = $5,
            cal_com_api_key = $6,
            video_sessions_enabled = $7,
            voice_sessions_enabled = $8,
            text_sessions_enabled = $9,
            session_recording_enabled = $10,
            ai_consent = $11,
            ai_consent_at = CASE WHEN $11 = true AND (ai_consent IS NULL OR ai_consent = false) THEN NOW() ELSE ai_consent_at END,
            updated_at = NOW()
          WHERE provider_id = $12
        `
        await db.query(updateProviderQuery, [
          practiceName || null,
          timezone || 'America/New_York',
          parseInt(defaultSessionLength) || 50,
          parseFloat(baseRate) || 0,
          calComUsername?.trim() || null,
          calComApiKey?.trim() || null,
          videoSessions !== false,
          voiceOnlySessions !== false,
          textBasedSessions || false,
          sessionRecording || false,
          aiConsent || false,
          providerId,
        ])
      } else if (section === 'insurance') {
        const { insurancePanels } = body

        if (insurancePanels && Array.isArray(insurancePanels)) {
          // Delete existing panels
          await db.query(`DELETE FROM provider_insurance_panels WHERE provider_id = $1`, [
            providerId,
          ])

          // Insert enabled panels
          for (const panel of insurancePanels) {
            if (panel.enabled && panel.id) {
              await db.query(
                `INSERT INTO provider_insurance_panels (provider_id, insurance_provider, is_enabled, created_at, updated_at)
                 VALUES ($1, $2, true, NOW(), NOW())
                 ON CONFLICT (provider_id, insurance_provider) DO UPDATE SET
                   is_enabled = true,
                   updated_at = NOW()`,
                [providerId, panel.id]
              )
            }
          }
        }
      } else if (section === 'notifications') {
        const { notifications } = body

        // Check if notification_preferences column exists
        const columnCheck = await db.query(`
          SELECT column_name 
          FROM information_schema.columns 
          WHERE table_name = 'users' 
          AND column_name = 'notification_preferences'
        `)

        if (columnCheck.rows.length > 0) {
          const updateQuery = `
            UPDATE users
            SET notification_preferences = $1::jsonb,
                updated_at = NOW()
            WHERE uid = $2
          `
          await db.query(updateQuery, [JSON.stringify(notifications), providerId])
        } else {
          // Add column if it doesn't exist
          await db.query(`
            ALTER TABLE users 
            ADD COLUMN notification_preferences JSONB DEFAULT '{
              "email": true,
              "sms": false,
              "newAppointments": true,
              "cancellations": true,
              "noteReminders": true,
              "payments": true
            }'::jsonb
          `)
          const updateQuery = `
            UPDATE users
            SET notification_preferences = $1::jsonb,
                updated_at = NOW()
            WHERE uid = $2
          `
          await db.query(updateQuery, [JSON.stringify(notifications), providerId])
        }
      }

      await db.query('COMMIT')

      auditLog(db, {
        userId: providerId,
        action: 'WRITE',
        resourceType: 'provider_settings',
        resourceId: providerId,
        metadata: { section },
        req: request,
      })

      return NextResponse.json({ success: true, message: 'Settings saved successfully' })
    } catch (error: unknown) {
      await db.query('ROLLBACK')
      const err = error as { message?: string; code?: string; detail?: string; stack?: string }
      console.error('Database transaction error in provider settings:', {
        section,
        error: err?.message,
        code: err?.code,
        detail: err?.detail,
        stack: err?.stack,
      })
      throw error
    }
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error saving provider settings:', error)
    return NextResponse.json(
      {
        error: 'Failed to save provider settings',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}
