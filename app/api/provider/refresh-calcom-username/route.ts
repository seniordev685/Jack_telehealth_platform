import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { refreshCalComToken } from '@/lib/calcom/auth'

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
 * POST /api/provider/refresh-calcom-username
 * Fetches the current username from Cal.com and updates it in the database
 */
export async function POST(request: NextRequest) {
  try {
    const { providerId } = await request.json()

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Get the access token and refresh token from database
    const tokenResult = await db.query(
      `SELECT cal_com_access_token, cal_com_refresh_token, cal_com_username
       FROM provider_profiles 
       WHERE provider_id = $1`,
      [providerId]
    )

    if (tokenResult.rows.length === 0) {
      return NextResponse.json({ error: 'No Cal.com connection found' }, { status: 404 })
    }

    const { cal_com_refresh_token: refreshToken, cal_com_username: oldUsername } =
      tokenResult.rows[0]

    let { cal_com_access_token: accessToken } = tokenResult.rows[0]

    if (!accessToken) {
      return NextResponse.json({ error: 'No Cal.com access token found' }, { status: 404 })
    }

    // No token expiry checks - rely on 401 handling below

    // Fetch current user info from Cal.com
    console.log(`[Refresh Cal.com Username] Fetching user info for provider: ${providerId}`)
    let userInfoResponse = await fetch('https://app.cal.com/api/auth/oauth/me', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })

    // If we get 401, try refreshing the token
    if (!userInfoResponse.ok && userInfoResponse.status === 401 && refreshToken) {
      try {
        console.log('[Refresh Cal.com Username] Got 401, attempting token refresh...')
        await refreshCalComToken(providerId)

        const retriedTokenResult = await db.query(
          `SELECT cal_com_access_token
           FROM provider_profiles 
           WHERE provider_id = $1`,
          [providerId]
        )
        if (retriedTokenResult.rows.length > 0) {
          accessToken = retriedTokenResult.rows[0].cal_com_access_token || accessToken
        }

        userInfoResponse = await fetch('https://app.cal.com/api/auth/oauth/me', {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        })
      } catch (error) {
        console.error('[Refresh Cal.com Username] Token refresh failed:', error)
        return NextResponse.json(
          {
            error: 'Cal.com connection expired',
            details: 'Please reconnect your Cal.com account in provider settings',
            needsReconnect: true,
          },
          { status: 401 }
        )
      }
    }

    if (!userInfoResponse.ok) {
      const errorText = await userInfoResponse.text()
      console.error(
        `[Refresh Cal.com Username] Failed to fetch user info: ${userInfoResponse.status}`,
        errorText
      )

      // If still unauthorized after refresh attempt, provider needs to reconnect
      if (userInfoResponse.status === 401) {
        return NextResponse.json(
          {
            error: 'Cal.com connection expired',
            details: 'Please reconnect your Cal.com account in provider settings',
            needsReconnect: true,
          },
          { status: 401 }
        )
      }

      return NextResponse.json(
        { error: 'Failed to fetch Cal.com user info', details: errorText },
        { status: userInfoResponse.status }
      )
    }

    const userInfo = await userInfoResponse.json()
    console.log(
      `[Refresh Cal.com Username] Cal.com user info response:`,
      JSON.stringify(userInfo, null, 2)
    )

    const currentUsername = userInfo.username || userInfo.user?.username || ''

    if (!currentUsername) {
      console.error(`[Refresh Cal.com Username] No username in response:`, userInfo)
      return NextResponse.json(
        { error: 'No username found in Cal.com response', response: userInfo },
        { status: 404 }
      )
    }

    console.log(`[Refresh Cal.com Username] Extracted username: ${currentUsername}`)

    // Update username in database
    await db.query(
      `UPDATE provider_profiles 
       SET cal_com_username = $1, updated_at = NOW()
       WHERE provider_id = $2`,
      [currentUsername, providerId]
    )

    console.log(
      `[Refresh Cal.com Username] Updated username for ${providerId}: ${oldUsername} → ${currentUsername}`
    )

    return NextResponse.json({
      success: true,
      oldUsername,
      newUsername: currentUsername,
      message: 'Cal.com username refreshed successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Refresh Cal.com Username] Error:', err)
    return NextResponse.json(
      {
        error: 'Failed to refresh Cal.com username',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
