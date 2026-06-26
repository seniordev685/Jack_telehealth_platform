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

export interface CalComCredentials {
  username: string | null
  accessToken: string | null
  apiKey: string | null
  isOAuth: boolean
}

/**
 * Get Cal.com credentials for a provider
 * Supports both OAuth tokens (preferred) and legacy API keys
 */
export async function getCalComCredentials(providerId: string): Promise<CalComCredentials> {
  const db = getPool()

  const query = `
    SELECT 
      cal_com_username,
      cal_com_access_token,
      cal_com_api_key
    FROM provider_profiles
    WHERE provider_id = $1
  `

  const result = await db.query(query, [providerId])

  if (result.rows.length === 0) {
    return {
      username: null,
      accessToken: null,
      apiKey: null,
      isOAuth: false,
    }
  }

  const row = result.rows[0]

  return {
    username: row.cal_com_username,
    accessToken: row.cal_com_access_token,
    apiKey: row.cal_com_api_key,
    isOAuth: !!row.cal_com_access_token,
  }
}

/**
 * Get the active Cal.com authentication token
 * Returns OAuth access token if available, otherwise falls back to API key
 */
export async function getCalComAuthToken(providerId: string): Promise<string | null> {
  const credentials = await getCalComCredentials(providerId)

  // Prefer OAuth access token
  if (credentials.accessToken) return credentials.accessToken

  // Fallback to API key (legacy)
  if (credentials.apiKey) {
    return credentials.apiKey
  }

  return null
}

/**
 * Get Cal.com credentials and refresh OAuth token if needed
 */
export async function getFreshCalComCredentials(providerId: string): Promise<CalComCredentials> {
  return getCalComCredentials(providerId)
}

/**
 * Get Cal.com API headers with authentication
 */
export async function getCalComHeaders(providerId: string): Promise<Record<string, string>> {
  const token = await getCalComAuthToken(providerId)

  if (!token) {
    throw new Error('No Cal.com credentials found for provider')
  }

  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

/**
 * Refresh Cal.com OAuth token
 * TODO: Implement token refresh logic
 */
export async function refreshCalComToken(providerId: string): Promise<void> {
  const db = getPool()

  const query = `
    SELECT cal_com_refresh_token
    FROM provider_profiles
    WHERE provider_id = $1
  `

  const result = await db.query(query, [providerId])

  if (result.rows.length === 0 || !result.rows[0].cal_com_refresh_token) {
    throw new Error('No refresh token available')
  }

  const refreshToken = result.rows[0].cal_com_refresh_token

  // Exchange refresh token for new access token
  const clientId = process.env.CALCOM_CLIENT_ID
  const clientSecret = process.env.CALCOM_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    throw new Error('Cal.com OAuth credentials not configured')
  }

  const redirectUri =
    process.env.CALCOM_REDIRECT_URI ||
    (process.env.NEXT_PUBLIC_APP_URL
      ? `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/calcom/callback`
      : undefined)

  const requestToken = async (url: string) => {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    })

    if (redirectUri) {
      body.append('redirect_uri', redirectUri)
    }

    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    })
  }

  let tokenResponse = await requestToken('https://app.cal.com/api/auth/oauth/token')
  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text()
    console.warn(`[Cal.com] Token refresh failed via /token: ${tokenResponse.status}`, errorText)

    // Fallback to legacy refresh endpoint
    tokenResponse = await requestToken('https://app.cal.com/api/auth/oauth/refreshToken')
  }

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text()
    console.error(`[Cal.com] Token refresh failed: ${tokenResponse.status}`, errorText)
    throw new Error('Failed to refresh Cal.com token')
  }

  const tokenData = await tokenResponse.json()
  const { access_token, refresh_token } = tokenData

  const updateQuery = `
    UPDATE provider_profiles
    SET 
      cal_com_access_token = $1,
      cal_com_refresh_token = COALESCE($2, cal_com_refresh_token),
      updated_at = NOW()
    WHERE provider_id = $3
  `

  await db.query(updateQuery, [access_token, refresh_token || null, providerId])

  console.log(`[Cal.com] Token refreshed for provider: ${providerId}`)
}
