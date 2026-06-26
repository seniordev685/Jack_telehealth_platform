import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { getCalComCredentials } from '@/lib/calcom/auth'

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
 * POST - Sync all provider availability to Cal.com
 * This endpoint syncs all availability from the database to Cal.com in one operation
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, timezone } = body

    if (!providerId) {
      return NextResponse.json({ error: 'Missing providerId' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()
    await db.query('SELECT 1') // Test connection

    // Get provider's Cal.com credentials (OAuth or API key)
    const credentials = await getCalComCredentials(providerId)
    const calComUsername = credentials.username
    const apiKey = credentials.apiKey
    const authToken = credentials.accessToken || credentials.apiKey
    const hasApiKey = !!apiKey
    const hasAuthToken = !!authToken

    if (!hasAuthToken) {
      console.error('Cal.com sync failed - missing configuration:', {
        hasCalComUsername: !!calComUsername,
        hasApiKey: !!apiKey,
        hasOAuthToken: !!credentials.accessToken,
        apiKeyPrefix: apiKey ? apiKey.substring(0, 10) + '...' : 'not set',
        note: 'Please connect Cal.com (OAuth) or set your API key in provider settings',
      })
      return NextResponse.json(
        {
          success: false,
          error: `Cal.com configuration missing. OAuth token: ${credentials.accessToken ? 'set' : 'missing'}, API Key: ${apiKey ? 'set' : 'missing'}. Please connect Cal.com or set an API key.`,
        },
        { status: 400 }
      )
    }

    // Get all availability from database for this provider
    const allAvailabilityQuery = `
      SELECT day_of_week, start_time, end_time
      FROM provider_availability
      WHERE provider_id = $1
      ORDER BY day_of_week, start_time
    `
    const allAvailabilityResult = await db.query(allAvailabilityQuery, [providerId])

    // Build availability array for Cal.com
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

    // Convert to Cal.com format: group by time slots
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

    // Map numeric day to Cal.com day name (v2 API requires string day names)
    const dayMap: Record<number, string> = {
      0: 'Sunday',
      1: 'Monday',
      2: 'Tuesday',
      3: 'Wednesday',
      4: 'Thursday',
      5: 'Friday',
      6: 'Saturday',
    }

    const calComAvailability: Array<{ days: string[]; startTime: string; endTime: string }> = []

    for (const [timeRange, days] of Object.entries(timeSlotMap)) {
      const [startTime, endTime] = timeRange.split('-')
      calComAvailability.push({
        days: days.sort((a, b) => a - b).map(day => dayMap[day]), // Convert numbers to day names
        startTime,
        endTime,
      })
    }

    // Get user's schedule from Cal.com
    // Cal.com API: We need to find the schedule ID using available endpoints
    let scheduleId: number | null = null

    // Approach 1: Try GET /v2/schedules (returns schedules for authenticated user)
    if (!scheduleId) {
      console.log(`Trying v2/schedules endpoint...`)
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
        console.log(`Schedules response:`, JSON.stringify(schedulesData).substring(0, 500))

        const schedules =
          schedulesData.schedules ||
          schedulesData.data ||
          (Array.isArray(schedulesData) ? schedulesData : [])

        interface CalComSchedule {
          id?: number | string
          scheduleId?: number | string
          isDefault?: boolean
        }
        if (Array.isArray(schedules) && schedules.length > 0) {
          const defaultSchedule =
            (schedules as CalComSchedule[]).find(s => s.isDefault === true) || schedules[0]
          scheduleId = defaultSchedule?.id || defaultSchedule?.scheduleId
          console.log(`Found schedule from schedules endpoint:`, scheduleId)
        }
      } else {
        const errorText = await schedulesResponse.text()
        console.warn(
          `Failed to get schedules from Cal.com (status ${schedulesResponse.status}):`,
          errorText
        )
      }
    }

    // Approach 2: Get event types (API key only; v1 requires apiKey + username)
    if (!scheduleId && hasApiKey && calComUsername) {
      console.log(`Attempting to get schedule from event types for Cal.com user: ${calComUsername}`)
      const eventTypesResponse = await fetch(
        `https://api.cal.com/v1/event-types?apiKey=${encodeURIComponent(apiKey)}&username=${calComUsername}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'cal-api-version': '2024-08-13',
          },
        }
      )

      if (eventTypesResponse.ok) {
        const eventTypesData = await eventTypesResponse.json()
        console.log(
          `Event types response for ${calComUsername}:`,
          JSON.stringify(eventTypesData).substring(0, 500)
        )

        const eventTypes =
          eventTypesData.event_types ||
          eventTypesData.data ||
          (Array.isArray(eventTypesData) ? eventTypesData : [])

        if (Array.isArray(eventTypes) && eventTypes.length > 0) {
          // Get schedule ID from first event type
          const firstEventType = eventTypes[0]
          scheduleId =
            firstEventType.scheduleId || firstEventType.schedule?.id || firstEventType.scheduleId

          // Also check if schedule is nested
          if (!scheduleId && firstEventType.schedule) {
            scheduleId = firstEventType.schedule.id || firstEventType.schedule.scheduleId
          }

          console.log(`Found schedule from event types for ${calComUsername}:`, scheduleId, {
            eventType: firstEventType,
          })
        } else {
          console.warn(`No event types found for ${calComUsername}`)
        }
      } else {
        const errorText = await eventTypesResponse.text()
        console.warn(
          `Failed to get event types from Cal.com (status ${eventTypesResponse.status}):`,
          errorText
        )
      }
    }

    // If still no schedule, create a default schedule with current availability
    if (!scheduleId) {
      const scheduleTimeZone = timezone || 'America/New_York'
      const createPayload = {
        name: 'Default Schedule',
        timeZone: scheduleTimeZone,
        isDefault: true,
        availability: calComAvailability.length > 0 ? calComAvailability : [],
        overrides: [],
      }

      console.log(
        `No schedule found. Creating default schedule with timezone ${scheduleTimeZone}...`
      )
      const createScheduleResponse = await fetch(`https://api.cal.com/v2/schedules`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
          'cal-api-version': '2024-06-11',
        },
        body: JSON.stringify(createPayload),
      })

      if (createScheduleResponse.ok) {
        const createScheduleData = await createScheduleResponse.json()
        const createdSchedule =
          createScheduleData.data || createScheduleData.schedule || createScheduleData
        scheduleId = createdSchedule?.id || createdSchedule?.scheduleId || null
        console.log(`Created Cal.com schedule:`, scheduleId)
      } else {
        const errorText = await createScheduleResponse.text()
        console.error(
          `Failed to create Cal.com schedule (status ${createScheduleResponse.status}):`,
          errorText
        )
      }
    }

    // If still no schedule, return error - user needs to check Cal.com permissions
    if (!scheduleId) {
      const label = calComUsername ? `Cal.com user "${calComUsername}"` : `provider ${providerId}`
      console.error(`No schedule found for ${label}`)
      return NextResponse.json(
        {
          success: false,
          error: `No schedule found for ${label}. Please ensure your Cal.com account is connected and try again.`,
        },
        { status: 400 }
      )
    }

    // Get existing schedule to preserve dateOverrides, timezone, and name
    const getScheduleResponse = await fetch(`https://api.cal.com/v2/schedules/${scheduleId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
        'cal-api-version': '2024-06-11', // Using documented API version
      },
    })

    interface DateOverride {
      date: string
      startTime?: string
      endTime?: string
    }
    let existingDateOverrides: DateOverride[] = []
    let existingName = 'Default Schedule'
    let existingTimeZone = 'America/New_York'
    let existingIsDefault = true

    if (getScheduleResponse.ok) {
      const scheduleData = await getScheduleResponse.json()
      console.log(
        `GET schedule response for ${scheduleId}:`,
        JSON.stringify(scheduleData).substring(0, 500)
      )
      const schedule = scheduleData.data || scheduleData.schedule || scheduleData
      existingDateOverrides = schedule.dateOverrides || schedule.overrides || []
      existingName = schedule.name || 'Default Schedule'
      existingTimeZone = schedule.timeZone || 'America/New_York'
      existingIsDefault = schedule.isDefault ?? true
      console.log(`Retrieved existing schedule for ${calComUsername}:`, {
        scheduleId,
        name: existingName,
        timeZone: existingTimeZone,
      })
    } else {
      const errorText = await getScheduleResponse.text()
      console.warn(
        `Could not fetch existing schedule ${scheduleId} (status ${getScheduleResponse.status}):`,
        errorText
      )
      console.warn(`Using default values for schedule update`)
    }

    // Use provided timezone if available, otherwise use existing
    const finalTimeZone = timezone || existingTimeZone
    console.log(
      `Using timezone for Cal.com schedule: ${finalTimeZone} (provided: ${timezone}, existing: ${existingTimeZone})`
    )

    // Update schedule with new availability (Cal.com v2 uses PATCH)
    const updatePayload = {
      name: existingName,
      timeZone: finalTimeZone,
      isDefault: existingIsDefault,
      availability: calComAvailability.length > 0 ? calComAvailability : [], // Field is "availability" not "schedule"
      overrides: existingDateOverrides, // Preserve existing date overrides
    }
    console.log(
      `Updating Cal.com schedule ${scheduleId} with:`,
      JSON.stringify(updatePayload, null, 2)
    )

    const updateScheduleResponse = await fetch(`https://api.cal.com/v2/schedules/${scheduleId}`, {
      method: 'PATCH', // Must be PATCH, not PUT
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
        'cal-api-version': '2024-06-11', // Using documented API version
      },
      body: JSON.stringify(updatePayload),
    })

    if (!updateScheduleResponse.ok) {
      const errorText = await updateScheduleResponse.text()
      console.error(
        `Failed to sync availability to Cal.com (status ${updateScheduleResponse.status}):`,
        errorText
      )

      // If PATCH failed, try using the v1 availabilities endpoint as fallback (API key only)
      if (!hasApiKey || !calComUsername) {
        return NextResponse.json(
          {
            success: false,
            error: `Cal.com sync failed: ${errorText}. OAuth tokens cannot use the v1 fallback.`,
          },
          { status: 500 }
        )
      }

      console.log(`Attempting fallback to v1 availabilities endpoint...`)
      try {
        // Cal.com v1 uses a different structure: one availability rule per API call
        // We need to first get the userId from the username
        const userResponse = await fetch(
          `https://api.cal.com/v1/users?username=${calComUsername}&apiKey=${encodeURIComponent(apiKey)}`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
          }
        )

        if (!userResponse.ok) {
          throw new Error(`Failed to get user ID: ${await userResponse.text()}`)
        }

        const userData = await userResponse.json()
        const userId = userData.user?.id || userData.id

        if (!userId) {
          throw new Error(`Could not find user ID for ${calComUsername}`)
        }

        console.log(
          `Found user ID ${userId} for ${calComUsername}, updating availabilities via v1 API`
        )

        // Create availability entries using v1 endpoint
        // Note: This is a simplified approach - v1 has limitations
        for (const avail of calComAvailability) {
          for (const day of avail.days) {
            const v1Payload = {
              scheduleId: scheduleId,
              days: [day],
              startTime: avail.startTime,
              endTime: avail.endTime,
            }

            const v1Response = await fetch(
              `https://api.cal.com/v1/availabilities?apiKey=${encodeURIComponent(apiKey)}`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(v1Payload),
              }
            )

            if (!v1Response.ok) {
              console.warn(
                `Failed to create v1 availability for day ${day}:`,
                await v1Response.text()
              )
            }
          }
        }

        console.log(`Availability synced via v1 fallback for ${calComUsername}`)
        return NextResponse.json(
          {
            success: true,
            message: 'Availability synced to Cal.com successfully (via v1 fallback)',
            scheduleId,
            availability: calComAvailability,
          },
          { status: 200 }
        )
      } catch (fallbackError: unknown) {
        const err = fallbackError instanceof Error ? fallbackError : { message: 'Unknown error' }
        console.error(`Fallback to v1 also failed:`, err.message)
        return NextResponse.json(
          {
            success: false,
            error: `Cal.com sync failed: ${errorText}. V1 fallback also failed: ${err.message}`,
          },
          { status: 500 }
        )
      }
    }

    const updateResult = await updateScheduleResponse.json()
    console.log(
      `Availability synced to Cal.com for provider ${calComUsername}, schedule ${scheduleId}:`,
      updateResult
    )

    return NextResponse.json(
      {
        success: true,
        message: 'Availability synced to Cal.com successfully',
        scheduleId,
        availability: calComAvailability,
      },
      { status: 200 }
    )
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error', stack: undefined }
    console.error('Error syncing availability to Cal.com:', {
      message: err.message,
      stack: err.stack,
    })
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to sync availability to Cal.com' },
      { status: 500 }
    )
  }
}
