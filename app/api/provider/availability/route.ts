import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { getCalComCredentials } from '@/lib/calcom/auth'

interface AvailabilityRow {
  id: number
  dayOfWeek: number
  startTime: string
  endTime: string
  isRecurring: boolean
  createdAt: Date | string
  updatedAt: Date | string
}

interface CalComSchedule {
  id?: number
  scheduleId?: number
  isDefault?: boolean
}

interface DateOverride {
  date: string
  startTime?: string
  endTime?: string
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
      console.warn(`Availability query timeout after ${ms}ms: ${label}`)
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

/**
 * GET - Fetch provider availability
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { availability: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()
    await db.query('SELECT 1') // Test connection

    const query = `
      SELECT 
        id,
        day_of_week as "dayOfWeek",
        start_time as "startTime",
        end_time as "endTime",
        is_recurring as "isRecurring",
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM provider_availability
      WHERE provider_id = $1
      ORDER BY day_of_week, start_time
    `

    const result = await withTimeout(db.query(query, [providerId]), 5000, 'GET_AVAILABILITY')

    const availability = result.rows.map((row: AvailabilityRow) => ({
      id: row.id,
      dayOfWeek: row.dayOfWeek,
      startTime: row.startTime,
      endTime: row.endTime,
      isRecurring: row.isRecurring,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))

    return NextResponse.json({ availability }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string }
    console.error('Error fetching availability:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      { availability: [], _error: err.message || 'Failed to fetch availability' },
      { status: 200 }
    )
  }
}

/**
 * POST - Set provider availability
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, dayOfWeek, startTime, endTime, isRecurring, skipCalComSync } = body

    if (!providerId || dayOfWeek === undefined || !startTime || !endTime) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()
    await db.query('SELECT 1') // Test connection

    // Get provider's Cal.com credentials (OAuth or API key)
    const credentials = await getCalComCredentials(providerId)
    const calComUsername = credentials.username
    const authToken = credentials.accessToken || credentials.apiKey

    // Convert time strings to TIME format if needed
    const startTimeFormatted = startTime.includes(':') ? startTime : `${startTime}:00`
    const endTimeFormatted = endTime.includes(':') ? endTime : `${endTime}:00`

    // Insert or update availability in database
    const insertQuery = `
      INSERT INTO provider_availability (provider_id, day_of_week, start_time, end_time, is_recurring, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (provider_id, day_of_week, start_time, end_time) 
      DO UPDATE SET
        is_recurring = EXCLUDED.is_recurring,
        updated_at = NOW()
      RETURNING id, day_of_week as "dayOfWeek", start_time as "startTime", end_time as "endTime", is_recurring as "isRecurring"
    `

    const result = await withTimeout(
      db.query(insertQuery, [
        providerId,
        dayOfWeek,
        startTimeFormatted,
        endTimeFormatted,
        isRecurring ?? true,
      ]),
      5000,
      'SET_AVAILABILITY'
    )

    // Sync to Cal.com if auth token is configured (skip if flag is set)
    const hasAuthToken = !!authToken

    if (!skipCalComSync && hasAuthToken) {
      try {
        // Get user's schedules from Cal.com
        let scheduleId: number | null = null

        // Try to get all schedules (API returns schedules for authenticated user)
        const schedulesResponse = await fetch(`https://api.cal.com/v2/schedules`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            'cal-api-version': '2024-06-11',
          },
        })

        if (schedulesResponse.ok) {
          const schedulesData = await schedulesResponse.json()
          const schedules =
            schedulesData.schedules ||
            schedulesData.data ||
            (Array.isArray(schedulesData) ? schedulesData : [])

          if (Array.isArray(schedules) && schedules.length > 0) {
            // Find default schedule or use first one
            const defaultSchedule =
              schedules.find((s: CalComSchedule) => s.isDefault === true) || schedules[0]
            scheduleId = defaultSchedule?.id || defaultSchedule?.scheduleId
          }
        }

        // If no schedule found, try getting user info (username-based fallback)
        if (!scheduleId && calComUsername) {
          const userResponse = await fetch(`https://api.cal.com/v1/users/${calComUsername}`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${authToken}`,
              'Content-Type': 'application/json',
              'cal-api-version': '2024-08-13',
            },
          })

          if (userResponse.ok) {
            const userData = await userResponse.json()
            const user = userData.user || userData
            scheduleId = user.defaultScheduleId || user.scheduleId
          }
        }

        // If still no schedule, skip Cal.com sync (user needs to create schedule in Cal.com first)
        if (!scheduleId) {
          const label = calComUsername
            ? `Cal.com user: ${calComUsername}`
            : `provider: ${providerId}`
          console.warn(
            `No schedule found for ${label}. Skipping Cal.com sync. User should create a schedule in Cal.com first.`
          )
          // Don't throw error - just skip sync
          return NextResponse.json(
            {
              success: true,
              availability: result.rows[0],
              warning: 'Cal.com sync skipped - no schedule found',
            },
            { status: 200 }
          )
        }

        if (scheduleId) {
          // Get current availability from database for this provider
          const allAvailabilityQuery = `
            SELECT day_of_week, start_time, end_time
            FROM provider_availability
            WHERE provider_id = $1
            ORDER BY day_of_week, start_time
          `
          const allAvailabilityResult = await db.query(allAvailabilityQuery, [providerId])

          // Build availability array for Cal.com
          // Group by day and create time ranges
          const availabilityByDay: Record<number, Array<{ start: string; end: string }>> = {}

          for (const avail of allAvailabilityResult.rows) {
            const day = avail.day_of_week
            if (!availabilityByDay[day]) {
              availabilityByDay[day] = []
            }
            availabilityByDay[day].push({
              start: avail.start_time.substring(0, 5), // HH:mm format
              end: avail.end_time.substring(0, 5), // HH:mm format
            })
          }

          // Convert to Cal.com format: array of { days: number[], startTime: string, endTime: string }
          const calComAvailability: Array<{ days: number[]; startTime: string; endTime: string }> =
            []

          // Group consecutive days with same time slots
          const timeSlotMap: Record<string, number[]> = {} // "HH:mm-HH:mm" -> [days]

          for (const [day, timeRanges] of Object.entries(availabilityByDay)) {
            for (const range of timeRanges) {
              const key = `${range.start}-${range.end}`
              if (!timeSlotMap[key]) {
                timeSlotMap[key] = []
              }
              timeSlotMap[key].push(parseInt(day))
            }
          }

          // Convert to Cal.com format
          for (const [timeRange, days] of Object.entries(timeSlotMap)) {
            const [startTime, endTime] = timeRange.split('-')
            calComAvailability.push({
              days: days.sort((a, b) => a - b),
              startTime,
              endTime,
            })
          }

          // Get existing schedule to preserve other settings (like dateOverrides)
          const getScheduleResponse = await fetch(
            `https://api.cal.com/v2/schedules/${scheduleId}`,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json',
                'cal-api-version': '2024-06-11',
              },
            }
          )

          let existingDateOverrides: DateOverride[] = []
          if (getScheduleResponse.ok) {
            const scheduleData = await getScheduleResponse.json()
            const schedule = scheduleData.schedule || scheduleData
            existingDateOverrides = schedule.dateOverrides || []
          }

          // Update schedule with new availability
          const updateScheduleResponse = await fetch(
            `https://api.cal.com/v2/schedules/${scheduleId}`,
            {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json',
                'cal-api-version': '2024-06-11',
              },
              body: JSON.stringify({
                availability: calComAvailability.length > 0 ? calComAvailability : undefined,
                dateOverrides: existingDateOverrides, // Preserve existing date overrides
              }),
            }
          )

          if (!updateScheduleResponse.ok) {
            const errorText = await updateScheduleResponse.text()
            console.warn(`Failed to sync availability to Cal.com:`, errorText)
            // Continue - database is already updated
          } else {
            console.log(
              `Availability synced to Cal.com for provider ${calComUsername || providerId}, schedule ${scheduleId}`
            )
          }
        }
      } catch (error: unknown) {
        const err = error as { message?: string }
        console.warn('Error syncing availability to Cal.com:', err?.message || error)
        // Continue - database is already updated
      }
    } else if (!hasAuthToken) {
      console.warn('Cal.com credentials not configured - skipping Cal.com sync.')
    } else if (!calComUsername) {
      console.warn('Cal.com username not configured for provider - skipping Cal.com sync')
    }

    return NextResponse.json({ success: true, availability: result.rows[0] }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string }
    console.error('Error setting availability:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to set availability' },
      { status: 500 }
    )
  }
}

/**
 * DELETE - Remove provider availability
 */
export async function DELETE(request: NextRequest) {
  const url = new URL(request.url)
  const id = url.searchParams.get('id')
  const providerId = url.searchParams.get('providerId')

  if (!id || !providerId) {
    return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const db = getPool()
    await db.query('SELECT 1') // Test connection

    // Get availability details before deleting (for Cal.com sync)
    const getAvailabilityQuery = `
      SELECT day_of_week, start_time, end_time
      FROM provider_availability
      WHERE id = $1 AND provider_id = $2
    `
    const getResult = await db.query(getAvailabilityQuery, [id, providerId])

    if (getResult.rows.length === 0) {
      return NextResponse.json({ error: 'Availability not found' }, { status: 404 })
    }

    // Get provider's Cal.com credentials (OAuth or API key)
    const credentials = await getCalComCredentials(providerId)
    const calComUsername = credentials.username
    const authToken = credentials.accessToken || credentials.apiKey
    const hasAuthToken = !!authToken

    // Delete from database
    const deleteQuery = `
      DELETE FROM provider_availability
      WHERE id = $1 AND provider_id = $2
    `

    await withTimeout(db.query(deleteQuery, [id, providerId]), 5000, 'DELETE_AVAILABILITY')

    // Sync deletion to Cal.com if configured
    if (hasAuthToken) {
      try {
        // Get all schedules for the user
        const schedulesResponse = await fetch(`https://api.cal.com/v2/schedules`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            'cal-api-version': '2024-06-11',
          },
        })

        let scheduleId: number | null = null

        if (schedulesResponse.ok) {
          const schedulesData = await schedulesResponse.json()
          const schedules = schedulesData.schedules || schedulesData.data || []
          const defaultSchedule =
            schedules.find((s: CalComSchedule) => s.isDefault === true) || schedules[0]
          scheduleId = defaultSchedule?.id
        }

        if (!scheduleId && calComUsername) {
          const userResponse = await fetch(`https://api.cal.com/v1/users/${calComUsername}`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${authToken}`,
              'Content-Type': 'application/json',
              'cal-api-version': '2024-08-13',
            },
          })

          if (userResponse.ok) {
            const userData = await userResponse.json()
            const user = userData.user || userData
            scheduleId = user.defaultScheduleId || user.scheduleId
          }
        }

        if (scheduleId) {
          // Get current availability from database (after deletion)
          const allAvailabilityQuery = `
            SELECT day_of_week, start_time, end_time
            FROM provider_availability
            WHERE provider_id = $1
            ORDER BY day_of_week, start_time
          `
          const allAvailabilityResult = await db.query(allAvailabilityQuery, [providerId])

          // Build availability array for Cal.com (same logic as POST)
          const availabilityByDay: Record<number, Array<{ start: string; end: string }>> = {}

          for (const avail of allAvailabilityResult.rows) {
            const day = avail.day_of_week
            if (!availabilityByDay[day]) {
              availabilityByDay[day] = []
            }
            availabilityByDay[day].push({
              start: avail.start_time.substring(0, 5),
              end: avail.end_time.substring(0, 5),
            })
          }

          const timeSlotMap: Record<string, number[]> = {}

          for (const [day, timeRanges] of Object.entries(availabilityByDay)) {
            for (const range of timeRanges) {
              const key = `${range.start}-${range.end}`
              if (!timeSlotMap[key]) {
                timeSlotMap[key] = []
              }
              timeSlotMap[key].push(parseInt(day))
            }
          }

          const calComAvailability: Array<{ days: number[]; startTime: string; endTime: string }> =
            []

          for (const [timeRange, days] of Object.entries(timeSlotMap)) {
            const [startTime, endTime] = timeRange.split('-')
            calComAvailability.push({
              days: days.sort((a, b) => a - b),
              startTime,
              endTime,
            })
          }

          // Get existing schedule to preserve dateOverrides
          const getScheduleResponse = await fetch(
            `https://api.cal.com/v2/schedules/${scheduleId}`,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json',
                'cal-api-version': '2024-06-11',
              },
            }
          )

          let existingDateOverrides: DateOverride[] = []
          if (getScheduleResponse.ok) {
            const scheduleData = await getScheduleResponse.json()
            const schedule = scheduleData.schedule || scheduleData
            existingDateOverrides = schedule.dateOverrides || []
          }

          // Update schedule with updated availability
          const updateScheduleResponse = await fetch(
            `https://api.cal.com/v2/schedules/${scheduleId}`,
            {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json',
                'cal-api-version': '2024-06-11',
              },
              body: JSON.stringify({
                availability: calComAvailability.length > 0 ? calComAvailability : [],
                dateOverrides: existingDateOverrides,
              }),
            }
          )

          if (!updateScheduleResponse.ok) {
            const errorText = await updateScheduleResponse.text()
            console.warn(`Failed to sync availability deletion to Cal.com:`, errorText)
          } else {
            console.log(
              `Availability deletion synced to Cal.com for provider ${calComUsername || providerId}`
            )
          }
        } else {
          const label = calComUsername
            ? `Cal.com user: ${calComUsername}`
            : `provider: ${providerId}`
          console.warn(`No schedule found for ${label}. Skipping Cal.com deletion sync.`)
        }
      } catch (error: unknown) {
        const err = error as { message?: string }
        console.warn('Error syncing availability deletion to Cal.com:', err?.message || error)
        // Continue - database is already updated
      }
    } else {
      console.warn('Cal.com credentials not configured - skipping availability deletion sync.')
    }

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string }
    console.error('Error deleting availability:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to delete availability' },
      { status: 500 }
    )
  }
}
