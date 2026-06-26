import { NextRequest, NextResponse } from 'next/server'
import { getFreshCalComCredentials, refreshCalComToken } from '@/lib/calcom/auth'

function normalizeDurations(input: unknown): number[] {
  const values = Array.isArray(input) ? input : input ? [input] : []
  const parsed = values
    .map(value =>
      typeof value === 'string' ? parseInt(value, 10) : typeof value === 'number' ? value : NaN
    )
    .filter(value => Number.isFinite(value))
    .map(value => Math.max(1, Math.round(value as number)))

  return Array.from(new Set(parsed)).sort((a, b) => a - b)
}

interface EventTypePayload {
  event_types?: unknown[]
  eventTypes?: unknown[]
  data?:
    | {
        event_types?: unknown[]
        eventTypes?: unknown[]
      }
    | unknown[]
}
function normalizeEventTypes(payload: unknown): unknown[] {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (typeof payload !== 'object' || payload === null) return []
  const payloadObj = payload as Record<string, unknown>
  if ('event_types' in payloadObj && Array.isArray(payloadObj.event_types)) {
    return payloadObj.event_types
  }
  if ('eventTypes' in payloadObj && Array.isArray(payloadObj.eventTypes)) {
    return payloadObj.eventTypes
  }
  if ('data' in payloadObj) {
    const data = payloadObj.data
    if (Array.isArray(data)) {
      return data
    }
    if (data && typeof data === 'object' && data !== null) {
      const dataObj = data as Record<string, unknown>
      if ('event_types' in dataObj && Array.isArray(dataObj.event_types)) {
        return dataObj.event_types
      }
      if ('eventTypes' in dataObj && Array.isArray(dataObj.eventTypes)) {
        return dataObj.eventTypes
      }
    }
  }
  return []
}

function resolveMeetingLink() {
  const override = process.env.CALCOM_MEETING_LINK
  if (override && override.trim()) return override.trim()

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  return new URL('/dashboard/provider/sessions', appUrl).toString()
}

function isPublicUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return false
    const hostname = url.hostname.toLowerCase()
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0') return false
    return true
  } catch {
    return false
  }
}

function getSlugBase(slug: string) {
  return slug.replace(/-\d+$/, '')
}

interface EventType {
  slug?: string
  [key: string]: unknown
}
function isManagedEventType(eventType: unknown): boolean {
  const eventTypeObj = eventType as { slug?: string } | null | undefined
  const slug = String(eventTypeObj?.slug || '').toLowerCase()
  const baseSlug = getSlugBase(slug)
  return /^\d+min$/.test(baseSlug)
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, durations, timeZone } = body

    if (!providerId) {
      return NextResponse.json({ error: 'Missing providerId' }, { status: 400 })
    }

    const normalizedDurations = normalizeDurations(durations)
    if (normalizedDurations.length === 0) {
      return NextResponse.json({ error: 'No valid durations provided' }, { status: 400 })
    }

    let credentials = await getFreshCalComCredentials(providerId)
    let authToken = credentials.accessToken || credentials.apiKey

    if (!authToken) {
      return NextResponse.json(
        { error: 'Missing Cal.com credentials. Connect Cal.com to continue.' },
        { status: 400 }
      )
    }

    const scheduleTimeZone =
      typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'America/New_York'
    const meetingLink = resolveMeetingLink()
    const useMeetingLink = isPublicUrl(meetingLink)

    if (!useMeetingLink) {
      console.warn(
        '[Cal.com Event Types] Meeting link is not public; creating event types without custom link.',
        {
          meetingLink,
        }
      )
    }

    const buildScheduleHeaders = (token: string) => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'cal-api-version': '2024-06-11',
    })

    const buildEventTypeHeaders = (token: string) => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'cal-api-version': '2024-06-14',
    })

    const fetchWithRetry = async (
      url: string,
      init: RequestInit,
      headerBuilder: (token: string) => Record<string, string>
    ) => {
      const response = await fetch(url, { ...init, headers: headerBuilder(authToken as string) })
      if (response.status !== 401 || !credentials.isOAuth) {
        return response
      }

      try {
        await refreshCalComToken(providerId)
        credentials = await getFreshCalComCredentials(providerId)
        authToken = credentials.accessToken || credentials.apiKey
      } catch (_error) {
        return response
      }

      if (!authToken) {
        return response
      }

      return fetch(url, { ...init, headers: headerBuilder(authToken) })
    }

    let scheduleId: number | null = null

    const schedulesResponse = await fetchWithRetry(
      'https://api.cal.com/v2/schedules',
      { method: 'GET' },
      buildScheduleHeaders
    )

    if (schedulesResponse.ok) {
      const schedulesData = await schedulesResponse.json()
      const schedules =
        schedulesData.schedules ||
        schedulesData.data ||
        (Array.isArray(schedulesData) ? schedulesData : [])
      if (Array.isArray(schedules) && schedules.length > 0) {
        interface Schedule {
          isDefault?: boolean
          id?: string | number
          scheduleId?: string | number
          [key: string]: unknown
        }
        const defaultSchedule =
          (schedules as Schedule[]).find(s => s.isDefault === true) || schedules[0]
        scheduleId = defaultSchedule?.id || defaultSchedule?.scheduleId || null
      }
    }

    if (!scheduleId) {
      const createScheduleResponse = await fetchWithRetry(
        'https://api.cal.com/v2/schedules',
        {
          method: 'POST',
          body: JSON.stringify({
            name: 'Default Schedule',
            timeZone: scheduleTimeZone,
            isDefault: true,
            overrides: [],
          }),
        },
        buildScheduleHeaders
      )

      if (createScheduleResponse.ok) {
        const createScheduleData = await createScheduleResponse.json()
        const createdSchedule =
          createScheduleData.data || createScheduleData.schedule || createScheduleData
        scheduleId = createdSchedule?.id || createdSchedule?.scheduleId || null
      } else {
        const errorText = await createScheduleResponse.text()
        return NextResponse.json(
          { error: 'Failed to create Cal.com schedule', details: errorText },
          { status: createScheduleResponse.status }
        )
      }
    }

    if (!scheduleId) {
      return NextResponse.json({ error: 'Could not resolve Cal.com schedule' }, { status: 400 })
    }

    const eventTypesResponse = await fetchWithRetry(
      'https://api.cal.com/v2/event-types',
      { method: 'GET' },
      buildEventTypeHeaders
    )

    if (!eventTypesResponse.ok) {
      const errorText = await eventTypesResponse.text()
      return NextResponse.json(
        { error: 'Failed to fetch Cal.com event types', details: errorText },
        { status: eventTypesResponse.status }
      )
    }

    const eventTypesData = await eventTypesResponse.json()
    const eventTypes = normalizeEventTypes(eventTypesData)
    const managedEventTypes = eventTypes.filter((eventType): eventType is EventType =>
      isManagedEventType(eventType)
    )
    const managedByBaseSlug = new Map<string, EventType[]>()
    for (const eventType of managedEventTypes) {
      const slug = String(eventType.slug || '').toLowerCase()
      if (!slug) continue
      const baseSlug = getSlugBase(slug)
      if (!managedByBaseSlug.has(baseSlug)) {
        managedByBaseSlug.set(baseSlug, [])
      }
      managedByBaseSlug.get(baseSlug)?.push(eventType)
    }

    const targets = normalizedDurations.map(duration => ({
      duration,
      slug: `${duration}min`,
      title: `${duration} Minute Session`,
    }))

    const results: Array<{
      duration: number
      slug: string
      action: 'create' | 'update' | 'delete'
      success: boolean
      error?: string
    }> = []

    for (const target of targets) {
      const payload = {
        title: target.title,
        lengthInMinutes: target.duration,
        scheduleId,
        ...(useMeetingLink
          ? {
              locations: [
                {
                  type: 'link',
                  link: meetingLink,
                  public: true,
                },
              ],
            }
          : {}),
      }

      const existingEventTypes = managedByBaseSlug.get(target.slug.toLowerCase()) || []

      if (existingEventTypes.length === 0) {
        const createResponse = await fetchWithRetry(
          'https://api.cal.com/v2/event-types',
          {
            method: 'POST',
            body: JSON.stringify({ ...payload, slug: target.slug }),
          },
          buildEventTypeHeaders
        )

        if (createResponse.ok) {
          results.push({
            duration: target.duration,
            slug: target.slug,
            action: 'create',
            success: true,
          })
        } else {
          const errorText = await createResponse.text()
          console.error('[Cal.com Event Types] Create failed:', errorText)
          results.push({
            duration: target.duration,
            slug: target.slug,
            action: 'create',
            success: false,
            error: errorText,
          })
        }
        continue
      }

      for (const existingEventType of existingEventTypes) {
        const updateResponse = await fetchWithRetry(
          `https://api.cal.com/v2/event-types/${existingEventType.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
          buildEventTypeHeaders
        )

        if (updateResponse.ok) {
          results.push({
            duration: target.duration,
            slug: target.slug,
            action: 'update',
            success: true,
          })
        } else {
          const errorText = await updateResponse.text()
          console.error('[Cal.com Event Types] Update failed:', errorText)
          results.push({
            duration: target.duration,
            slug: target.slug,
            action: 'update',
            success: false,
            error: errorText,
          })
        }
      }
    }

    const selectedSlugs = new Set(targets.map(target => target.slug.toLowerCase()))
    for (const [baseSlug, eventTypeList] of managedByBaseSlug.entries()) {
      if (selectedSlugs.has(baseSlug)) continue
      for (const eventType of eventTypeList) {
        const deleteResponse = await fetchWithRetry(
          `https://api.cal.com/v2/event-types/${eventType.id}`,
          { method: 'DELETE' },
          buildEventTypeHeaders
        )

        results.push({
          duration: parseInt(baseSlug.replace('min', ''), 10) || 0,
          slug: baseSlug,
          action: 'delete',
          success: deleteResponse.ok,
          error: deleteResponse.ok ? undefined : await deleteResponse.text(),
        })
      }
    }

    const createdCount = results.filter(r => r.success && r.action === 'create').length
    const updatedCount = results.filter(r => r.success && r.action === 'update').length
    const deletedCount = results.filter(r => r.success && r.action === 'delete').length
    const failedCount = results.filter(r => !r.success).length
    const existingCount = targets.filter(
      target => (managedByBaseSlug.get(target.slug.toLowerCase()) || []).length > 0
    ).length

    return NextResponse.json({
      success: failedCount === 0,
      createdCount,
      existingCount,
      updatedCount,
      deletedCount,
      failedCount,
      scheduleId,
      results,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating Cal.com event types:', err)
    return NextResponse.json(
      { error: 'Failed to create Cal.com event types', details: err.message },
      { status: 500 }
    )
  }
}
