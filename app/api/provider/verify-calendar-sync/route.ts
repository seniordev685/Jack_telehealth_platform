import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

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
 * GET /api/provider/verify-calendar-sync
 * Verifies if a provider has connected calendars in Cal.com
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const providerId = searchParams.get('providerId')

  console.log('[Calendar Sync Verify] Request received for provider:', providerId)

  if (!providerId) {
    return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
  }

  try {
    const db = getPool()

    console.log('[Calendar Sync Verify] Checking Cal.com connection for user:', providerId)

    // Get Cal.com connection from provider_profiles table
    const result = await db.query(
      `SELECT cal_com_user_id, cal_com_access_token 
       FROM provider_profiles 
       WHERE user_id = $1`,
      [providerId]
    )

    if (result.rows.length === 0) {
      console.log('[Calendar Sync Verify] No Cal.com connection found')
      return NextResponse.json(
        {
          error: 'No Cal.com account connected',
          hasConnectedCalendars: false,
          calendars: [],
        },
        { status: 404 }
      )
    }

    const { cal_com_access_token: accessToken, cal_com_user_id: _calComUserId } = result.rows[0]

    if (!accessToken) {
      console.log('[Calendar Sync Verify] No access token found')
      return NextResponse.json(
        {
          error: 'Cal.com access token not found',
          hasConnectedCalendars: false,
          calendars: [],
        },
        { status: 404 }
      )
    }

    // Call Cal.com API to get connected calendars
    const calcomApiUrl = process.env.CALCOM_API_URL || 'https://api.cal.com'
    const calendarResponse = await fetch(`${calcomApiUrl}/v2/calendars`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'cal-api-version': '2024-08-13',
      },
    })

    if (!calendarResponse.ok) {
      const errorData = await calendarResponse.json().catch(() => ({}))
      console.error('[Calendar Sync Verify] Cal.com API error:', errorData)
      throw new Error(errorData.message || 'Failed to fetch calendars from Cal.com')
    }

    const calendarData = await calendarResponse.json()
    console.log('[Calendar Sync Verify] Calendars response:', JSON.stringify(calendarData, null, 2))

    // Cal.com v2 API returns calendars in data.connectedCalendars
    const connectedCalendars = calendarData.data?.connectedCalendars || []

    interface ConnectedCalendar {
      calendars?: Array<{
        credentialId?: string
        name?: string
        email?: string
        integration?: string
        externalId?: string
        isSelected?: boolean
      }>
    }
    interface Calendar {
      credentialId?: string
      name?: string
      email?: string
      integration?: string
      externalId?: string
      isSelected?: boolean
    }
    // Extract individual calendars from each connected calendar integration
    const allCalendars = (connectedCalendars as ConnectedCalendar[]).flatMap(conn => {
      return (conn.calendars || []).map((cal: Calendar) => ({
        id: cal.credentialId,
        name: cal.name || cal.email,
        integration: cal.integration,
        externalId: cal.externalId,
        isSelected: cal.isSelected,
        email: cal.email,
      }))
    })

    return NextResponse.json({
      success: true,
      hasConnectedCalendars: allCalendars.length > 0,
      calendars: allCalendars,
      message:
        allCalendars.length > 0
          ? `Successfully verified ${allCalendars.length} connected calendar(s)`
          : 'No calendars connected',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Calendar Sync Verify] Error:', err)
    return NextResponse.json(
      {
        error: 'Failed to verify calendar sync',
        details: err.message,
        hasConnectedCalendars: false,
        calendars: [],
      },
      { status: 500 }
    )
  }
}
