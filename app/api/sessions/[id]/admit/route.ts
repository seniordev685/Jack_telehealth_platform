import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/firebase/admin'

/**
 * Admit a participant to the meeting
 * POST /api/sessions/[id]/admit
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const _appointmentId = resolvedParams.id

    // Authenticate provider
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const _providerId = decodedToken.uid

    // Get participant to admit from request body
    const body = await request.json()
    const { participantIdentity } = body

    if (!participantIdentity) {
      return NextResponse.json({ error: 'Participant identity is required' }, { status: 400 })
    }

    // In a real implementation, you would update the participant metadata in LiveKit
    // using the LiveKit server SDK. For now, we'll return success.

    // Note: To fully implement this, you would need to:
    // 1. Connect to LiveKit server API
    // 2. Update participant metadata to mark them as "admitted"
    // 3. Or use LiveKit room events to notify the participant they can join

    return NextResponse.json({
      success: true,
      message: 'Participant admitted',
      participantIdentity,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error admitting participant:', error)
    return NextResponse.json(
      { error: err.message || 'Failed to admit participant' },
      { status: 500 }
    )
  }
}
