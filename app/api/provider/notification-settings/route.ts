import { NextResponse } from 'next/server'
import { Pool } from 'pg'

interface NotificationSettingsApiResponse {
  settings: {
    email: boolean
    sms: boolean
    appointmentReminders: boolean
    noteReminders: boolean
    paymentNotifications: boolean
    marketingUpdates: boolean
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Notification Settings DB query timeout after ${ms}ms: ${label}`)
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

export async function GET(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch real data')
    return NextResponse.json(
      {
        settings: {
          email: true,
          sms: false,
          appointmentReminders: true,
          noteReminders: true,
          paymentNotifications: true,
          marketingUpdates: false,
        },
      },
      { status: 200 }
    )
  }

  try {
    const pool = getPool()

    // First, check if notification_preferences column exists
    const columnCheckQuery = `
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users' 
      AND column_name = 'notification_preferences'
    `

    const columnCheckResult = await pool.query(columnCheckQuery)
    const columnExists = columnCheckResult.rows.length > 0

    let settings = {
      email: true,
      sms: false,
      appointmentReminders: true,
      noteReminders: true,
      paymentNotifications: true,
      marketingUpdates: false,
    }

    if (columnExists) {
      // Fetch notification settings from users table
      const settingsQuery = `
        SELECT 
          notification_preferences
        FROM users
        WHERE uid = $1
      `

      const settingsResult = await withTimeout(
        pool.query(settingsQuery, [providerId]),
        10000,
        'fetch_notification_settings'
      )

      if (settingsResult.rows.length > 0 && settingsResult.rows[0].notification_preferences) {
        // Parse JSONB notification preferences
        const prefs = settingsResult.rows[0].notification_preferences
        if (typeof prefs === 'object') {
          settings = {
            email: prefs.email !== false,
            sms: prefs.sms || false,
            appointmentReminders: prefs.appointmentReminders !== false,
            noteReminders: prefs.noteReminders !== false,
            paymentNotifications: prefs.paymentNotifications !== false,
            marketingUpdates: prefs.marketingUpdates || false,
          }
        }
      }
    } else {
      // Column doesn't exist, return defaults
      // The column will be created when settings are saved
      console.log('notification_preferences column does not exist, returning defaults')
    }

    const response: NotificationSettingsApiResponse = {
      settings,
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error('Error fetching notification settings:', error)
    // Return defaults if error (e.g., column doesn't exist)
    return NextResponse.json(
      {
        settings: {
          email: true,
          sms: false,
          appointmentReminders: true,
          noteReminders: true,
          paymentNotifications: true,
          marketingUpdates: false,
        },
      },
      { status: 200 }
    )
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  try {
    const body = await request.json()
    const { settings } = body

    if (!settings) {
      return NextResponse.json({ error: 'Missing settings in request body' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const pool = getPool()

    // First, check if notification_preferences column exists
    const columnCheckQuery = `
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users' 
      AND column_name = 'notification_preferences'
    `

    const columnCheckResult = await pool.query(columnCheckQuery)
    const columnExists = columnCheckResult.rows.length > 0

    if (!columnExists) {
      // Add the column if it doesn't exist
      const addColumnQuery = `
        ALTER TABLE users 
        ADD COLUMN notification_preferences JSONB DEFAULT '{
          "email": true,
          "sms": false,
          "appointmentReminders": true,
          "noteReminders": true,
          "paymentNotifications": true,
          "marketingUpdates": false
        }'::jsonb
      `
      await pool.query(addColumnQuery)
      console.log('Added notification_preferences column to users table')
    }

    // Update notification preferences in users table
    const updateQuery = `
      UPDATE users
      SET notification_preferences = $1::jsonb,
          updated_at = CURRENT_TIMESTAMP
      WHERE uid = $2
    `

    await pool.query(updateQuery, [JSON.stringify(settings), providerId])

    return NextResponse.json({ success: true, message: 'Notification settings saved', settings })
  } catch (error) {
    console.error('Error saving notification settings:', error)
    // If column doesn't exist, we'll need to add it via migration
    // For now, return success but log the error
    return NextResponse.json(
      {
        error: 'Failed to save notification settings',
        details: error instanceof Error ? error.message : 'Unknown error',
        note: 'Notification preferences column may need to be added to users table',
      },
      { status: 500 }
    )
  }
}
