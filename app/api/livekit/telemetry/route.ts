import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { recordLivekitConnectionTelemetry, type LivekitTelemetryEvent } from '@/lib/admin/telemetry'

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

const ALLOWED_EVENT_TYPES: LivekitTelemetryEvent[] = [
  'connected',
  'connect_failed',
  'unexpected_disconnect',
  'reconnecting',
  'reconnected',
]

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get('Authorization')
    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authorization.slice('Bearer '.length).trim()
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const body = (await request.json()) as {
      roomName?: string
      appointmentId?: string
      participantRole?: string
      eventType?: LivekitTelemetryEvent
      reason?: string
      details?: Record<string, unknown>
    }

    if (!body.eventType || !ALLOWED_EVENT_TYPES.includes(body.eventType)) {
      return NextResponse.json({ error: 'Invalid LiveKit telemetry event type' }, { status: 400 })
    }

    const db = getPool()
    await recordLivekitConnectionTelemetry(db, {
      request,
      userId: decodedToken.uid,
      roomName: body.roomName ?? null,
      appointmentId: body.appointmentId ?? null,
      participantRole: body.participantRole ?? null,
      eventType: body.eventType,
      reason: body.reason ?? null,
      details: body.details,
    })

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('LiveKit telemetry recording error:', error)
    return NextResponse.json({ error: 'Failed to record LiveKit telemetry' }, { status: 500 })
  }
}
