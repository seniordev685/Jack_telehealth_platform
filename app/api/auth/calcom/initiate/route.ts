import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/firebase/admin'

const defaultScopes = ['READ_BOOKING', 'READ_PROFILE']

function getCalComScopes() {
  const envScopes = process.env.CALCOM_OAUTH_SCOPES
  if (!envScopes) return defaultScopes

  const scopes = envScopes
    .split(',')
    .map(scope => scope.trim())
    .filter(Boolean)

  if (scopes.length === 0) return defaultScopes

  return scopes
}

/**
 * Initiates Cal.com OAuth 2.0 flow
 * Returns the authorization URL for the user to consent
 */
export async function POST(request: NextRequest) {
  try {
    // Verify user is authenticated
    const authHeader = request.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    // Get redirect path from request body (defaults to onboarding)
    let redirectPath = '/onboarding/provider'
    try {
      const body = await request.json()
      if (body.redirectPath) {
        redirectPath = body.redirectPath
      }
    } catch (_error) {
      // No body or invalid JSON, use default
    }

    // Get Cal.com OAuth credentials from environment
    const clientId = process.env.CALCOM_CLIENT_ID
    const redirectUri =
      process.env.CALCOM_REDIRECT_URI ||
      `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/calcom/callback`

    if (!clientId) {
      console.error('CALCOM_CLIENT_ID is not configured in environment variables')
      return NextResponse.json(
        { error: 'Cal.com OAuth is not configured. Please contact support.' },
        { status: 500 }
      )
    }

    // Generate state parameter for CSRF protection (include userId and redirectPath)
    const state = Buffer.from(
      JSON.stringify({
        userId,
        redirectPath,
        timestamp: Date.now(),
        nonce: Math.random().toString(36).substring(7),
      })
    ).toString('base64')

    // Build Cal.com OAuth authorization URL
    const authUrl = new URL('https://app.cal.com/auth/oauth2/authorize')
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('state', state)
    // Cal.com OAuth scopes required for booking + event type configuration
    const scopes = getCalComScopes()
    authUrl.searchParams.set('scope', scopes.join(','))

    console.log(`[Cal.com OAuth] Initiated for user: ${userId}`)
    console.log(`[Cal.com OAuth] Redirect URI: ${redirectUri}`)

    return NextResponse.json({
      success: true,
      authUrl: authUrl.toString(),
      state,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Cal.com OAuth] Initiation error:', error)
    return NextResponse.json(
      { error: 'Failed to initiate Cal.com connection', details: err.message },
      { status: 500 }
    )
  }
}
