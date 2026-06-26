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
 * Cal.com OAuth 2.0 callback handler
 * Exchanges authorization code for access token and stores it
 */
export async function GET(request: NextRequest) {
  const appBaseUrl = getAppBaseUrl(request)

  // This will be updated after reading state
  let redirectPath = '/onboarding/provider'

  const buildRedirect = (params: Record<string, string>) => {
    const url = new URL(redirectPath, appBaseUrl)
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
    return NextResponse.redirect(url)
  }

  try {
    const searchParams = request.nextUrl.searchParams
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    const error = searchParams.get('error')

    // Handle OAuth error from Cal.com
    if (error) {
      console.error(`[Cal.com OAuth] Error from Cal.com: ${error}`)
      const description = searchParams.get('error_description') || 'Authorization denied'
      // Redirect with error
      return buildRedirect({
        calcom_error: description,
        step: '2',
      })
    }

    // Validate required parameters
    if (!code || !state) {
      console.error('[Cal.com OAuth] Missing code or state parameter')
      return buildRedirect({
        calcom_error: 'Invalid callback parameters',
        step: '2',
      })
    }

    // Decode and validate state parameter
    let stateData: { userId: string; redirectPath?: string; timestamp: number; nonce: string }
    try {
      stateData = JSON.parse(Buffer.from(state, 'base64').toString('utf-8'))

      // Update redirect path from state
      if (stateData.redirectPath) {
        redirectPath = stateData.redirectPath
      }

      // Check if state is expired (10 minutes)
      const stateAge = Date.now() - stateData.timestamp
      if (stateAge > 10 * 60 * 1000) {
        throw new Error('State parameter expired')
      }
    } catch (err) {
      console.error('[Cal.com OAuth] Invalid state parameter:', err)
      return buildRedirect({
        calcom_error: 'Invalid state parameter',
        step: '2',
      })
    }

    const userId = stateData.userId

    // Get OAuth credentials
    const clientId = process.env.CALCOM_CLIENT_ID
    const clientSecret = process.env.CALCOM_CLIENT_SECRET
    const redirectUri =
      process.env.CALCOM_REDIRECT_URI ||
      `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/calcom/callback`

    if (!clientId || !clientSecret) {
      console.error('[Cal.com OAuth] Missing CALCOM_CLIENT_ID or CALCOM_CLIENT_SECRET')
      return buildRedirect({
        calcom_error: 'OAuth not configured',
        step: '2',
      })
    }

    // Exchange authorization code for access token
    console.log(`[Cal.com OAuth] Exchanging code for access token (user: ${userId})`)

    const tokenResponse = await fetch('https://app.cal.com/api/auth/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code: code,
        redirect_uri: redirectUri,
      }),
    })

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text()
      console.error(`[Cal.com OAuth] Token exchange failed: ${tokenResponse.status}`, errorText)
      return buildRedirect({
        calcom_error: 'Token exchange failed',
        step: '2',
      })
    }

    const tokenData = await tokenResponse.json()
    const { access_token, refresh_token } = tokenData

    if (!access_token) {
      console.error('[Cal.com OAuth] No access token in response:', tokenData)
      return buildRedirect({
        calcom_error: 'No access token received',
        step: '2',
      })
    }

    console.log(`[Cal.com OAuth] Successfully obtained tokens for user: ${userId}`)

    // Fetch Cal.com user info to get username (OAuth-specific endpoint)
    const userInfoResponse = await fetch('https://app.cal.com/api/auth/oauth/me', {
      headers: {
        Authorization: `Bearer ${access_token}`,
      },
    })

    let calComUsername = ''
    let calComUserId = ''

    if (userInfoResponse.ok) {
      const userInfo = await userInfoResponse.json()
      calComUsername = userInfo.username || userInfo.user?.username || ''
      calComUserId =
        userInfo.userId?.toString() ||
        userInfo.id?.toString() ||
        userInfo.user?.id?.toString() ||
        ''
      console.log(`[Cal.com OAuth] Retrieved user info: ${calComUsername} (ID: ${calComUserId})`)
    } else {
      console.warn('[Cal.com OAuth] Failed to fetch user info, proceeding without username')
    }

    // Store tokens in database
    if (process.env.DATABASE_URL) {
      try {
        const db = getPool()

        const upsertQuery = `
          INSERT INTO provider_profiles (
            provider_id,
            user_id,
            cal_com_access_token,
            cal_com_refresh_token,
            cal_com_username,
            cal_com_user_id,
            cal_com_connected_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
          ON CONFLICT (provider_id) DO UPDATE SET
            user_id = COALESCE(provider_profiles.user_id, EXCLUDED.user_id),
            cal_com_access_token = EXCLUDED.cal_com_access_token,
            cal_com_refresh_token = EXCLUDED.cal_com_refresh_token,
            cal_com_username = COALESCE(EXCLUDED.cal_com_username, provider_profiles.cal_com_username),
            cal_com_user_id = COALESCE(EXCLUDED.cal_com_user_id, provider_profiles.cal_com_user_id),
            cal_com_connected_at = NOW(),
            updated_at = NOW()
        `

        await db.query(upsertQuery, [
          userId,
          userId,
          access_token,
          refresh_token || null,
          calComUsername || null,
          calComUserId || null,
        ])
        console.log(`[Cal.com OAuth] Saved tokens in database for user: ${userId}`)
      } catch (dbError: unknown) {
        const err = dbError instanceof Error ? dbError : { message: 'Unknown error' }
        console.error('[Cal.com OAuth] Database error:', err.message)
        // Don't fail the OAuth flow, tokens can be stored when profile is created
      }
    }

    // Redirect back with success
    const successParams: Record<string, string> = {
      calcom_connected: 'true',
    }

    // Only add step parameter for onboarding path
    if (redirectPath === '/onboarding/provider') {
      successParams.step = '2'
      successParams.calcom_success = 'true'
      if (calComUsername) {
        successParams.calcom_username = calComUsername
      }
    }

    const successUrl = new URL(redirectPath, appBaseUrl)
    Object.entries(successParams).forEach(([key, value]) => successUrl.searchParams.set(key, value))

    console.log(`[Cal.com OAuth] Redirecting to: ${successUrl.toString()}`)
    return NextResponse.redirect(successUrl)
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Cal.com OAuth] Callback error:', err)
    return buildRedirect({
      calcom_error: err.message,
      step: '2',
    })
  }
}

function getAppBaseUrl(request: NextRequest) {
  const publicAppUrl = process.env.NEXT_PUBLIC_APP_URL
  if (publicAppUrl) return publicAppUrl

  const redirectUri = process.env.CALCOM_REDIRECT_URI
  if (redirectUri) {
    try {
      return new URL(redirectUri).origin
    } catch (error) {
      console.warn('[Cal.com OAuth] Invalid CALCOM_REDIRECT_URI:', error)
    }
  }

  const forwardedHost = request.headers.get('x-forwarded-host')
  if (forwardedHost) {
    const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
    return `${forwardedProto}://${forwardedHost}`
  }

  return request.nextUrl.origin
}
