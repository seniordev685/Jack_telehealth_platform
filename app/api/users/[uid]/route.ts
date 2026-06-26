import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

interface UserRow {
  uid: string
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
  email?: string | null
  phone?: string | null
  avatar_url?: string | null
  date_of_birth?: Date | string | null
  user_type?: string | null
  is_active?: boolean | null
  onboarding_completed?: boolean | null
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

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`User API DB query timeout after ${ms}ms: ${label}`)
      reject(err)
    }, ms)

    promise
      .then(value => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ uid: string }> | { uid: string } }
) {
  try {
    const { uid } = await Promise.resolve(params)

    if (!uid) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      console.error('DATABASE_URL not configured - cannot fetch user data')
      return NextResponse.json({
        uid,
        firstName: '',
        lastName: '',
        displayName: '',
        email: '',
        phone: '',
        avatarUrl: '',
        dateOfBirth: '',
        timezone: 'est',
        notificationPreferences: true,
        isActive: true,
        is_active: true,
        privacySettings: {
          profileVisibility: true,
          sessionRecording: false,
          dataSharing: false,
          showEmail: true,
          showPhone: false,
        },
        _error: 'DATABASE_URL not configured',
      })
    }

    try {
      const db = getPool()

      await db.query('SELECT 1')

      const userQuery = `
        SELECT
          u.uid,
          u.email,
          u.first_name,
          u.last_name,
          u.display_name,
          u.phone,
          u.avatar_url,
          u.user_type,
          u.is_active,
          u.onboarding_completed,
          pp.date_of_birth,
          pp.primary_insurance
        FROM users u
        LEFT JOIN patient_profiles pp ON u.uid = pp.patient_id
        WHERE u.uid = $1
        LIMIT 1
      `

      const userResult = await withTimeout(db.query(userQuery, [uid]), 5000, 'USER_QUERY')
      const defaultPrivacySettings = {
        profileVisibility: true,
        sessionRecording: false,
        dataSharing: false,
        showEmail: true,
        showPhone: false,
      }

      if (userResult.rows.length === 0) {
        const adminResult = await withTimeout(
          db.query(
            `
            SELECT admin_id, role, permissions
            FROM admin_users
            WHERE admin_id = $1
            LIMIT 1
          `,
            [uid]
          ),
          5000,
          'ADMIN_QUERY'
        )

        if (adminResult.rows.length > 0) {
          auditLog(db, {
            userId: uid,
            action: 'READ',
            resourceType: 'admin_user',
            resourceId: uid,
            req: request,
          })

          return NextResponse.json({
            uid,
            firstName: '',
            lastName: '',
            displayName: '',
            email: '',
            phone: '',
            avatarUrl: '',
            dateOfBirth: '',
            timezone: 'est',
            notificationPreferences: true,
            privacySettings: defaultPrivacySettings,
            userType: 'admin',
            user_type: 'admin',
            isActive: true,
            is_active: true,
            onboardingCompleted: true,
            onboarding_completed: true,
            role: adminResult.rows[0].role,
            permissions: adminResult.rows[0].permissions ?? null,
          })
        }

        return NextResponse.json({ error: 'User not found' }, { status: 404 })
      }

      const userRow = userResult.rows[0] as UserRow

      let notificationPreferences: unknown = true
      let privacySettings = defaultPrivacySettings
      let timezone = 'est'

      const settingsColumnsCheck = await db.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'users' 
        AND column_name IN ('notification_preferences', 'privacy_settings', 'timezone')
      `)
      const existingColumns = new Set(
        settingsColumnsCheck.rows.map((r: { column_name: string }) => r.column_name)
      )

      if (existingColumns.size > 0) {
        const selectCols: string[] = []
        if (existingColumns.has('notification_preferences'))
          selectCols.push('notification_preferences')
        if (existingColumns.has('privacy_settings')) selectCols.push('privacy_settings')
        if (existingColumns.has('timezone')) selectCols.push('timezone')

        if (selectCols.length > 0) {
          const settingsQuery = `
            SELECT ${selectCols.join(', ')}
            FROM users
            WHERE uid = $1
          `
          const settingsResult = await db.query(settingsQuery, [uid])
          if (settingsResult.rows.length > 0) {
            const row = settingsResult.rows[0] as Record<string, unknown>
            if (
              existingColumns.has('notification_preferences') &&
              row.notification_preferences != null
            ) {
              notificationPreferences = row.notification_preferences
            }
            if (existingColumns.has('privacy_settings') && row.privacy_settings != null) {
              privacySettings = row.privacy_settings as typeof privacySettings
            }
            if (existingColumns.has('timezone') && row.timezone) {
              timezone = String(row.timezone)
            }
          }
        }
      }

      auditLog(db, {
        userId: uid,
        action: 'READ',
        resourceType: 'user',
        resourceId: uid,
        req: request,
      })

      return NextResponse.json({
        uid: userRow.uid,
        firstName: userRow.first_name || '',
        lastName: userRow.last_name || '',
        displayName: userRow.display_name || '',
        email: userRow.email || '',
        phone: userRow.phone || '',
        avatarUrl: userRow.avatar_url || '',
        dateOfBirth: userRow.date_of_birth
          ? new Date(userRow.date_of_birth).toISOString().split('T')[0]
          : '',
        timezone,
        notificationPreferences,
        privacySettings,
        userType: userRow.user_type || null,
        user_type: userRow.user_type || null,
        isActive: userRow.is_active ?? true,
        is_active: userRow.is_active ?? true,
        onboardingCompleted: userRow.onboarding_completed || false,
        onboarding_completed: userRow.onboarding_completed || false,
      })
    } catch (error: unknown) {
      if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
        console.error('User API DB query timed out after 5s:', error.message)
      } else {
        const err = error as {
          message?: string
          code?: string
          detail?: string
          hint?: string
          stack?: string
        }
        console.error('Error fetching user from PostgreSQL:', {
          message: err?.message,
          code: err?.code,
          detail: err?.detail,
          hint: err?.hint,
          stack: err?.stack,
        })
      }
      const err = error as { message?: string }
      return NextResponse.json({
        uid,
        firstName: '',
        lastName: '',
        displayName: '',
        email: '',
        phone: '',
        avatarUrl: '',
        dateOfBirth: '',
        timezone: 'est',
        notificationPreferences: true,
        isActive: true,
        is_active: true,
        privacySettings: {
          profileVisibility: true,
          sessionRecording: false,
          dataSharing: false,
          showEmail: true,
          showPhone: false,
        },
        _error: err?.message || 'Database connection failed',
      })
    }
  } catch (error: unknown) {
    const err = error as { message?: string }
    console.error('Error in user API:', error)
    return NextResponse.json({ error: err?.message || 'Failed to fetch user' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ uid: string }> | { uid: string } }
) {
  try {
    const { uid } = await Promise.resolve(params)

    if (!uid) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ success: true, message: 'User deletion handled by Firebase Auth' })
    }

    try {
      const db = getPool()

      // Start a transaction to ensure all deletions happen atomically
      await db.query('BEGIN')

      try {
        // Get user type to determine what to clean up
        const userTypeQuery = `SELECT user_type FROM users WHERE uid = $1`
        const userTypeResult = await db.query(userTypeQuery, [uid])
        const userType = userTypeResult.rows[0]?.user_type

        console.log(`[Delete Account] Starting deletion for user: ${uid}, type: ${userType}`)

        // Delete provider-specific data
        if (userType === 'provider') {
          // Delete provider specialties
          try {
            await db.query(
              `
              DELETE FROM provider_specialties
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted provider specialties for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              // Table does not exist
              console.log(`[Delete Account] provider_specialties table does not exist, skipping`)
            } else {
              throw error
            }
          }

          // Delete provider identity badges
          try {
            await db.query(
              `
              DELETE FROM provider_identity_badges
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted provider identity badges for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(
                `[Delete Account] provider_identity_badges table does not exist, skipping`
              )
            } else {
              throw error
            }
          }

          // Delete provider insurance panels
          try {
            await db.query(
              `
              DELETE FROM provider_insurance_panels
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted provider insurance panels for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(
                `[Delete Account] provider_insurance_panels table does not exist, skipping`
              )
            } else {
              throw error
            }
          }

          // Delete Cal.com connection data
          try {
            await db.query(
              `
              DELETE FROM calcom_connections
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted Cal.com connections for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] calcom_connections table does not exist, skipping`)
            } else {
              throw error
            }
          }

          // Delete session notes
          try {
            await db.query(
              `
              DELETE FROM session_notes
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted session notes for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] session_notes table does not exist, skipping`)
            } else {
              throw error
            }
          }

          // Delete appointments
          try {
            await db.query(
              `
              DELETE FROM appointments
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted appointments for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] appointments table does not exist, skipping`)
            } else {
              throw error
            }
          }

          // Delete provider profile
          try {
            await db.query(
              `
              DELETE FROM provider_profiles
              WHERE provider_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted provider profile for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] provider_profiles table does not exist, skipping`)
            } else {
              throw error
            }
          }
        }

        // Delete patient-specific data
        if (userType === 'patient') {
          // Delete appointments where patient is involved
          try {
            await db.query(
              `
              DELETE FROM appointments
              WHERE patient_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted patient appointments for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] appointments table does not exist, skipping`)
            } else {
              throw error
            }
          }

          // Delete patient profile
          try {
            await db.query(
              `
              DELETE FROM patient_profiles
              WHERE patient_id = $1
            `,
              [uid]
            )
            console.log(`[Delete Account] Deleted patient profile for uid: ${uid}`)
          } catch (error: unknown) {
            const err = error as { code?: string }
            if (err.code === '42P01') {
              console.log(`[Delete Account] patient_profiles table does not exist, skipping`)
            } else {
              throw error
            }
          }
        }

        // Delete messages (conversations) - handle both provider and patient
        try {
          await db.query(
            `
            DELETE FROM messages
            WHERE sender_id = $1 OR recipient_id = $1
          `,
            [uid]
          )
          console.log(`[Delete Account] Deleted messages for uid: ${uid}`)
        } catch (error: unknown) {
          const err = error as { code?: string }
          if (err.code === '42P01') {
            console.log(`[Delete Account] messages table does not exist, skipping`)
          } else {
            throw error
          }
        }

        // Delete user record (hard delete)
        await db.query(
          `
          DELETE FROM users
          WHERE uid = $1
        `,
          [uid]
        )
        console.log(`[Delete Account] Deleted user record for uid: ${uid}`)

        // Commit the transaction
        await db.query('COMMIT')

        console.log(`[Delete Account] Successfully deleted all data for uid: ${uid}`)
        auditLog(db, {
          userId: uid,
          action: 'DELETE',
          resourceType: 'user',
          resourceId: uid,
          req: request,
        })
        return NextResponse.json({
          success: true,
          message: 'Account and all associated data have been permanently deleted',
        })
      } catch (error) {
        // Rollback on error
        await db.query('ROLLBACK')
        console.error(`[Delete Account] Transaction rollback for uid: ${uid}`, error)
        throw error
      }
    } catch (error: unknown) {
      console.error('[Delete Account] Error deleting user:', error)
      const err = error as { message?: string }
      return NextResponse.json(
        {
          success: false,
          error: err.message || 'Failed to delete user data',
        },
        { status: 500 }
      )
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error in user delete API:', error)
    return NextResponse.json(
      {
        error: err.message || 'Failed to delete user',
      },
      { status: 500 }
    )
  }
}
