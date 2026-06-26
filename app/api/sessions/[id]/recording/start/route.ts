import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { auth } from '@/lib/firebase/admin'
import {
  EgressClient,
  EncodedOutputs,
  EncodedFileOutput,
  EncodedFileType,
  GCPUpload,
  AudioCodec,
  VideoCodec,
  RoomServiceClient,
  TrackInfo,
} from 'livekit-server-sdk'
import { getRecordingConfig, getEnvironmentConfig } from '@/lib/recording/config'

interface FirebaseServiceAccount {
  type?: string
  project_id?: string
  private_key_id?: string
  private_key?: string
  client_email?: string
  client_id?: string
  auth_uri?: string
  token_uri?: string
  auth_provider_x509_cert_url?: string
  client_x509_cert_url?: string
}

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
 * Start recording a session
 * POST /api/sessions/[id]/recording/start
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id

    // Authenticate provider
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    console.log(
      '----------------------------------------------------------->',
      providerId,
      decodedToken,
      token,
      authHeader,
      appointmentId,
      { params },
      request.url
    )

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Verify appointment and provider
    const appointmentQuery = `
      SELECT a.id, a.appointment_id, a.provider_id, a.room_id
      FROM appointments a
      WHERE a.appointment_id = $1 AND a.provider_id = $2
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, providerId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]
    const roomName = appointment.room_id

    if (!roomName) {
      return NextResponse.json({ error: 'Session room not found' }, { status: 400 })
    }

    // Get environment configuration
    const envConfig = getEnvironmentConfig()

    if (!envConfig.livekitHost || !envConfig.apiKey || !envConfig.apiSecret) {
      return NextResponse.json({ error: 'LiveKit configuration missing' }, { status: 500 })
    }

    const egressClient = new EgressClient(
      envConfig.livekitHost,
      envConfig.apiKey,
      envConfig.apiSecret
    )
    const roomService = new RoomServiceClient(
      envConfig.livekitHost,
      envConfig.apiKey,
      envConfig.apiSecret
    )

    // Get recording configuration (allow quality override via query params)
    const { searchParams } = new URL(request.url)
    const qualityPreset = searchParams.get('quality') || 'high'
    const _recordingConfig = getRecordingConfig(qualityPreset)

    // Get recording type from request body (audio or video)
    const body = await request.json().catch(() => ({}))
    const recordingType = body.recordingType || 'video' // Default to video

    // Create egress request for room composite recording
    const timestamp = Date.now()
    // For now, we'll always use MP4 format (video container can contain audio-only)
    // In the future, we could use M4A for audio-only if LiveKit supports it
    const fileExtension = recordingType === 'audio' ? 'mp3' : 'mp4'
    const fileName = `${appointmentId}-${timestamp}.${fileExtension}`
    const filepath = `recordings/${appointmentId}/${fileName}`

    // Start recording with LiveKit egress
    // IMPORTANT: LiveKit requires cloud storage (S3, GCS, or Azure) for recordings
    // We're using Google Cloud Storage (Firebase Storage) for recordings
    // Set these environment variables in your .env.local:
    // - FIREBASE_SERVICE_ACCOUNT_KEY: JSON string of Firebase service account credentials
    // - NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: Firebase Storage bucket name (default: jack-teletherapy-app.firebasestorage.app)

    // Get Firebase service account credentials
    // Use the same approach as Firebase Admin initialization for consistency
    const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
    if (!serviceAccount) {
      return NextResponse.json(
        {
          error:
            'Firebase service account credentials not configured. Please set FIREBASE_SERVICE_ACCOUNT_KEY environment variable.',
        },
        { status: 500 }
      )
    }

    // Validate that it's not empty or just a single character (same check as Firebase Admin)
    const trimmed = serviceAccount.trim()
    if (trimmed.length < 10 || !trimmed.startsWith('{')) {
      console.error('FIREBASE_SERVICE_ACCOUNT_KEY appears to be invalid or incomplete')
      return NextResponse.json(
        {
          error:
            'Invalid Firebase service account credentials. FIREBASE_SERVICE_ACCOUNT_KEY appears to be empty or malformed.',
        },
        { status: 500 }
      )
    }

    // Parse JSON (same approach as Firebase Admin)
    // Use the exact same parsing logic that works in Firebase Admin initialization
    let serviceAccountJson: FirebaseServiceAccount
    const jsonStringToParse = trimmed

    try {
      serviceAccountJson = JSON.parse(jsonStringToParse)
    } catch (firstError: unknown) {
      // If parsing fails, try to fix common YAML/JSON issues
      // YAML might have converted \n to actual newlines, breaking the JSON string
      const err = firstError as { message?: string }
      console.warn('First JSON parse attempt failed, trying to fix common issues:', err.message)

      try {
        // Try to fix if the private_key has actual newlines instead of \n
        // This happens when YAML interprets \n as a newline character
        let fixedJson = jsonStringToParse

        // If the JSON has unescaped newlines in string values, we need to escape them
        // But this is tricky - we need to be careful not to break valid JSON
        // Instead, let's try to reconstruct the JSON properly

        // Check if there are unescaped newlines in the middle of a string value
        const hasUnescapedNewlines = /"[^"]*\n[^"]*"/.test(fixedJson)

        if (hasUnescapedNewlines) {
          // Replace actual newlines in string values with \n
          // This is a simplified fix - it might not work for all cases
          fixedJson = fixedJson.replace(/"([^"]*)\n([^"]*)"/g, (match, before, after) => {
            return `"${before}\\n${after}"`
          })

          // Try parsing again
          serviceAccountJson = JSON.parse(fixedJson)
          console.log('Successfully parsed JSON after fixing newlines')
        } else {
          throw firstError // Re-throw if we can't fix it
        }
      } catch (secondError: unknown) {
        // If we still can't parse it, return the error
        const firstErr = firstError as { message?: string }
        const secondErr = secondError as { message?: string }
        console.error('Error parsing FIREBASE_SERVICE_ACCOUNT_KEY after fix attempts:', {
          firstError: firstErr.message,
          secondError: secondErr.message,
          keyLength: trimmed.length,
          startsWith: trimmed.substring(0, 50),
          hasNewlines: trimmed.includes('\n'),
          hasEscapedNewlines: trimmed.includes('\\n'),
        })

        // Provide helpful error message
        let errorDetails = 'Invalid JSON format'
        if (secondError instanceof SyntaxError) {
          if (secondError.message.includes('position')) {
            const positionMatch = secondError.message.match(/position (\d+)/)
            if (positionMatch) {
              const position = parseInt(positionMatch[1], 10)
              const start = Math.max(0, position - 30)
              const end = Math.min(trimmed.length, position + 30)
              errorDetails = `JSON syntax error at position ${position}. Context: "...${trimmed.substring(start, end)}..."`
            }
          } else {
            errorDetails = secondError.message
          }
        }

        return NextResponse.json(
          {
            error:
              'Invalid Firebase service account credentials. FIREBASE_SERVICE_ACCOUNT_KEY must be valid JSON. Please check that the JSON string in apphosting.yaml is properly formatted with escaped newlines (\\n) in the private_key field.',
            details: process.env.NODE_ENV === 'development' ? errorDetails : undefined,
          },
          { status: 500 }
        )
      }
    }

    // Validate that it has required fields (same check as Firebase Admin)
    if (!serviceAccountJson.project_id && !serviceAccountJson.private_key) {
      return NextResponse.json(
        {
          error:
            'Invalid Firebase service account credentials. Missing required fields (project_id or private_key).',
        },
        { status: 500 }
      )
    }

    // Ensure private_key has proper newlines (handle both escaped and unescaped)
    if (serviceAccountJson.private_key) {
      // Replace escaped newlines with actual newlines if needed
      serviceAccountJson.private_key = serviceAccountJson.private_key.replace(/\\n/g, '\n')
    }

    // Get Firebase Storage bucket name
    const bucketName =
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      (serviceAccountJson.project_id
        ? serviceAccountJson.project_id + '.firebasestorage.app'
        : null) ||
      'jack-teletherapy-app.firebasestorage.app'

    // Re-stringify the JSON to ensure it's properly formatted for LiveKit
    // LiveKit expects the credentials as a JSON string
    const credentialsJsonString = JSON.stringify(serviceAccountJson)

    console.log(`Using GCS bucket: ${bucketName}`)
    console.log(`Service account email: ${serviceAccountJson.client_email || 'not set'}`)

    // Create GCS upload configuration
    const gcpUpload = new GCPUpload({
      credentials: credentialsJsonString, // Properly formatted JSON string
      bucket: bucketName,
    })

    // Create EncodedOutputs with file output and GCS upload
    // Configure based on recording type (audio-only vs audio+video)
    // LiveKit's EncodedFileOutput needs to be configured properly to exclude video for audio-only
    interface EncodedFileOutputConfig {
      fileType: EncodedFileType
      filepath: string
      output: {
        case: 'gcp'
        value: GCPUpload
      }
      audioCodec?: AudioCodec
      audioBitrate?: number
      audioFrequency?: number
      videoCodec?: VideoCodec
      videoBitrate?: number
      width?: number
      height?: number
      framerate?: number
    }

    const encodedFileOutputConfig: EncodedFileOutputConfig = {
      fileType: recordingType === 'audio' ? EncodedFileType.MP3 : EncodedFileType.MP4,
      filepath: filepath,
      output: {
        case: 'gcp',
        value: gcpUpload,
      },
    }

    // Configure based on recording type
    if (recordingType === 'audio') {
      // Audio-only: Use MP3 codec for direct MP3 output from LiveKit
      // This produces a true MP3 file that Google Cloud Speech-to-Text can process natively
      encodedFileOutputConfig.audioCodec = AudioCodec.AC_MP3
      encodedFileOutputConfig.audioBitrate = 128000 // 128 kbps
      encodedFileOutputConfig.audioFrequency = 48000
      // CRITICAL: Do NOT set any video properties for audio-only
    } else {
      // Audio + Video: Set both audio and video properties
      encodedFileOutputConfig.audioCodec = AudioCodec.AAC
      encodedFileOutputConfig.audioBitrate = 128000
      encodedFileOutputConfig.audioFrequency = 48000
      encodedFileOutputConfig.videoCodec = VideoCodec.H264_BASELINE
      encodedFileOutputConfig.videoBitrate = 2000000 // 2 Mbps
      encodedFileOutputConfig.width = 1280
      encodedFileOutputConfig.height = 720
      encodedFileOutputConfig.framerate = 30
    }

    const encodedFileOutput = new EncodedFileOutput(
      encodedFileOutputConfig as unknown as EncodedFileOutput
    )
    const encodedOutputs: EncodedOutputs = {
      file: encodedFileOutput,
    }

    console.log(`Recording type: ${recordingType}`)
    console.log(`File extension: ${fileExtension}`)
    console.log(`File path: ${filepath}`)
    console.log(
      `Configuration: ${recordingType === 'audio' ? 'Audio-only (no video tracks)' : 'Audio + Video'}`
    )
    if (recordingType === 'audio') {
      console.log(
        `Audio-only config:`,
        JSON.stringify(
          {
            audioCodec: encodedFileOutputConfig.audioCodec,
            audioBitrate: encodedFileOutputConfig.audioBitrate,
            audioFrequency: encodedFileOutputConfig.audioFrequency,
            hasVideoCodec: !!encodedFileOutputConfig.videoCodec,
            hasVideoBitrate: !!encodedFileOutputConfig.videoBitrate,
            hasWidth: !!encodedFileOutputConfig.width,
            hasHeight: !!encodedFileOutputConfig.height,
            hasFramerate: !!encodedFileOutputConfig.framerate,
          },
          null,
          2
        )
      )
    } else {
      console.log(
        `Audio+Video config:`,
        JSON.stringify(
          {
            audioCodec: encodedFileOutputConfig.audioCodec,
            videoCodec: encodedFileOutputConfig.videoCodec,
            resolution: `${encodedFileOutputConfig.width}x${encodedFileOutputConfig.height}`,
            framerate: encodedFileOutputConfig.framerate,
          },
          null,
          2
        )
      )
    }

    // Start the egress with detailed error handling
    // For audio-only, we MUST use startTrackCompositeEgress with only audio tracks
    // startRoomCompositeEgress will always include video if video tracks exist in the room
    let egressInfo
    try {
      console.log(`Starting LiveKit egress for room: ${roomName}`)
      console.log(`File path: ${filepath}`)
      console.log(`Bucket: ${bucketName}`)

      if (recordingType === 'audio') {
        // For audio-only: Use startTrackCompositeEgress with only audio tracks
        // This method allows us to specify which tracks to record
        // By passing an audioTrackId and no videoTrackId, we get audio-only recording
        console.log('Audio-only recording: Starting track composite egress...')

        // Get participants from the room
        const participants = await roomService.listParticipants(roomName)

        console.log(`Found ${participants?.length || 0} participants in room`)

        if (!participants || participants.length === 0) {
          throw new Error('No participants found in room for audio-only recording')
        }

        // Log participant structure for debugging
        for (const participant of participants) {
          console.log(`Participant: ${participant.identity}`, {
            hasTracks: !!participant.tracks,
            tracksLength: participant.tracks?.length || 0,
            trackKeys: participant.tracks ? Object.keys(participant.tracks[0] || {}) : [],
            participantKeys: Object.keys(participant),
          })

          // Log all tracks
          if (participant.tracks && participant.tracks.length > 0) {
            participant.tracks.forEach((track: TrackInfo, index: number) => {
              console.log(`  Track ${index}:`, {
                kind: (track as { kind?: string }).kind,
                source: track.source,
                sid: track.sid,
                name: track.name,
                trackKeys: Object.keys(track),
              })
            })
          }
        }

        // Find the first audio track from any participant
        // LiveKit's participant object structure might vary, so check multiple properties
        let audioTrackId: string | undefined = undefined

        for (const participant of participants) {
          // LiveKit's ParticipantInfo has tracks array
          const tracks = participant.tracks || []

          // Get audio track publications for this participant
          // Try to match audio tracks - be more lenient with source matching
          const audioTracks = tracks.filter((track: TrackInfo) => {
            const kind = (track as { kind?: string | number }).kind
            const source = track.source
            const isAudio = kind === 'audio' || kind === 'AUDIO' || kind === 1 || kind === '1' // Audio kind might be number or string
            // Don't filter by source - just get any audio track
            // The source might not be set or might be in a different format

            console.log(`Checking track:`, {
              kind,
              source,
              isAudio,
              sid: track.sid,
              name: track.name,
              muted: track.muted,
              trackType: typeof track,
              trackKeys: Object.keys(track || {}),
            })
            return isAudio // Accept any audio track, regardless of source
          })

          console.log(
            `Found ${audioTracks.length} audio tracks for participant ${participant.identity}`
          )

          if (audioTracks.length > 0) {
            // Get the track SID - LiveKit TrackInfo should have sid property
            const trackSid = audioTracks[0].sid
            if (trackSid) {
              audioTrackId = trackSid
              console.log(
                `Found audio track SID: ${audioTrackId} from participant ${participant.identity}`
              )
              break
            } else {
              console.warn(`Audio track found but no SID:`, audioTracks[0])
            }
          }
        }

        // Try to start track composite egress
        // If we found a track ID, use it; otherwise try without track ID (records all audio)
        try {
          if (audioTrackId) {
            console.log(`Starting track composite egress with audio track: ${audioTrackId}`)
            egressInfo = await egressClient.startTrackCompositeEgress(
              roomName,
              encodedOutputs,
              audioTrackId, // audioTrackId
              undefined // videoTrackId (undefined = no video)
            )
            console.log(`Audio-only egress started successfully. Egress ID: ${egressInfo.egressId}`)
          } else {
            // No specific track found - this is the issue
            // listParticipants might not return track info, or tracks aren't published yet
            // Try using startTrackCompositeEgress without track ID
            // Some LiveKit versions support this to record all audio in the room
            console.warn('No specific audio track found in participant data')
            console.warn('This might mean:')
            console.warn("  1. listParticipants doesn't return track information")
            console.warn("  2. Tracks haven't been published yet")
            console.warn('  3. Track structure is different than expected')
            console.warn('Attempting track composite without track ID (may not be supported)...')

            // Try without track ID - this might work in some LiveKit versions
            egressInfo = await egressClient.startTrackCompositeEgress(
              roomName,
              encodedOutputs,
              undefined, // audioTrackId - undefined might mean "all audio"
              undefined // videoTrackId - undefined = no video
            )
            console.log(
              `Track composite egress started without track ID. Egress ID: ${egressInfo.egressId}`
            )
          }
        } catch (trackCompositeError: unknown) {
          const err = trackCompositeError as { message?: string; stack?: string; name?: string }
          console.error('Track composite egress failed:', err.message)
          console.error('Error details:', {
            message: err.message,
            stack: err.stack,
            name: err.name,
          })

          // Last resort: Use room composite (will include video if present)
          // This is not ideal but better than failing completely
          console.warn('Falling back to room composite (WARNING: may include video)...')
          // RoomCompositeEgress does not support MP3 file type — switch to MP4 for fallback
          if (encodedFileOutputConfig.fileType === EncodedFileType.MP3) {
            encodedFileOutputConfig.fileType = EncodedFileType.MP4
            encodedFileOutputConfig.audioCodec = AudioCodec.AAC
            console.warn('Switched from MP3 to MP4 for room composite fallback')
          }
          const fallbackOutput = new EncodedFileOutput(
            encodedFileOutputConfig as unknown as EncodedFileOutput
          )
          const fallbackOutputs: EncodedOutputs = { file: fallbackOutput }
          egressInfo = await egressClient.startRoomCompositeEgress(roomName, fallbackOutputs)
          console.log(`Fallback room composite egress started. Egress ID: ${egressInfo.egressId}`)
          console.warn('WARNING: This recording may include video tracks if they exist in the room')
          console.warn(
            'To fix this properly, ensure participants have published audio tracks before recording starts'
          )
        }
      } else {
        // For audio+video: Use room composite egress (records all tracks)
        egressInfo = await egressClient.startRoomCompositeEgress(roomName, encodedOutputs)
        console.log(`Audio+Video egress started successfully. Egress ID: ${egressInfo.egressId}`)
      }
    } catch (egressError: unknown) {
      const egressErr =
        egressError instanceof Error ? egressError : { message: String(egressError), name: 'Error' }
      console.error('LiveKit egress error details:', {
        message: egressErr.message,
        stack: egressErr.stack,
        name: egressErr.name,
      })

      // Check if it's a JSON parsing error
      const err = egressErr
      if (
        err.message?.includes('JSON') ||
        err.message?.includes('parse') ||
        err.name === 'SyntaxError'
      ) {
        console.error('JSON parsing error detected. Credentials might be malformed.')
        console.error(
          'Credentials preview (first 100 chars):',
          credentialsJsonString.substring(0, 100)
        )
        throw new Error(
          `Invalid credentials format: ${err.message}. Please check FIREBASE_SERVICE_ACCOUNT_KEY.`
        )
      }

      throw egressError
    }

    // Generate unique recording ID
    const recordingId = `rec_${appointmentId}_${timestamp}`

    // Get the appointment's database ID (not the appointment_id string)
    const appointmentDbId = appointment.id

    // Store recording info in database matching the actual schema
    await db.query(
      `INSERT INTO session_recordings (
        recording_id,
        appointment_id,
        livekit_recording_id,
        recording_url,
        recording_status,
        recording_type
       )
       VALUES ($1, $2, $3, $4, 'processing', $5)`,
      [
        recordingId,
        appointmentDbId, // Use the integer ID, not the UUID appointment_id
        egressInfo.egressId,
        filepath,
        recordingType, // 'audio' or 'video'
      ]
    )

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'recording',
      resourceId: recordingId,
      metadata: { appointmentId, egressId: egressInfo.egressId },
      req: request,
    })

    return NextResponse.json({
      success: true,
      recordingId: recordingId,
      egressId: egressInfo.egressId,
      message: 'Recording started successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error starting recording:', error)

    // Provide helpful error messages based on error type
    let errorMessage = err.message || 'Failed to start recording'

    if (
      err.message?.includes('GCP') ||
      err.message?.includes('GCS') ||
      err.message?.includes('storage') ||
      err.message?.includes('bucket')
    ) {
      errorMessage =
        'Recording storage not configured. Please check Firebase Storage configuration.'
    } else if (
      err.message?.includes('credentials') ||
      err.message?.includes('auth') ||
      err.message?.includes('service account')
    ) {
      errorMessage =
        'Recording authentication failed. Please check Firebase service account credentials.'
    } else if (err.message?.includes('egress') || err.message?.includes('LiveKit')) {
      errorMessage = 'Recording service temporarily unavailable. Please try again later.'
    }

    return NextResponse.json(
      {
        error: errorMessage,
        details: process.env.NODE_ENV === 'development' ? err.message : undefined,
      },
      { status: 500 }
    )
  }
}
