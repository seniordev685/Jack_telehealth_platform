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

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`User update DB query timeout after ${ms}ms: ${label}`)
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { uid, ...updateData } = body

    if (!uid) {
      return NextResponse.json({ error: 'Missing uid' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ success: true, uid, message: 'Update handled client-side' })
    }

    try {
      const db = getPool()

      await db.query('SELECT 1')

      const userUpdateFields: string[] = []
      const userUpdateValues: (string | boolean | undefined)[] = []
      let paramIndex = 1

      if (updateData.firstName !== undefined) {
        userUpdateFields.push(`first_name = $${paramIndex}`)
        userUpdateValues.push(updateData.firstName)
        paramIndex++
      }
      if (updateData.lastName !== undefined) {
        userUpdateFields.push(`last_name = $${paramIndex}`)
        userUpdateValues.push(updateData.lastName)
        paramIndex++
      }
      if (updateData.displayName !== undefined) {
        userUpdateFields.push(`display_name = $${paramIndex}`)
        userUpdateValues.push(updateData.displayName)
        paramIndex++
      }
      if (updateData.email !== undefined) {
        userUpdateFields.push(`email = $${paramIndex}`)
        userUpdateValues.push(updateData.email)
        paramIndex++
      }
      if (updateData.phone !== undefined) {
        userUpdateFields.push(`phone = $${paramIndex}`)
        userUpdateValues.push(updateData.phone)
        paramIndex++
      }
      if (updateData.avatarUrl !== undefined) {
        userUpdateFields.push(`avatar_url = $${paramIndex}`)
        userUpdateValues.push(updateData.avatarUrl)
        paramIndex++
      }
      if (updateData.timezone !== undefined) {
        userUpdateFields.push(`timezone = $${paramIndex}`)
        userUpdateValues.push(updateData.timezone)
        paramIndex++
      }
      if (updateData.onboardingCompleted !== undefined) {
        userUpdateFields.push(`onboarding_completed = $${paramIndex}`)
        userUpdateValues.push(updateData.onboardingCompleted)
        paramIndex++
      }

      userUpdateFields.push(`updated_at = NOW()`)

      if (userUpdateFields.length > 1) {
        userUpdateValues.push(uid)
        const userUpdateQuery = `
          UPDATE users
          SET ${userUpdateFields.join(', ')}
          WHERE uid = $${paramIndex}
        `
        try {
          await withTimeout(db.query(userUpdateQuery, userUpdateValues), 5000, 'USER_UPDATE_QUERY')
        } catch (error: unknown) {
          const err = error instanceof Error ? error : { message: 'Unknown error' }
          if (
            err.message?.includes('column') &&
            err.message?.includes('does not exist') &&
            updateData.timezone !== undefined
          ) {
            console.debug('Timezone column not found, retrying without timezone')
            const fieldsWithoutTimezone = userUpdateFields.filter(f => !f.includes('timezone'))
            const valuesWithoutTimezone = userUpdateValues.slice(0, -1)
            if (fieldsWithoutTimezone.length > 1) {
              const retryQuery = `
                UPDATE users
                SET ${fieldsWithoutTimezone.join(', ')}
                WHERE uid = $${fieldsWithoutTimezone.length}
              `
              await withTimeout(
                db.query(retryQuery, valuesWithoutTimezone),
                5000,
                'USER_UPDATE_RETRY_QUERY'
              )
            }
          } else {
            throw error
          }
        }
      }

      if (updateData.dateOfBirth !== undefined) {
        const checkPatientQuery = `
          SELECT patient_id FROM patient_profiles WHERE patient_id = $1
        `
        const checkResult = await db.query(checkPatientQuery, [uid])

        if (checkResult.rows.length > 0) {
          const patientUpdateQuery = `
            UPDATE patient_profiles
            SET date_of_birth = $1, updated_at = NOW()
            WHERE patient_id = $2
          `
          await withTimeout(
            db.query(patientUpdateQuery, [updateData.dateOfBirth, uid]),
            5000,
            'PATIENT_UPDATE_QUERY'
          )
        } else {
          const userTypeQuery = `SELECT user_type FROM users WHERE uid = $1`
          const userTypeResult = await db.query(userTypeQuery, [uid])
          if (userTypeResult.rows.length > 0 && userTypeResult.rows[0].user_type === 'patient') {
            const insertPatientQuery = `
              INSERT INTO patient_profiles (patient_id, date_of_birth, created_at, updated_at)
              VALUES ($1, $2, NOW(), NOW())
              ON CONFLICT (patient_id) DO UPDATE
              SET date_of_birth = $2, updated_at = NOW()
            `
            await withTimeout(
              db.query(insertPatientQuery, [uid, updateData.dateOfBirth]),
              5000,
              'PATIENT_INSERT_QUERY'
            )
          }
        }
      }

      if (updateData.notificationPreferences !== undefined) {
        try {
          const notificationUpdateQuery = `
            UPDATE users
            SET notification_preferences = $1::jsonb, updated_at = NOW()
            WHERE uid = $2
          `
          await db.query(notificationUpdateQuery, [
            JSON.stringify(updateData.notificationPreferences),
            uid,
          ])
        } catch (error) {
          console.debug('notification_preferences column not found, skipping update:', error)
        }
      }

      if (updateData.privacySettings !== undefined) {
        try {
          const privacyUpdateQuery = `
            UPDATE users
            SET privacy_settings = $1::jsonb, updated_at = NOW()
            WHERE uid = $2
          `
          await db.query(privacyUpdateQuery, [JSON.stringify(updateData.privacySettings), uid])
        } catch (error) {
          console.debug('privacy_settings column not found, skipping update:', error)
        }
      }

      auditLog(db, {
        userId: uid,
        action: 'WRITE',
        resourceType: 'user',
        resourceId: uid,
        req: request,
      })

      return NextResponse.json({ success: true, uid })
    } catch (error: unknown) {
      if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
        console.error('User update DB query timed out after 5s:', error.message)
        return NextResponse.json(
          {
            success: false,
            uid,
            error: 'Database query timed out',
          },
          { status: 500 }
        )
      } else {
        const err =
          error instanceof Error
            ? error
            : {
                message: 'Unknown error',
                code: undefined,
                detail: undefined,
                hint: undefined,
                stack: undefined,
              }
        console.error('Error updating user in PostgreSQL:', {
          message: err.message,
          code: 'code' in err ? err.code : undefined,
          detail: 'detail' in err ? err.detail : undefined,
          hint: 'hint' in err ? err.hint : undefined,
          stack: err.stack,
        })
        return NextResponse.json(
          {
            success: false,
            uid,
            error: err.message || 'Database update failed',
          },
          { status: 500 }
        )
      }
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('User update error:', err)
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 })
  }
}
