import { RoomServiceClient, AccessToken } from 'livekit-server-sdk'

// LiveKit Cloud configuration
const livekitUrl = process.env.LIVEKIT_URL || process.env.LIVEKIT_API_URL || ''
const apiKey = process.env.LIVEKIT_API_KEY || ''
const apiSecret = process.env.LIVEKIT_API_SECRET || ''

console.log('[LiveKit Config] Initializing with:', {
  hasUrl: !!livekitUrl,
  hasApiKey: !!apiKey,
  hasApiSecret: !!apiSecret,
  urlLength: livekitUrl.length,
})

// Initialize room service client only if credentials are available
let roomService: RoomServiceClient | null = null
if (livekitUrl && apiKey && apiSecret) {
  roomService = new RoomServiceClient(livekitUrl, apiKey, apiSecret)
  console.log('[LiveKit Config] RoomServiceClient initialized successfully')
} else {
  console.warn('[LiveKit Config] LiveKit credentials not configured - video sessions will not work')
}

/**
 * Creates a LiveKit room for an appointment
 */
export async function createLivekitRoom({
  appointmentId,
  scheduledAt,
  providerId,
  patientId,
}: {
  appointmentId: string
  scheduledAt: Date
  providerId: string
  patientId: string
}) {
  try {
    console.log('Creating LiveKit room for appointment:', appointmentId)

    // Check if LiveKit is configured
    if (!roomService) {
      console.error('[LiveKit] RoomService not initialized - missing credentials')
      throw new Error(
        'LiveKit not configured. Please set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET environment variables.'
      )
    }

    // Create room name (unique identifier)
    const roomName = `session-${appointmentId}`

    console.log('[LiveKit] Creating room:', roomName)

    // Create room in LiveKit Cloud
    const room = await roomService.createRoom({
      name: roomName,
      emptyTimeout: 60 * 30, // 30 minutes after last participant leaves
      maxParticipants: 2, // Provider + Patient only
      metadata: JSON.stringify({
        appointmentId,
        providerId,
        patientId,
        scheduledAt: scheduledAt.toISOString(),
        createdAt: new Date().toISOString(),
      }),
    })

    console.log('[LiveKit] Room created successfully:', room.name)

    // Generate access tokens for both participants
    const providerToken = await generateAccessToken(roomName, providerId, 'provider')
    const patientToken = await generateAccessToken(roomName, patientId, 'patient')

    // Construct meeting URL
    const meetingUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/room?session=${appointmentId}`

    return {
      roomId: room.name,
      roomSid: room.sid,
      providerToken,
      patientToken,
      url: meetingUrl,
    }
  } catch (error) {
    console.error('Error creating LiveKit room:', error)
    throw new Error(
      `Failed to create LiveKit room: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Generates an access token for a participant
 */
export async function generateAccessToken(
  roomName: string,
  participantId: string,
  role: 'provider' | 'patient'
): Promise<string> {
  try {
    if (!apiKey || !apiSecret) {
      throw new Error('LiveKit API credentials not configured')
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity: participantId,
      name: participantId,
      metadata: JSON.stringify({ role }),
    })

    // Set permissions based on role
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
      hidden: false,
      // Only provider can record sessions
      recorder: role === 'provider',
    })

    return at.toJwt()
  } catch (error) {
    console.error('Error generating access token:', error)
    throw new Error(
      `Failed to generate access token: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Deletes a LiveKit room
 */
export async function deleteLivekitRoom(roomName: string) {
  try {
    if (!roomService) {
      console.warn('[LiveKit] Cannot delete room - service not initialized')
      return
    }
    console.log('Deleting LiveKit room:', roomName)
    await roomService.deleteRoom(roomName)
    console.log('LiveKit room deleted successfully')
  } catch (error) {
    console.error('Error deleting LiveKit room:', error)
    // Don't throw error - room might already be deleted
  }
}

/**
 * Gets room details from LiveKit
 */
export async function getLivekitRoom(roomName: string) {
  try {
    if (!roomService) {
      console.warn('[LiveKit] Cannot get room - service not initialized')
      return null
    }
    const rooms = await roomService.listRooms([roomName])
    return rooms.length > 0 ? rooms[0] : null
  } catch (error) {
    console.error('Error getting LiveKit room:', error)
    return null
  }
}

/**
 * Lists all participants in a room
 */
export async function listRoomParticipants(roomName: string) {
  try {
    if (!roomService) {
      console.warn('[LiveKit] Cannot list participants - service not initialized')
      return []
    }
    const participants = await roomService.listParticipants(roomName)
    return participants
  } catch (error) {
    console.error('Error listing room participants:', error)
    return []
  }
}

/**
 * Refreshes access token for a participant (for long sessions)
 */
export async function refreshAccessToken(
  roomName: string,
  participantId: string,
  role: 'provider' | 'patient'
): Promise<string> {
  return generateAccessToken(roomName, participantId, role)
}
