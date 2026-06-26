'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import {
  Room,
  RoomEvent,
  RemoteParticipant,
  LocalParticipant,
  Track,
  RemoteTrackPublication,
  LocalTrackPublication,
  Participant,
  createLocalVideoTrack,
  createLocalAudioTrack,
  DisconnectReason,
  VideoPresets,
} from 'livekit-client'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase/config'

interface UseLiveKitRoomOptions {
  wsUrl: string
  token: string
  roomName: string
  telemetryContext?: {
    appointmentId?: string
    participantRole?: string
  }
  onParticipantConnected?: (participant: RemoteParticipant) => void
  onParticipantDisconnected?: (participant: RemoteParticipant) => void
  onTrackSubscribed?: (
    track: Track,
    publication: RemoteTrackPublication,
    participant: RemoteParticipant
  ) => void
  onTrackUnsubscribed?: (
    track: Track,
    publication: RemoteTrackPublication,
    participant: RemoteParticipant
  ) => void
}

interface ParticipantState {
  identity: string
  name: string
  videoTrack?: Track // Camera track
  screenShareTrack?: Track // Screen share track
  audioTrack?: Track
  isSpeaking: boolean
  audioLevel: number
}

export function useLiveKitRoom(options: UseLiveKitRoomOptions) {
  const {
    wsUrl,
    token,
    roomName: _roomName,
    telemetryContext,
    onParticipantConnected,
    onParticipantDisconnected,
    onTrackSubscribed,
    onTrackUnsubscribed,
  } = options

  const [room, setRoom] = useState<Room | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const [participants, setParticipants] = useState<Map<string, ParticipantState>>(new Map())
  const [localParticipant, setLocalParticipant] = useState<LocalParticipant | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isRecording, setIsRecording] = useState(false)
  const [isRecordingLoading, setIsRecordingLoading] = useState(false)
  const [isSharingScreen, setIsSharingScreen] = useState(false)

  const roomRef = useRef<Room | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const connectingRef = useRef(false)
  const disconnectingRef = useRef(false)
  const screenShareTrackRef = useRef<MediaStreamTrack | null>(null)

  const sendLivekitTelemetry = useCallback(
    async (
      eventType:
        | 'connected'
        | 'connect_failed'
        | 'unexpected_disconnect'
        | 'reconnecting'
        | 'reconnected',
      reason?: string | null,
      details?: Record<string, unknown>
    ) => {
      if (!auth) {
        return
      }

      const currentUser = auth.currentUser
      if (!currentUser) {
        return
      }

      try {
        const idToken = await currentUser.getIdToken()
        await fetch('/api/livekit/telemetry', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            roomName: _roomName,
            appointmentId: telemetryContext?.appointmentId,
            participantRole: telemetryContext?.participantRole,
            eventType,
            reason: reason ?? undefined,
            details,
          }),
        })
      } catch (telemetryError) {
        console.warn('Failed to record LiveKit telemetry:', telemetryError)
      }
    },
    [_roomName, telemetryContext?.appointmentId, telemetryContext?.participantRole]
  )

  // Initialize audio analysis for speaking detection
  useEffect(() => {
    if (typeof window !== 'undefined' && !audioContextRef.current) {
      interface WindowWithWebkitAudioContext extends Window {
        webkitAudioContext?: typeof AudioContext
      }
      const win = window as WindowWithWebkitAudioContext
      const AudioContextClass = window.AudioContext || win.webkitAudioContext
      if (AudioContextClass) {
        audioContextRef.current = new AudioContextClass()
      }
      if (audioContextRef.current) {
        analyserRef.current = audioContextRef.current.createAnalyser()
      }
      if (analyserRef.current) {
        analyserRef.current.fftSize = 256
      }
    }
  }, [])

  // Connect to room
  const connect = useCallback(async () => {
    // Prevent multiple simultaneous connection attempts
    if (connectingRef.current || isConnected) {
      console.log('Connection already in progress or connected, skipping...')
      return
    }

    // Disconnect any existing room first
    if (roomRef.current) {
      try {
        await roomRef.current.disconnect()
      } catch (err) {
        console.warn('Error disconnecting existing room:', err)
      }
      roomRef.current = null
    }

    connectingRef.current = true
    disconnectingRef.current = false
    setError(null)

    try {
      // Detect mobile devices for optimized settings
      const isMobile =
        typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
      const isIOS =
        typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)

      console.log(
        `[LiveKit] Device detection: ${isMobile ? 'Mobile' : 'Desktop'}${isIOS ? ' (iOS)' : ''}`
      )

      // Mobile-optimized settings for better performance on iPhone
      const mobileVideoSettings = isMobile
        ? {
            width: 960, // Lower resolution for mobile (960x540)
            height: 540,
            frameRate: 24, // Lower frame rate saves bandwidth
          }
        : {
            width: 1280, // Desktop gets higher quality
            height: 720,
            frameRate: 30,
          }

      const mobileBitrate = isMobile ? 1_500_000 : 3_000_000 // 1.5 Mbps mobile, 3 Mbps desktop

      const newRoom = new Room({
        adaptiveStream: true, // Automatically adjust quality based on network
        dynacast: true, // Dynamic broadcast for better performance
        // Mobile-optimized video settings
        publishDefaults: {
          videoCodec: 'vp8', // Better compatibility than VP9 or H264 on mobile
          videoEncoding: {
            maxBitrate: mobileBitrate,
            maxFramerate: mobileVideoSettings.frameRate,
          },
          screenShareEncoding: {
            maxBitrate: 4_000_000,
            maxFramerate: 30,
          },
          dtx: true, // Discontinuous transmission saves bandwidth
          red: true, // Redundancy encoding for reliability
        },
        // Capture settings optimized for device
        videoCaptureDefaults: {
          resolution: mobileVideoSettings,
          facingMode: isIOS ? 'user' : undefined, // Front camera default on iOS
        },
        // Aggressive reconnection for mobile networks
        reconnectPolicy: {
          nextRetryDelayInMs: context => {
            // Exponential backoff with max attempts check
            if (context.retryCount >= 5) {
              return null // Stop retrying after 5 attempts
            }
            // 1s, 2s, 4s, 8s, max 15s
            return Math.min(1000 * Math.pow(2, context.retryCount), 15000)
          },
        },
      })

      console.log(`[LiveKit] Room created with ${isMobile ? 'mobile' : 'desktop'} settings:`, {
        resolution: `${mobileVideoSettings.width}x${mobileVideoSettings.height}`,
        frameRate: mobileVideoSettings.frameRate,
        bitrate: `${mobileBitrate / 1000000}Mbps`,
      })

      // Set up event listeners
      // All handlers check disconnectingRef to suppress events during teardown
      newRoom.on(RoomEvent.Connected, () => {
        if (disconnectingRef.current) return
        console.log('Connected to LiveKit room')
        setIsConnected(true)
        setLocalParticipant(newRoom.localParticipant)
        setError(null)
        connectingRef.current = false
        void sendLivekitTelemetry('connected')

        // Listen for local track published/unpublished to update screen share state
        newRoom.localParticipant.on(
          'trackPublished',
          (publication: RemoteTrackPublication | LocalTrackPublication) => {
            if (disconnectingRef.current) return
            if (
              publication.source === Track.Source.ScreenShare ||
              publication.trackName === 'screen'
            ) {
              console.log('Local screen share published')
              setIsSharingScreen(true)
            }
          }
        )

        newRoom.localParticipant.on(
          'trackUnpublished',
          (publication: RemoteTrackPublication | LocalTrackPublication) => {
            if (disconnectingRef.current) return
            if (
              publication.source === Track.Source.ScreenShare ||
              publication.trackName === 'screen'
            ) {
              console.log('Local screen share unpublished')
              setIsSharingScreen(false)
            }
          }
        )
      })

      newRoom.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        console.log('Disconnected from LiveKit room', reason)
        setIsConnected(false)
        setLocalParticipant(null)
        connectingRef.current = false

        if (!disconnectingRef.current && reason !== DisconnectReason.CLIENT_INITIATED) {
          void sendLivekitTelemetry('unexpected_disconnect', reason ? String(reason) : null)
        }
      })

      newRoom.on(RoomEvent.Reconnecting, () => {
        if (disconnectingRef.current) return
        console.log('Reconnecting to LiveKit room...')
        setError('Reconnecting...')
        void sendLivekitTelemetry('reconnecting')
      })

      newRoom.on(RoomEvent.Reconnected, () => {
        if (disconnectingRef.current) return
        console.log('Reconnected to LiveKit room')
        setError(null)
        void sendLivekitTelemetry('reconnected')
      })

      newRoom.on(RoomEvent.ParticipantConnected, (participant: RemoteParticipant) => {
        if (disconnectingRef.current) return
        console.log('Participant connected:', participant.identity)
        const state: ParticipantState = {
          identity: participant.identity,
          name: participant.name || participant.identity,
          isSpeaking: false,
          audioLevel: 0,
        }
        setParticipants(prev => new Map(prev).set(participant.identity, state))
        onParticipantConnected?.(participant)
      })

      newRoom.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
        if (disconnectingRef.current) return
        console.log('Participant disconnected:', participant.identity)
        setParticipants(prev => {
          const next = new Map(prev)
          next.delete(participant.identity)
          return next
        })
        onParticipantDisconnected?.(participant)
      })

      newRoom.on(
        RoomEvent.TrackSubscribed,
        (track: Track, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
          if (disconnectingRef.current) return
          console.log(
            'Track subscribed:',
            track.kind,
            participant.identity,
            'source:',
            publication.source,
            'trackName:',
            publication.trackName
          )

          setParticipants(prev => {
            const next = new Map(prev)
            const state = next.get(participant.identity) || {
              identity: participant.identity,
              name: participant.name || participant.identity,
              isSpeaking: false,
              audioLevel: 0,
            }

            // Handle video tracks - separate camera and screen share
            if (track.kind === 'video') {
              const isScreenShare =
                publication.source === Track.Source.ScreenShare ||
                publication.trackName === 'screen'
              if (isScreenShare) {
                console.log('Screen share track subscribed from:', participant.identity)
                state.screenShareTrack = track
              } else {
                // Camera track
                state.videoTrack = track
              }
            } else if (track.kind === 'audio') {
              state.audioTrack = track
            }
            next.set(participant.identity, state)
            return next
          })
          onTrackSubscribed?.(track, publication, participant)
        }
      )

      newRoom.on(
        RoomEvent.TrackUnsubscribed,
        (track: Track, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
          if (disconnectingRef.current) return
          console.log(
            'Track unsubscribed:',
            track.kind,
            participant.identity,
            'source:',
            publication.source,
            'trackName:',
            publication.trackName
          )
          setParticipants(prev => {
            const next = new Map(prev)
            const state = next.get(participant.identity)
            if (state) {
              if (track.kind === 'video') {
                const isScreenShare =
                  publication.source === Track.Source.ScreenShare ||
                  publication.trackName === 'screen'
                if (isScreenShare) {
                  console.log('Screen share track unsubscribed from:', participant.identity)
                  state.screenShareTrack = undefined
                } else {
                  state.videoTrack = undefined
                }
              } else if (track.kind === 'audio') {
                state.audioTrack = undefined
              }
              next.set(participant.identity, state)
            }
            return next
          })
          onTrackUnsubscribed?.(track, publication, participant)
        }
      )

      // Monitor speaking status
      newRoom.on(RoomEvent.ActiveSpeakersChanged, (speakers: (Participant | string)[]) => {
        if (disconnectingRef.current) return
        const speakerIds = speakers.map(s => (typeof s === 'string' ? s : s.identity))
        setParticipants(prev => {
          const next = new Map(prev)
          next.forEach(state => {
            state.isSpeaking = speakerIds.includes(state.identity)
          })
          return next
        })
      })

      // Connect to room with timeout
      const connectPromise = newRoom.connect(wsUrl, token, {
        autoSubscribe: true,
      })

      // Add timeout to connection
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => {
          reject(new Error('Connection timeout after 30 seconds'))
        }, 30000)
      })

      await Promise.race([connectPromise, timeoutPromise])
      roomRef.current = newRoom
      setRoom(newRoom)
      connectingRef.current = false
    } catch (err: unknown) {
      const error = err instanceof Error ? err : { message: 'Unknown error', name: undefined }
      console.error('Error connecting to LiveKit room:', error)
      connectingRef.current = false
      setError(error.message || 'Failed to connect to room')
      void sendLivekitTelemetry('connect_failed', error.message || 'Failed to connect to room', {
        name: error.name ?? null,
      })

      // Only show toast for non-abort errors
      if (!error.message?.includes('Abort') && !error.message?.includes('abort')) {
        toast.error('Failed to connect to video session. Please try again.')
      }

      // Clean up on error
      if (roomRef.current) {
        try {
          await roomRef.current.disconnect()
        } catch (disconnectErr) {
          console.warn('Error disconnecting on error:', disconnectErr)
        }
        roomRef.current = null
      }
    }
  }, [
    wsUrl,
    token,
    isConnected,
    onParticipantConnected,
    onParticipantDisconnected,
    onTrackSubscribed,
    onTrackUnsubscribed,
    sendLivekitTelemetry,
  ])

  // Disconnect from room
  const disconnect = useCallback(async () => {
    // Set flag first so all event handlers become no-ops immediately
    disconnectingRef.current = true
    connectingRef.current = false

    if (roomRef.current) {
      // Remove all event listeners before disconnecting to prevent
      // stale events (track added for missing participant, data channel errors)
      roomRef.current.removeAllListeners()

      // Temporarily suppress console.error during disconnect to prevent
      // harmless LiveKit internal errors ("Tried to add a track for a participant
      // that's not present", "Unknown DataChannel error on lossy") from showing
      // in the Next.js dev error overlay
      const originalConsoleError = console.error
      console.error = (...args: unknown[]) => {
        const msg = typeof args[0] === 'string' ? args[0] : ''
        if (msg.includes('Tried to add a track') || msg.includes('DataChannel error')) {
          // Downgrade to warn — these are harmless during disconnect
          console.warn('[LiveKit teardown]', ...args)
          return
        }
        originalConsoleError.apply(console, args)
      }

      try {
        await roomRef.current.disconnect()
      } catch (err) {
        console.warn('Error during disconnect:', err)
      }

      // Restore console.error after a short delay to catch any async teardown errors
      setTimeout(() => {
        console.error = originalConsoleError
      }, 2000)

      roomRef.current = null
      setRoom(null)
      setIsConnected(false)
      setParticipants(new Map())
      setLocalParticipant(null)
    }
  }, [])

  // Enable/disable video
  const toggleVideo = useCallback(
    async (enabled: boolean) => {
      if (!roomRef.current || !isConnected) {
        console.warn('Cannot toggle video: room not connected')
        return
      }

      // Wait for connection to be stable
      if (roomRef.current.state !== 'connected') {
        console.warn('Cannot toggle video: room not in connected state')
        return
      }

      try {
        if (enabled) {
          // Use mobile-optimized resolution
          const isMobile =
            typeof navigator !== 'undefined' &&
            /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
          const isIOS =
            typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)

          const resolution = isMobile
            ? { width: 960, height: 540, frameRate: 24 } // Mobile: 540p @ 24fps
            : { width: 1280, height: 720, frameRate: 30 } // Desktop: 720p @ 30fps

          const track = await createLocalVideoTrack({
            resolution,
            facingMode: isIOS ? 'user' : undefined, // Front camera on iOS
          })
          // Wait a bit for connection to stabilize before publishing
          await new Promise(resolve => setTimeout(resolve, 500))
          await roomRef.current.localParticipant.publishTrack(track)
          console.log(`[LiveKit] Video enabled with ${isMobile ? 'mobile' : 'desktop'} quality`)
        } else {
          // Stop all video tracks safely
          const videoPubs = Array.from(
            roomRef.current.localParticipant.videoTrackPublications.values()
          )
          for (const pub of videoPubs) {
            if (pub.track) {
              try {
                await roomRef.current.localParticipant.unpublishTrack(pub.track)
                pub.track.stop()
              } catch (err) {
                console.warn('Error stopping video track:', err)
              }
            }
          }
        }
      } catch (err: unknown) {
        console.error('Error toggling video:', err)
        // Don't show error for NotFoundError or connection errors - device just doesn't exist or connection issue
        if (
          err instanceof Error &&
          err.name !== 'NotFoundError' &&
          !err.message?.includes('timeout') &&
          !err.message?.includes('connection')
        ) {
          toast.error(err.message || 'Failed to toggle video')
        } else if (err instanceof Error && err.name === 'NotFoundError') {
          toast.info('Camera not available. You can still participate with audio.')
        }
        throw err
      }
    },
    [isConnected]
  )

  // Enable/disable audio
  const toggleAudio = useCallback(
    async (enabled: boolean) => {
      if (!roomRef.current || !isConnected) {
        console.warn('Cannot toggle audio: room not connected')
        return
      }

      // Wait for connection to be stable
      if (roomRef.current.state !== 'connected') {
        console.warn('Cannot toggle audio: room not in connected state')
        return
      }

      try {
        if (enabled) {
          const track = await createLocalAudioTrack()
          // Wait a bit for connection to stabilize before publishing
          await new Promise(resolve => setTimeout(resolve, 500))
          await roomRef.current.localParticipant.publishTrack(track)
        } else {
          // Stop all audio tracks safely
          const audioPubs = Array.from(
            roomRef.current.localParticipant.audioTrackPublications.values()
          )
          for (const pub of audioPubs) {
            if (pub.track) {
              try {
                await roomRef.current.localParticipant.unpublishTrack(pub.track)
                pub.track.stop()
              } catch (err) {
                console.warn('Error stopping audio track:', err)
              }
            }
          }
        }
      } catch (err: unknown) {
        const error = err instanceof Error ? err : { message: 'Unknown error' }
        console.error('Error toggling audio:', error)
        // Don't show error for connection errors - connection issue
        if (
          !error.message?.includes('timeout') &&
          !error.message?.includes('connection') &&
          !error.message?.includes('Abort')
        ) {
          toast.error(error.message || 'Failed to toggle audio')
        }
        throw err
      }
    },
    [isConnected]
  )

  // Start/stop screen sharing
  const toggleScreenShare = useCallback(
    async (enabled: boolean) => {
      if (!roomRef.current || !isConnected) {
        console.warn('Cannot toggle screen share: room not connected')
        return
      }

      // Wait for connection to be stable
      if (roomRef.current.state !== 'connected') {
        console.warn('Cannot toggle screen share: room not in connected state')
        return
      }

      try {
        if (enabled) {
          // Request HIGH QUALITY screen sharing - up to 4K resolution!
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: 3840, max: 3840 }, // 4K width
              height: { ideal: 2160, max: 2160 }, // 4K height
              frameRate: { ideal: 30, max: 60 }, // Smooth 30fps, up to 60fps
            },
            audio: true, // Include system audio if available
          })

          // Get the video track
          const videoTrack = stream.getVideoTracks()[0]
          if (!videoTrack) {
            throw new Error('No video track found in screen share')
          }

          // Log actual resolution captured
          const settings = videoTrack.getSettings()
          console.log(
            'Screen share resolution:',
            settings.width,
            'x',
            settings.height,
            '@',
            settings.frameRate,
            'fps'
          )

          // Handle when user stops sharing via browser UI
          videoTrack.addEventListener('ended', () => {
            console.log('Screen share stopped by user')
            setIsSharingScreen(false)
            screenShareTrackRef.current = null
          })

          // Publish the screen share track with ULTRA HIGH QUALITY encoding
          await roomRef.current.localParticipant.publishTrack(videoTrack, {
            name: 'screen',
            source: Track.Source.ScreenShare,
            // ULTRA HIGH QUALITY video encoding for crystal clear screen sharing
            videoEncoding: {
              maxBitrate: 10000000, // 10 Mbps - ultra high quality!
              maxFramerate: 30, // Smooth 30fps
            },
            // Use simulcast with predefined high-quality presets
            simulcast: true,
            videoSimulcastLayers: [
              // Use LiveKit's predefined presets for best compatibility
              VideoPresets.h1080, // 1080p High quality (3 Mbps baseline)
              VideoPresets.h720, // 720p Medium quality (fallback)
              VideoPresets.h540, // 540p Low quality (poor connection fallback)
            ],
            // Screen share specific optimizations
            screenShareEncoding: {
              maxBitrate: 10000000, // 10 Mbps for screen content
              maxFramerate: 30,
            },
          })

          screenShareTrackRef.current = videoTrack
          setIsSharingScreen(true)
          toast.success('Screen sharing started')
        } else {
          // Stop screen sharing
          if (screenShareTrackRef.current) {
            // Find and unpublish the screen share track
            const screenPubs = Array.from(
              roomRef.current.localParticipant.videoTrackPublications.values()
            ).filter(pub => pub.trackName === 'screen')

            for (const pub of screenPubs) {
              if (pub.track) {
                try {
                  await roomRef.current.localParticipant.unpublishTrack(pub.track)
                  pub.track.stop()
                } catch (err) {
                  console.warn('Error stopping track:', err)
                }
              }
            }

            // Stop the screen share track
            try {
              screenShareTrackRef.current.stop()
            } catch (err) {
              console.warn('Error stopping screen share track:', err)
            }
            screenShareTrackRef.current = null
          }
          setIsSharingScreen(false)
          toast.success('Screen sharing stopped')
        }
      } catch (err: unknown) {
        const error = err instanceof Error ? err : { name: undefined, message: 'Unknown error' }
        console.log('Screen share cancelled or failed:', error.name)

        if (error.name === 'NotAllowedError') {
          // User cancelled or denied permission - this is not an error, just log it
          console.log('Screen sharing cancelled by user')
          // Don't show error toast - user intentionally cancelled
        } else if (error.name === 'NotFoundError') {
          toast.error('No screen available to share')
        } else if (error.name === 'AbortError') {
          // User cancelled - don't show error
          console.log('Screen sharing aborted by user')
        } else {
          // Only show error for unexpected issues
          toast.error(error.message || 'Failed to start screen sharing')
        }

        // Make sure state is reset
        setIsSharingScreen(false)
        screenShareTrackRef.current = null

        // Don't throw error - it's been handled
      }
    },
    [isConnected]
  )

  // Start/stop recording (provider only)
  // Note: Recording must be done server-side via LiveKit API
  const toggleRecording = useCallback(
    async (
      enabled: boolean,
      appointmentId?: string,
      recordingType: 'audio' | 'video' = 'video'
    ) => {
      if (!roomRef.current) return

      setIsRecordingLoading(true)
      try {
        // Get Firebase auth token
        if (!auth) {
          throw new Error('Firebase Auth not initialized')
        }

        const user = auth.currentUser
        if (!user) {
          throw new Error('You must be signed in to record sessions')
        }

        const token = await user.getIdToken()

        if (enabled) {
          if (!appointmentId) {
            throw new Error('Appointment ID is required to start recording')
          }
          // Call API to start recording
          const response = await fetch(`/api/sessions/${appointmentId}/recording/start`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              roomName: roomRef.current.name,
              recordingType: recordingType,
            }),
          })

          if (!response.ok) {
            const error = await response.json()
            throw new Error(error.error || 'Failed to start recording')
          }

          setIsRecording(true)
          toast.success('Recording started')
        } else {
          if (!appointmentId) {
            throw new Error('Appointment ID is required to stop recording')
          }
          // Call API to stop recording
          const response = await fetch(`/api/sessions/${appointmentId}/recording/stop`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ roomName: roomRef.current.name }),
          })

          if (!response.ok) {
            const error = await response.json()
            throw new Error(error.error || 'Failed to stop recording')
          }

          setIsRecording(false)
          toast.success('Recording stopped')
        }
      } catch (err: unknown) {
        const error = err as { message?: string }
        console.error('Error toggling recording:', err)
        toast.error(error.message || 'Failed to toggle recording')
        throw err
      } finally {
        setIsRecordingLoading(false)
      }
    },
    []
  )

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect()
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(err => {
          console.warn('Error closing AudioContext:', err)
        })
      }
    }
  }, [disconnect])

  // Switch camera or microphone device
  const switchDevice = useCallback(
    async (
      audioDeviceId?: string,
      videoDeviceId?: string,
      videoFacingMode?: 'user' | 'environment'
    ) => {
      if (!roomRef.current || !isConnected) {
        throw new Error('Not connected to room')
      }

      try {
        const localParticipant = roomRef.current.localParticipant

        // Switch audio device (microphone)
        if (audioDeviceId && audioDeviceId !== 'none') {
          console.log('Switching audio device to:', audioDeviceId)
          const audioTrack = await createLocalAudioTrack({
            deviceId: audioDeviceId,
          })

          // Unpublish old audio track
          const existingAudioTrack = Array.from(
            localParticipant.audioTrackPublications.values()
          ).find(pub => pub.track)
          if (existingAudioTrack?.track) {
            try {
              await localParticipant.unpublishTrack(existingAudioTrack.track)
            } catch (error) {
              console.warn('Error unpublishing old audio track:', error)
            }
            try {
              if (typeof existingAudioTrack.track.stop === 'function') {
                existingAudioTrack.track.stop()
              }
            } catch (error) {
              console.warn('Error stopping old audio track:', error)
            }
          }

          // Publish new audio track
          await localParticipant.publishTrack(audioTrack)
          console.log('Audio device switched successfully')
        }

        // Switch video device (camera)
        if ((videoDeviceId && videoDeviceId !== 'none') || videoFacingMode) {
          console.log('Switching video device to:', videoDeviceId)
          const isMobile =
            typeof navigator !== 'undefined' &&
            /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
          const isIOS =
            typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)
          const resolution = isMobile
            ? { width: 960, height: 540, frameRate: 24 }
            : VideoPresets.h720.resolution
          const preferFacingMode = Boolean(videoFacingMode) && isMobile
          const sanitizedDeviceId = preferFacingMode
            ? undefined
            : videoDeviceId === 'default'
              ? undefined
              : videoDeviceId

          // Unpublish and stop old video track first to release camera
          const existingVideoTrack = Array.from(
            localParticipant.videoTrackPublications.values()
          ).find(
            pub =>
              pub.source !== Track.Source.ScreenShare && pub.trackName !== 'screen' && pub.track
          )
          if (existingVideoTrack?.track) {
            try {
              await localParticipant.unpublishTrack(existingVideoTrack.track)
            } catch (error) {
              console.warn('Error unpublishing old video track:', error)
            }
            try {
              if (typeof existingVideoTrack.track.stop === 'function') {
                existingVideoTrack.track.stop()
              }
            } catch (error) {
              console.warn('Error stopping old video track:', error)
            }
          }

          let videoTrack = null
          try {
            videoTrack = await createLocalVideoTrack({
              deviceId: sanitizedDeviceId,
              resolution,
              facingMode: preferFacingMode
                ? videoFacingMode
                : videoFacingMode || (isIOS ? 'user' : undefined),
            })
          } catch (error) {
            console.warn('Error starting selected camera, falling back to default:', error)
            videoTrack = await createLocalVideoTrack({
              resolution,
              facingMode: videoFacingMode || (isIOS ? 'user' : undefined),
            })
          }

          await localParticipant.publishTrack(videoTrack)
          console.log('Video device switched successfully')
        }

        toast.success('Device switched successfully')
      } catch (error: unknown) {
        const err = error as { message?: string }
        console.error('Error switching device:', error)
        toast.error('Failed to switch device: ' + (err.message || 'Unknown error'))
        throw error
      }
    },
    [isConnected]
  )

  return {
    room,
    isConnected,
    participants: Array.from(participants.values()),
    localParticipant,
    error,
    isRecording,
    isRecordingLoading,
    isSharingScreen,
    connect,
    disconnect,
    toggleVideo,
    toggleAudio,
    toggleScreenShare,
    toggleRecording,
    switchDevice,
  }
}
