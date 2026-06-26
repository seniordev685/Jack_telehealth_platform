import { NextRequest, NextResponse } from 'next/server'

interface VerifyCalComRequestBody {
  calComUsername?: string
  calComApiKey?: string
}

interface VerifyCalComResponse {
  success: boolean
  checks: {
    hasUsername: boolean
    hasApiKey: boolean
    apiKeyValid: boolean
    userFound: boolean
    hasEventTypes: boolean
    hasSchedule: boolean
    hasConnectedCalendars: boolean | 'unknown'
  }
  counts: {
    eventTypes: number
    schedules: number
    connectedCalendars: number | null
  }
  schedule: {
    id: number | null
    isDefault: boolean | null
  }
  message?: string
  error?: string
  details?: string
}

function normalizeInput(value: unknown) {
  if (typeof value !== 'string') return ''
  return value.trim()
}

function getArrayLike<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[]
  return []
}

async function safeReadJson(response: Response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function safeReadText(response: Response) {
  try {
    return await response.text()
  } catch {
    return ''
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as VerifyCalComRequestBody

    const calComUsername = normalizeInput(body.calComUsername).replace(/^@/, '')
    const calComApiKey = normalizeInput(body.calComApiKey)

    if (!calComUsername || !calComApiKey) {
      const response: VerifyCalComResponse = {
        success: false,
        checks: {
          hasUsername: !!calComUsername,
          hasApiKey: !!calComApiKey,
          apiKeyValid: false,
          userFound: false,
          hasEventTypes: false,
          hasSchedule: false,
          hasConnectedCalendars: 'unknown',
        },
        counts: { eventTypes: 0, schedules: 0, connectedCalendars: null },
        schedule: { id: null, isDefault: null },
        error: 'Missing Cal.com username or API key',
      }
      return NextResponse.json(response, { status: 400 })
    }

    // Cal.com v1 API uses apiKey as query parameter, v2 uses Bearer token
    const headersV2: Record<string, string> = {
      Authorization: `Bearer ${calComApiKey}`,
      'Content-Type': 'application/json',
      'cal-api-version': '2024-08-13',
    }

    const headersV1: Record<string, string> = {
      Authorization: `Bearer ${calComApiKey}`,
      'Content-Type': 'application/json',
    }

    console.log(`[Cal.com Verify] Testing API key for username: ${calComUsername}`)

    // Try v1 event-types endpoint first (most reliable for API key validation)
    // v1 API accepts both Bearer token and apiKey query parameter
    const eventTypesUrl = `https://api.cal.com/v1/event-types?apiKey=${encodeURIComponent(calComApiKey)}`

    let eventTypesResponse: Response
    try {
      eventTypesResponse = await fetch(eventTypesUrl, {
        method: 'GET',
        headers: headersV1,
      })
      console.log(`[Cal.com Verify] Event types response: ${eventTypesResponse.status}`)
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error(`[Cal.com Verify] Event types fetch failed:`, err.message)
      const response: VerifyCalComResponse = {
        success: false,
        checks: {
          hasUsername: true,
          hasApiKey: true,
          apiKeyValid: false,
          userFound: false,
          hasEventTypes: false,
          hasSchedule: false,
          hasConnectedCalendars: 'unknown',
        },
        counts: { eventTypes: 0, schedules: 0, connectedCalendars: null },
        schedule: { id: null, isDefault: null },
        error: 'Unable to connect to Cal.com API. Please check your internet connection.',
        details: err.message,
      }
      return NextResponse.json(response, { status: 503 })
    }

    // Check if API key is valid
    if (!eventTypesResponse.ok) {
      const errorText = await safeReadText(eventTypesResponse)
      console.error(
        `[Cal.com Verify] API key validation failed: ${eventTypesResponse.status}`,
        errorText
      )

      let errorMessage = 'Cal.com API key is invalid or does not have access'
      if (eventTypesResponse.status === 401) {
        errorMessage = 'Cal.com API key is invalid. Please check your API key and try again.'
      } else if (eventTypesResponse.status === 403) {
        errorMessage =
          'Cal.com API key does not have permission to access event types. Please generate a new API key with full access.'
      } else if (eventTypesResponse.status === 404) {
        errorMessage =
          "Cal.com API endpoint not found. Please ensure you're using a valid Cal.com API key."
      }

      const response: VerifyCalComResponse = {
        success: false,
        checks: {
          hasUsername: true,
          hasApiKey: true,
          apiKeyValid: false,
          userFound: false,
          hasEventTypes: false,
          hasSchedule: false,
          hasConnectedCalendars: 'unknown',
        },
        counts: { eventTypes: 0, schedules: 0, connectedCalendars: null },
        schedule: { id: null, isDefault: null },
        error: errorMessage,
        details: errorText || `HTTP ${eventTypesResponse.status}`,
      }
      return NextResponse.json(response, { status: 401 })
    }

    console.log(`[Cal.com Verify] API key is valid, fetching additional data...`)

    // Now fetch schedules and user info (non-blocking if they fail)
    // Try multiple approaches to detect schedules since v2 may not be available
    const schedulesV2Promise = fetch(`https://api.cal.com/v2/schedules`, {
      method: 'GET',
      headers: headersV2,
    }).catch(() => null)

    const availabilitiesV1Promise = fetch(
      `https://api.cal.com/v1/availabilities?apiKey=${encodeURIComponent(calComApiKey)}`,
      {
        method: 'GET',
        headers: headersV1,
      }
    ).catch(() => null)

    const userPromise = fetch(
      `https://api.cal.com/v1/users?username=${encodeURIComponent(calComUsername)}&apiKey=${encodeURIComponent(calComApiKey)}`,
      {
        method: 'GET',
        headers: headersV1,
      }
    ).catch(() => null)

    // Optional: try to detect connected calendars (try both v2 and v1 endpoints)
    const calendarsV2Promise = fetch(`https://api.cal.com/v2/calendars`, {
      method: 'GET',
      headers: headersV2,
    }).catch(() => null)

    const selectedCalendarsV1Promise = fetch(
      `https://api.cal.com/v1/selected-calendars?apiKey=${encodeURIComponent(calComApiKey)}`,
      {
        method: 'GET',
        headers: headersV1,
      }
    ).catch(() => null)

    const [
      schedulesV2Response,
      availabilitiesV1Response,
      userResponse,
      calendarsV2Response,
      selectedCalendarsV1Response,
    ] = await Promise.all([
      schedulesV2Promise,
      availabilitiesV1Promise,
      userPromise,
      calendarsV2Promise,
      selectedCalendarsV1Promise,
    ])

    console.log(
      `[Cal.com Verify] Schedules v2: ${schedulesV2Response?.ok ? 'OK' : 'Failed'}, Availabilities v1: ${availabilitiesV1Response?.ok ? 'OK' : 'Failed'}, User: ${userResponse?.ok ? 'OK' : 'Failed'}, Calendars v2: ${calendarsV2Response?.ok ? 'OK' : 'Not available'}, Selected Calendars v1: ${selectedCalendarsV1Response?.ok ? 'OK' : 'Not available'}`
    )

    // Parse event types (we already validated this succeeded)
    let eventTypesCount = 0
    const eventTypesJson = await safeReadJson(eventTypesResponse)
    const eventTypes = getArrayLike(
      eventTypesJson?.event_types || eventTypesJson?.data || eventTypesJson
    )
    eventTypesCount = eventTypes.length
    console.log(`[Cal.com Verify] Found ${eventTypesCount} event types`)

    // Parse schedules - try v2 first, then v1 availabilities
    let schedulesCount = 0
    let scheduleId: number | null = null
    let scheduleIsDefault: boolean | null = null
    let hasScheduleConfigured = false

    // Try v2 schedules endpoint
    if (schedulesV2Response && schedulesV2Response.ok) {
      const schedulesJson = await safeReadJson(schedulesV2Response)
      const schedules = getArrayLike(
        schedulesJson?.schedules || schedulesJson?.data || schedulesJson
      )
      schedulesCount = schedules.length

      if (schedulesCount > 0) {
        interface CalComSchedule {
          id?: number
          isDefault?: boolean
        }
        const typedSchedules = schedules as CalComSchedule[]
        const defaultSchedule =
          typedSchedules.find((s: CalComSchedule) => s?.isDefault === true) || typedSchedules[0]
        scheduleId =
          defaultSchedule && typeof defaultSchedule.id === 'number' ? defaultSchedule.id : null
        scheduleIsDefault = defaultSchedule?.isDefault ?? null
        hasScheduleConfigured = true
      }
      console.log(`[Cal.com Verify] Found ${schedulesCount} schedules via v2 API`)
    }
    // Try v1 availabilities endpoint as fallback
    else if (availabilitiesV1Response && availabilitiesV1Response.ok) {
      const availabilitiesJson = await safeReadJson(availabilitiesV1Response)
      const availabilities = getArrayLike(
        availabilitiesJson?.availabilities || availabilitiesJson?.data || availabilitiesJson
      )

      if (availabilities.length > 0) {
        schedulesCount = availabilities.length
        hasScheduleConfigured = true
        console.log(`[Cal.com Verify] Found ${schedulesCount} availabilities via v1 API`)
      } else {
        console.log(`[Cal.com Verify] v1 availabilities returned but empty`)
      }
    }
    // Final fallback: if event types exist, they must have a schedule (Cal.com requires it)
    else {
      console.log(`[Cal.com Verify] Could not fetch schedules via API (may not have access)`)

      // If event types exist, infer that a schedule must be configured
      // (Cal.com doesn't allow creating event types without availability)
      if (eventTypesCount > 0) {
        console.log(
          `[Cal.com Verify] Inferring schedule exists based on ${eventTypesCount} event types (Cal.com requires availability for event types)`
        )
        hasScheduleConfigured = true
        schedulesCount = 1 // Indicate at least 1 schedule exists (even if we can't count exactly)
      } else {
        console.log(`[Cal.com Verify] No event types found, cannot infer schedule`)
      }
    }

    // Parse user existence
    let userFound = false
    if (userResponse && userResponse.ok) {
      const userJson = await safeReadJson(userResponse)
      const user = userJson?.user || userJson?.data || userJson
      userFound = !!user
      console.log(`[Cal.com Verify] User found: ${userFound}`)
    }

    // Parse connected calendars (best-effort) - try both v2 and v1 endpoints
    let connectedCalendarsCount: number | null = null
    let hasConnectedCalendars: boolean | 'unknown' = 'unknown'
    interface Calendar {
      integration?: string
      type?: string
      credentialId?: string
      externalId?: string
    }
    let calendars: Calendar[] = []

    // Try v2 calendars endpoint first
    if (calendarsV2Response && calendarsV2Response.ok) {
      const calendarsJson = await safeReadJson(calendarsV2Response)
      console.log(
        `[Cal.com Verify] Raw v2 calendars response:`,
        JSON.stringify(calendarsJson).substring(0, 300)
      )

      // Cal.com v2 calendars response structure varies - try all possible locations
      if (Array.isArray(calendarsJson)) {
        calendars = calendarsJson
      } else if (calendarsJson?.calendars) {
        calendars = getArrayLike(calendarsJson.calendars)
      } else if (calendarsJson?.data?.calendars) {
        calendars = getArrayLike(calendarsJson.data.calendars)
      } else if (calendarsJson?.data) {
        calendars = getArrayLike(calendarsJson.data)
      } else if (calendarsJson?.connectedCalendars) {
        calendars = getArrayLike(calendarsJson.connectedCalendars)
      }

      if (calendars.length > 0) {
        connectedCalendarsCount = calendars.length
        hasConnectedCalendars = true
        console.log(
          `[Cal.com Verify] Found ${connectedCalendarsCount} connected calendar(s) via v2:`,
          calendars
            .map((c: Calendar) => c.integration || c.type || c.credentialId || 'unknown')
            .join(', ')
        )
      }
    }

    // Try v1 selected-calendars endpoint as fallback
    if (calendars.length === 0 && selectedCalendarsV1Response && selectedCalendarsV1Response.ok) {
      const selectedCalendarsJson = await safeReadJson(selectedCalendarsV1Response)
      console.log(
        `[Cal.com Verify] Raw v1 selected-calendars response:`,
        JSON.stringify(selectedCalendarsJson).substring(0, 300)
      )

      if (Array.isArray(selectedCalendarsJson)) {
        calendars = selectedCalendarsJson
      } else if (selectedCalendarsJson?.selected_calendars) {
        calendars = getArrayLike(selectedCalendarsJson.selected_calendars)
      } else if (selectedCalendarsJson?.data) {
        calendars = getArrayLike(selectedCalendarsJson.data)
      }

      if (calendars.length > 0) {
        connectedCalendarsCount = calendars.length
        hasConnectedCalendars = true
        console.log(
          `[Cal.com Verify] Found ${connectedCalendarsCount} connected calendar(s) via v1:`,
          calendars.map((c: Calendar) => c.integration || c.externalId || 'unknown').join(', ')
        )
      }
    }

    // Final assessment
    if (calendars.length === 0) {
      console.log(
        `[Cal.com Verify] Could not detect connected calendars via API - treating as unknown (manual confirmation will be required)`
      )
      hasConnectedCalendars = 'unknown'
    }

    const hasSchedule = hasScheduleConfigured
    const hasEventTypes = eventTypesCount > 0

    console.log(
      `[Cal.com Verify] Final validation: Event types: ${hasEventTypes} (${eventTypesCount}), Schedule: ${hasSchedule}, User: ${userFound}`
    )

    const response: VerifyCalComResponse = {
      success: true,
      checks: {
        hasUsername: true,
        hasApiKey: true,
        apiKeyValid: true,
        userFound,
        hasEventTypes,
        hasSchedule,
        hasConnectedCalendars,
      },
      counts: {
        eventTypes: eventTypesCount,
        schedules: schedulesCount,
        connectedCalendars: connectedCalendarsCount,
      },
      schedule: {
        id: scheduleId,
        isDefault: scheduleIsDefault,
      },
      message: 'Cal.com credentials verified successfully',
    }

    console.log(`[Cal.com Verify] Verification successful for ${calComUsername}`)
    return NextResponse.json(response, { status: 200 })
  } catch (error: unknown) {
    console.error(`[Cal.com Verify] Unexpected error:`, error)
    const response: VerifyCalComResponse = {
      success: false,
      checks: {
        hasUsername: false,
        hasApiKey: false,
        apiKeyValid: false,
        userFound: false,
        hasEventTypes: false,
        hasSchedule: false,
        hasConnectedCalendars: 'unknown',
      },
      counts: { eventTypes: 0, schedules: 0, connectedCalendars: null },
      schedule: { id: null, isDefault: null },
      error: 'Failed to verify Cal.com credentials',
      details: error instanceof Error ? error.message : 'Unknown error',
    }
    return NextResponse.json(response, { status: 500 })
  }
}
