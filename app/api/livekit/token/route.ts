import { NextRequest, NextResponse } from 'next/server'
import { auditLog } from '@/lib/audit/logger'
import { AccessToken } from 'livekit-server-sdk'

/**
 * Generate LiveKit JWT token for WebRTC connection
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { roomName, participantName, participantIdentity, role = 'publisher' } = body

    if (!roomName || !participantIdentity) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    // LiveKit credentials from environment variables
    const apiKey = process.env.LIVEKIT_API_KEY || 'demo-key'
    const apiSecret = process.env.LIVEKIT_API_SECRET || 'demo-secret'
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || 'wss://your-livekit-server.com'

    // Create access token
    const at = new AccessToken(apiKey, apiSecret, {
      identity: participantIdentity,
      name: participantName || participantIdentity,
    })

    // Grant permissions based on role
    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: role === 'publisher' || role === 'moderator',
      canSubscribe: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
    })

    const token = await at.toJwt()

    if (process.env.DATABASE_URL) {
      try {
        const { Pool } = await import('pg')
        const db = new Pool({ connectionString: process.env.DATABASE_URL })
        await auditLog(db, {
          userId: participantIdentity,
          action: 'ACCESS',
          resourceType: 'livekit_session',
          metadata: { roomName, role },
          req: request,
        })
        await db.end()
      } catch {}
    }

    return NextResponse.json({
      token,
      wsUrl,
    })
  } catch (error) {
    console.error('LiveKit token generation error:', error)
    return NextResponse.json({ error: 'Failed to generate token' }, { status: 500 })
  }
}
