import { NextRequest, NextResponse } from 'next/server'
import { getFreshCalComCredentials, refreshCalComToken } from '@/lib/calcom/auth'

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
  const payloadObj = payload as Record<string, unknown>
  if (Array.isArray(payloadObj.event_types)) return payloadObj.event_types
  if (Array.isArray(payloadObj.eventTypes)) return payloadObj.eventTypes
  if (Array.isArray(payloadObj.data)) return payloadObj.data
  const data = payloadObj.data as Record<string, unknown> | undefined
  if (data && Array.isArray(data.event_types)) return data.event_types
  if (data && Array.isArray(data.eventTypes)) return data.eventTypes
  return []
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

/**
 * Configures Cal.com event types to use Jack Teletherapy meeting links
 * instead of Cal.com's built-in video solution
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, calComUsername: bodyUsername, calComApiKey: bodyApiKey } = body

    const meetingLink = resolveMeetingLink()
    const useMeetingLink = isPublicUrl(meetingLink)

    let credentials = null
    if (providerId) {
      try {
        credentials = await getFreshCalComCredentials(providerId)
      } catch (error: unknown) {
        const err = error instanceof Error ? error : { message: 'Unknown error' }
        console.warn('[Cal.com Configure] Failed to load credentials from database:', err.message)
      }
    }

    const calComUsername = bodyUsername || credentials?.username || null
    const accessToken = credentials?.accessToken || null
    const apiKey =
      bodyApiKey && bodyApiKey !== 'oauth_connected' ? bodyApiKey : credentials?.apiKey || null
    let authToken = accessToken || apiKey
    const isOAuth = !!accessToken

    if (!authToken) {
      return NextResponse.json(
        { error: 'Missing Cal.com credentials. Connect Cal.com (OAuth) or provide an API key.' },
        { status: 400 }
      )
    }

    console.log(`[Cal.com Configure] Configuring event types`, {
      providerId,
      hasUsername: !!calComUsername,
      isOAuth,
      meetingLink,
    })

    if (!useMeetingLink) {
      console.warn('[Cal.com Configure] Meeting link is not public; skipping link update.', {
        meetingLink,
      })
    }

    // 1. Fetch all event types for this user
    const fetchWithRetry = async (url: string, init: RequestInit) => {
      const response = await fetch(url, init)
      if (!isOAuth || response.status !== 401 || !providerId) return response

      try {
        await refreshCalComToken(providerId)
        credentials = await getFreshCalComCredentials(providerId)
        authToken = credentials?.accessToken || credentials?.apiKey || null
      } catch (_error) {
        return response
      }

      if (!authToken) return response

      return fetch(url, {
        ...init,
        headers: {
          ...(init.headers || {}),
          Authorization: `Bearer ${authToken}`,
        },
      })
    }

    const eventTypesResponse = isOAuth
      ? await fetchWithRetry('https://api.cal.com/v2/event-types', {
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            'cal-api-version': '2024-06-14',
          },
        })
      : await fetch(
          `https://api.cal.com/v1/event-types?apiKey=${encodeURIComponent(apiKey || '')}${
            calComUsername ? `&username=${encodeURIComponent(calComUsername)}` : ''
          }`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
          }
        )

    if (!eventTypesResponse.ok) {
      const error = await eventTypesResponse.text()
      console.error('Error fetching Cal.com event types:', error)
      return NextResponse.json(
        {
          error: 'Failed to fetch Cal.com event types',
          details: error,
        },
        { status: eventTypesResponse.status }
      )
    }

    const eventTypesData = await eventTypesResponse.json()
    const eventTypes = normalizeEventTypes(eventTypesData)
    const managedEventTypes = eventTypes.filter((eventType): eventType is EventType =>
      isManagedEventType(eventType)
    )

    console.log(`[Cal.com Configure] Found ${eventTypes.length} event types`)

    if (managedEventTypes.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No Jack Teletherapy event types found to configure',
        updatedCount: 0,
      })
    }

    // 2. Update Jack Teletherapy event types to use Jack meeting links
    const updateResults = []

    const locationPayload = isOAuth
      ? {
          type: 'link',
          link: meetingLink,
          public: true,
        }
      : {
          type: 'link',
          link: meetingLink,
          displayLocationPublicly: true,
        }

    for (const eventType of managedEventTypes) {
      try {
        if (!useMeetingLink) {
          updateResults.push({
            id: eventType.id,
            title: eventType.title,
            success: true,
          })
          continue
        }

        const updateResponse = isOAuth
          ? await fetchWithRetry(`https://api.cal.com/v2/event-types/${eventType.id}`, {
              method: 'PATCH',
              headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json',
                'cal-api-version': '2024-06-14',
              },
              body: JSON.stringify({
                locations: [locationPayload],
              }),
            })
          : await fetch(
              `https://api.cal.com/v1/event-types/${eventType.id}?apiKey=${encodeURIComponent(apiKey || '')}`,
              {
                method: 'PATCH',
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  locations: [locationPayload],
                }),
              }
            )

        if (updateResponse.ok) {
          console.log(`✅ Updated event type: ${eventType.title} (ID: ${eventType.id})`)
          updateResults.push({
            id: eventType.id,
            title: eventType.title,
            success: true,
          })
        } else {
          const error = await updateResponse.text()
          console.error(`❌ Failed to update event type ${eventType.id}:`, error)
          updateResults.push({
            id: eventType.id,
            title: eventType.title,
            success: false,
            error,
          })
        }
      } catch (error: unknown) {
        const err = error instanceof Error ? error : { message: 'Unknown error' }
        console.error(`Error updating event type ${eventType.id}:`, err)
        updateResults.push({
          id: eventType.id,
          title: eventType.title,
          success: false,
          error: err.message,
        })
      }
    }

    const successCount = updateResults.filter(r => r.success).length
    const failCount = updateResults.filter(r => !r.success).length

    return NextResponse.json({
      success: failCount === 0,
      message: `Updated ${successCount} event types successfully${
        failCount > 0 ? `, ${failCount} failed` : ''
      }`,
      updatedCount: successCount,
      failedCount: failCount,
      results: updateResults,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error configuring Cal.com:', err)
    return NextResponse.json(
      {
        error: 'Failed to configure Cal.com integration',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
