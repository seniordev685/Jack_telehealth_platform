'use client'

import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { toast } from 'sonner'
import {
  Video,
  Send,
  Clock,
  Wifi,
  Circle,
  // AlertCircle,
  Calendar,
  ScreenShare,
  MicOff,
} from 'lucide-react'
import { format } from 'date-fns'
import { useAuth } from '@/lib/auth/context'
import { useSearchParams } from 'next/navigation'
import { useLiveKitRoom } from '@/hooks/use-livekit-room'
import {
  requestAllPermissions,
  getPermissionErrorMessage,
  getAvailableDevices,
} from '@/lib/permissions'
import {
  Track,
  RemoteTrackPublication,
  RemoteParticipant,
  LocalTrackPublication,
  Participant,
} from 'livekit-client'
import { PreJoinScreen } from '@/components/meeting/pre-join-screen'
import { WaitingRoom } from '@/components/meeting/waiting-room'
import { GoogleMeetControls } from '@/components/meeting/google-meet-controls'
import { RecordingsPanel } from '@/components/meeting/recordings-panel'
import { DeviceSettingsDialog } from '@/components/meeting/device-settings-dialog'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'

// Google Meet-style color palette
const AVATAR_COLORS = [
  '#1f77b4',
  '#ff7f0e',
  '#2ca02c',
  '#d62728',
  '#9467bd',
  '#8c564b',
  '#e377c2',
  '#7f7f7f',
  '#bcbd22',
  '#17becf',
]

function getInitials(name: string): string {
  if (!name) return 'U'
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return name.substring(0, 2).toUpperCase()
}

function getColorFromName(name: string): string {
  if (!name) return AVATAR_COLORS[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

interface Message {
  id: string
  from: string
  text: string
  time: string
  timestamp: Date
}

interface CareRoomSession {
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
    specialty?: string
    credentials?: string
  }
  scheduledAt: Date
  duration: number
  status: string
  roomId?: string
}

export function CareRoom() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()

  // Session state
  const [session, setSession] = useState<CareRoomSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionStatus, setSessionStatus] = useState<'waiting' | 'active' | 'ended'>('waiting')
  const [waitingForProvider, setWaitingForProvider] = useState(false)
  const [meetingPhase, setMeetingPhase] = useState<'pre-join' | 'waiting' | 'active'>('pre-join')
  interface AvailableMeeting {
    id: string
    name: string
    appointmentId?: string
    scheduledAt: string | Date
    status?: string
    providerName?: string
    providerAvatar?: string
    [key: string]: unknown
  }
  const [availableMeetings, setAvailableMeetings] = useState<AvailableMeeting[]>([])
  const [showMeetingSelector, setShowMeetingSelector] = useState(false)

  // UI state
  const [videoEnabled, setVideoEnabled] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [unreadMessages, setUnreadMessages] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [_showSettings, _setShowSettings] = useState(false)
  const [showDeviceSettings, setShowDeviceSettings] = useState(false)
  const [currentAudioDeviceId, setCurrentAudioDeviceId] = useState<string>('')
  const [currentVideoDeviceId, setCurrentVideoDeviceId] = useState<string>('')
  const [currentOutputDeviceId, setCurrentOutputDeviceId] = useState<string>('')
  const [preferredAudioDeviceId, setPreferredAudioDeviceId] = useState<string>('')
  const [preferredVideoDeviceId, setPreferredVideoDeviceId] = useState<string>('')
  const [preferredVideoFacingMode, setPreferredVideoFacingMode] = useState<
    'user' | 'environment' | undefined
  >(undefined)
  const [showEndCallDialog, setShowEndCallDialog] = useState(false)
  const [showPermissionDialog, setShowPermissionDialog] = useState(false)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [hasCamera, setHasCamera] = useState(true) // Assume camera exists initially
  const [hasMicrophone, setHasMicrophone] = useState(true) // Assume mic exists initially
  const [showRecordingsPanel, setShowRecordingsPanel] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  // LiveKit
  const [livekitToken, setLivekitToken] = useState<string | null>(null)
  const [wsUrl, setWsUrl] = useState<string>('')
  const [roomName, setRoomName] = useState<string>('')

  // Refs
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map())
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)
  const sessionTimeRef = useRef(0)
  const [sessionTime, setSessionTime] = useState(0)
  const initialDevicesAppliedRef = useRef(false)
  // Suppress "Provider joined" toast during the initial connect window — provider may
  // already be in the room when the patient first joins, which would fire a spurious
  // ParticipantConnected event.  We set this true just before calling connect() and
  // clear it after 3 s so that a provider joining *later* still shows the toast.
  const justConnectedRef = useRef(false)
  const justConnectedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleParticipantConnected = useCallback(
    (participant: RemoteParticipant) => {
      console.log('Participant connected:', participant.identity)
      if (participant.identity !== user?.uid) {
        setWaitingForProvider(false)
        setSessionStatus('active')
        // Only show toast if provider joined *after* patient was already in the room.
        // If justConnectedRef is true the patient just entered and provider was already
        // present — the "Provider admitted you!" toast already covers this case.
        if (!justConnectedRef.current) {
          toast.success('Provider joined the session')
        }
      }
    },
    [user?.uid]
  )

  const handleParticipantDisconnected = useCallback(
    (participant: RemoteParticipant) => {
      console.log('Participant disconnected:', participant.identity)
      if (participant.identity !== user?.uid) {
        // Clean up video/audio refs for the disconnected participant
        const pid = participant.identity
        const videoEl = videoRefs.current.get(pid)
        if (videoEl) {
          videoEl.srcObject = null
          videoRefs.current.delete(pid)
        }
        const screenEl = videoRefs.current.get(`${pid}-screenshare`)
        if (screenEl) {
          screenEl.srcObject = null
          videoRefs.current.delete(`${pid}-screenshare`)
        }
        const audioEl = audioRefs.current.get(pid)
        if (audioEl) {
          audioEl.pause()
          audioEl.srcObject = null
          audioEl.remove()
          audioRefs.current.delete(pid)
        }
        attachedTracksRef.current.delete(pid)
        attachedTracksRef.current.delete(`${pid}-screenshare`)

        setSessionStatus('waiting')
        toast.info('Provider left the session')
      }
    },
    [user?.uid]
  )

  // LiveKit room hook
  const {
    room,
    isConnected,
    participants,
    localParticipant,
    error: _livekitError,
    isRecording,
    isSharingScreen,
    connect,
    disconnect,
    toggleVideo: toggleVideoTrack,
    toggleAudio: toggleAudioTrack,
    toggleScreenShare: toggleScreenShareTrack,
    toggleRecording: _toggleRecording,
    switchDevice,
  } = useLiveKitRoom({
    wsUrl,
    token: livekitToken || '',
    roomName,
    telemetryContext: {
      appointmentId: session?.appointmentId,
      participantRole: 'patient',
    },
    onParticipantConnected: handleParticipantConnected,
    onParticipantDisconnected: handleParticipantDisconnected,
    onTrackSubscribed: (track, publication, participant) => {
      console.log(
        '[CareRoom] Track subscribed:',
        track.kind,
        participant.identity,
        'source:',
        publication.source
      )
      if (track.kind === 'video') {
        const isScreenShare =
          publication.source === Track.Source.ScreenShare || publication.trackName === 'screen'
        const trackKey = isScreenShare
          ? `${participant.identity}-screenshare`
          : participant.identity
        // Try to attach now; the ref callback will also attach when the element mounts.
        // Both paths are idempotent via attachedTracksRef Map.
        attachVideoTrack(track, trackKey)
      } else if (track.kind === 'audio') {
        attachAudioTrack(track, participant.identity)
      }
    },
  })

  // Track which video elements have tracks attached to allow cleanup
  const attachedTracksRef = useRef<Map<string, Track>>(new Map())

  // Attach video track to video element using LiveKit's native attach API
  const attachVideoTrack = useCallback((track: Track, key: string) => {
    const videoEl = videoRefs.current.get(key)
    if (!videoEl) {
      return
    }

    // Detach any previously attached track on this element
    const previousTrack = attachedTracksRef.current.get(key)
    if (previousTrack && previousTrack !== track) {
      try {
        previousTrack.detach(videoEl)
      } catch (_e) {
        // ignore
      }
    }

    if (attachedTracksRef.current.get(key) === track) {
      return // Already attached
    }

    attachedTracksRef.current.set(key, track)

    try {
      // Use LiveKit's native attach — sets srcObject, autoplay, playsInline correctly
      track.attach(videoEl)
      console.log('[CareRoom] Attached track to element:', key)
    } catch (error) {
      console.error('[CareRoom] Error attaching video track:', error)
      attachedTracksRef.current.delete(key)
    }
  }, [])

  // Clean up attached tracks when track is unsubscribed
  useEffect(() => {
    if (!room) return

    const handleTrackUnsubscribed = (
      track: Track,
      publication: RemoteTrackPublication,
      participant: RemoteParticipant
    ) => {
      if (track.kind === 'video') {
        const isScreenShare =
          publication.source === Track.Source.ScreenShare || publication.trackName === 'screen'
        const trackKey = isScreenShare
          ? `${participant.identity}-screenshare`
          : participant.identity
        const videoEl = videoRefs.current.get(trackKey)
        if (videoEl) {
          try {
            track.detach(videoEl)
          } catch (_e) {
            /* ignore */
          }
          videoEl.srcObject = null
          videoRefs.current.delete(trackKey)
        }
        attachedTracksRef.current.delete(trackKey)
      } else if (track.kind === 'audio') {
        // Remove audio element
        const audioEl = audioRefs.current.get(participant.identity)
        if (audioEl) {
          audioEl.pause()
          audioEl.srcObject = null
          audioEl.remove()
          audioRefs.current.delete(participant.identity)
        }
      }
    }

    room.on('trackUnsubscribed', handleTrackUnsubscribed)
    return () => {
      room.off('trackUnsubscribed', handleTrackUnsubscribed)
    }
  }, [room])

  // Cleanup audio elements on unmount
  useEffect(() => {
    return () => {
      audioRefs.current.forEach(audioEl => {
        audioEl.pause()
        audioEl.srcObject = null
        audioEl.remove()
      })
      audioRefs.current.clear()
    }
  }, [])

  // Attach audio track
  const attachAudioTrack = useCallback(
    (track: Track, participantId: string) => {
      console.log('Attaching audio track for:', participantId)

      requestAnimationFrame(() => {
        // Get or create audio element for this participant
        let audioEl = audioRefs.current.get(participantId)

        if (!audioEl) {
          // Create new audio element
          audioEl = document.createElement('audio')
          audioEl.autoplay = true
          audioRefs.current.set(participantId, audioEl)

          // Append to document (hidden)
          if (containerRef.current) {
            containerRef.current.appendChild(audioEl)
          }
        }

        try {
          // Attach the media stream
          if (track.mediaStream) {
            audioEl.srcObject = track.mediaStream
          } else if (track instanceof MediaStreamTrack) {
            const stream = new MediaStream([track])
            audioEl.srcObject = stream
          }

          // Ensure audio plays
          audioEl.muted = false // IMPORTANT: Don't mute remote audio!
          type AudioElementWithSinkId = HTMLAudioElement & {
            setSinkId?: (id: string) => Promise<void>
          }
          if (
            currentOutputDeviceId &&
            typeof (audioEl as AudioElementWithSinkId).setSinkId === 'function'
          ) {
            ;(audioEl as AudioElementWithSinkId)
              .setSinkId?.(currentOutputDeviceId)
              .catch((error: unknown) => {
                console.warn('Error setting audio output device:', error)
              })
          }
          const playPromise = audioEl.play()
          if (playPromise !== undefined) {
            playPromise
              .then(() => {
                console.log('Audio playing for:', participantId)
              })
              .catch(error => {
                console.error('Error playing audio:', error)
              })
          }
        } catch (error) {
          console.error('Error attaching audio track:', error)
        }
      })
    },
    [currentOutputDeviceId]
  )

  // Fetch available meetings when no appointmentId is provided
  const fetchAvailableMeetings = async () => {
    if (!user?.uid) return

    setLoading(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/dashboard/patient', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        throw new Error('Failed to fetch meetings')
      }

      const data = await response.json()
      const meetings = data.upcomingSessions || []

      // Filter for meetings that can be joined now
      const now = new Date()
      interface Meeting {
        scheduledAt: string | Date
        duration?: number
        status?: string
      }
      const joinableMeetings = meetings.filter((meeting: Meeting) => {
        const scheduledAt = new Date(meeting.scheduledAt)
        const duration = meeting.duration || 50
        const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)
        const fifteenMinutesBefore = new Date(scheduledAt.getTime() - 15 * 60 * 1000)

        return (
          now >= fifteenMinutesBefore &&
          now <= sessionExpiry &&
          (meeting.status === 'booked' || meeting.status === 'active')
        )
      })

      setAvailableMeetings(joinableMeetings)
      setShowMeetingSelector(true)
    } catch (error) {
      console.error('Error fetching available meetings:', error)
      setAvailableMeetings([])
      setShowMeetingSelector(true)
    } finally {
      setLoading(false)
    }
  }

  // Fetch session data
  useEffect(() => {
    const fetchSession = async () => {
      const appointmentId = searchParams.get('session') || searchParams.get('appointmentId')

      if (!user?.uid) {
        setLoading(false)
        return
      }

      if (!appointmentId) {
        // No appointment ID provided - fetch available meetings
        await fetchAvailableMeetings()
        return
      }

      setLoading(true)
      try {
        const response = await fetch(
          `/api/care-room?appointmentId=${encodeURIComponent(appointmentId)}&uid=${encodeURIComponent(user.uid)}`,
          {
            credentials: 'include',
          }
        )

        if (!response.ok) {
          throw new Error('Failed to fetch session')
        }

        const data = await response.json()
        if (data.session) {
          const sessionData: CareRoomSession = {
            ...data.session,
            scheduledAt: new Date(data.session.scheduledAt),
          }
          setSession(sessionData)

          if (data.session.messages) {
            setMessages(data.session.messages)
          }

          // Check if provider has joined
          if (data.session.status === 'active' && data.session.roomId) {
            setSessionStatus('active')
          } else {
            setWaitingForProvider(true)
            setSessionStatus('waiting')
          }
        }
      } catch (error) {
        console.error('Error fetching session:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchSession()
  }, [searchParams, user?.uid])

  // Handle join request (when user clicks "Ask to join")
  const handleRequestJoin = useCallback(async () => {
    if (!session?.appointmentId || !user?.uid) return

    try {
      const response = await fetch(
        `/api/sessions/${session.appointmentId}/join?userId=${user.uid}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        }
      )

      const data = await response.json()
      if (data.success) {
        setLivekitToken(data.livekitToken)
        setWsUrl(data.wsUrl)
        setRoomName(data.roomId)

        // Move to waiting phase
        setMeetingPhase('waiting')
        setWaitingForProvider(true)
        toast.info('Waiting for provider to admit you...')
      }
    } catch (error) {
      console.error('Error joining session:', error)
      toast.error('Failed to join session')
    }
  }, [session, user])

  // Join session (automatic on mount for backward compatibility)
  useEffect(() => {
    const _joinSession = async () => {
      if (!session?.appointmentId || !user?.uid) return
      if (meetingPhase !== 'pre-join') return // Don't auto-join if in new flow

      try {
        const response = await fetch(
          `/api/sessions/${session.appointmentId}/join?userId=${user.uid}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            credentials: 'include',
          }
        )

        const data = await response.json()
        if (data.success) {
          setLivekitToken(data.livekitToken)
          setWsUrl(data.wsUrl)
          setRoomName(data.roomId)
          setSessionStatus(data.sessionStatus === 'active' ? 'active' : 'waiting')

          if (data.sessionStatus !== 'active') {
            setWaitingForProvider(true)
            toast.info('Waiting for provider to join...')
          }
        }
      } catch (error) {
        console.error('Error joining session:', error)
        toast.error('Failed to join session')
      }
    }

    if (session && user && !livekitToken && meetingPhase === 'pre-join') {
      // Don't auto-join, let user click button
      // joinSession()
    }
  }, [session, user, livekitToken, meetingPhase])

  // Poll for session status changes when waiting for provider OR when still on pre-join screen
  useEffect(() => {
    if (!session?.appointmentId || !user?.uid) {
      return
    }
    // Poll when waiting for provider OR when patient hasn't clicked "Ask to join" yet
    if (!waitingForProvider && meetingPhase !== 'pre-join') {
      return
    }
    if (meetingPhase === 'active') return // Already admitted

    const checkSessionStatus = async () => {
      if (!user?.uid) {
        console.warn('[Patient Care Room] Cannot check session status - user.uid is missing')
        return
      }

      if (!session?.appointmentId) {
        console.warn('[Patient Care Room] Cannot check session status - appointmentId is missing')
        return
      }

      try {
        // Use URLSearchParams to ensure query params are properly encoded
        const url = new URL(`/api/sessions/${session.appointmentId}`, window.location.origin)
        url.searchParams.set('userId', user.uid)

        const finalUrl = url.toString()
        console.log('[Patient Care Room] Checking session status:', finalUrl, 'userId:', user.uid)

        const response = await fetch(finalUrl, {
          credentials: 'include',
        })

        if (response.ok) {
          const data = await response.json()
          if (data.success && data.session) {
            // Check if provider has started the session (admitted us)
            if (data.session.status === 'active') {
              console.log('[Patient Care Room] Provider admitted patient - joining automatically')
              setSessionStatus('active')
              setWaitingForProvider(false)

              // If we don't have a LiveKit token yet, call /join now to get one
              if (!livekitToken) {
                try {
                  const joinResponse = await fetch(
                    `/api/sessions/${session.appointmentId}/join?userId=${user.uid}`,
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                    }
                  )
                  const joinData = await joinResponse.json()
                  if (joinData.success) {
                    setLivekitToken(joinData.livekitToken)
                    setWsUrl(joinData.wsUrl)
                    setRoomName(joinData.roomId)
                  }
                } catch (joinError) {
                  console.error('[Patient Care Room] Error fetching LiveKit token:', joinError)
                }
              }

              setMeetingPhase('active')
              toast.success('Provider admitted you! Connecting to session...')
            }
          }
        } else {
          const errorData = await response.json().catch(() => ({}))
          console.error(
            '[Patient Care Room] Session status check failed:',
            response.status,
            errorData
          )
        }
      } catch (error) {
        console.error('[Patient Care Room] Error checking session status:', error)
      }
    }

    // Poll every 3 seconds when waiting
    const pollInterval = setInterval(checkSessionStatus, 3000)

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval)
      }
    }
  }, [session?.appointmentId, user, waitingForProvider, meetingPhase, livekitToken])

  // Connect to LiveKit when token is ready and session is active
  useEffect(() => {
    if (livekitToken && wsUrl && roomName && !isConnected && meetingPhase === 'active') {
      console.log('Connecting to LiveKit room...')
      // Mark as "just connected" so the ParticipantConnected event that fires for
      // participants already in the room doesn't show a spurious "Provider joined" toast.
      justConnectedRef.current = true
      if (justConnectedTimerRef.current) clearTimeout(justConnectedTimerRef.current)
      justConnectedTimerRef.current = setTimeout(() => {
        justConnectedRef.current = false
      }, 3000)
      connect()
    }
  }, [livekitToken, wsUrl, roomName, isConnected, connect, meetingPhase])

  // Re-attach remote tracks whenever we become active or gain a room connection.
  // This handles the case where onTrackSubscribed fired before the active-phase
  // video elements were mounted.
  useEffect(() => {
    if (meetingPhase !== 'active' || !room || !isConnected) return

    // Clear stale map entries so attachVideoTrack will re-attach to fresh DOM elements
    attachedTracksRef.current.clear()

    // Re-attach all already-subscribed remote tracks after a single rAF
    // so the DOM elements (rendered in the active phase) are guaranteed to exist.
    requestAnimationFrame(() => {
      room.remoteParticipants.forEach(participant => {
        participant.trackPublications.forEach(publication => {
          if (!publication.track) return
          if (publication.track.kind === 'video') {
            const isScreenShare =
              publication.source === Track.Source.ScreenShare || publication.trackName === 'screen'
            const trackKey = isScreenShare
              ? `${participant.identity}-screenshare`
              : participant.identity
            attachVideoTrack(publication.track, trackKey)
          } else if (publication.track.kind === 'audio') {
            attachAudioTrack(publication.track, participant.identity)
          }
        })
      })
    })
  }, [meetingPhase, room, isConnected, attachVideoTrack, attachAudioTrack])

  // Apply initial video/audio state after connection
  useEffect(() => {
    if (isConnected && localParticipant) {
      const applyInitialDevices = async () => {
        const videoPubs = Array.from(localParticipant.videoTrackPublications.values())
        const hasVideoTrack = videoPubs.some(pub => pub.track && pub.track.kind === 'video')

        if (videoEnabled && !hasVideoTrack && hasCamera) {
          if (
            !initialDevicesAppliedRef.current &&
            (preferredVideoDeviceId || preferredVideoFacingMode)
          ) {
            await switchDevice(
              undefined,
              preferredVideoDeviceId || 'default',
              preferredVideoFacingMode
            )
          } else {
            await toggleVideoTrack(true)
          }
        } else if (!videoEnabled && hasVideoTrack) {
          await toggleVideoTrack(false)
        }

        const audioPubs = Array.from(localParticipant.audioTrackPublications.values())
        const hasAudioTrack = audioPubs.some(pub => pub.track && pub.track.kind === 'audio')

        if (audioEnabled && !hasAudioTrack && hasMicrophone) {
          if (!initialDevicesAppliedRef.current && preferredAudioDeviceId) {
            await switchDevice(preferredAudioDeviceId, undefined)
          } else {
            await toggleAudioTrack(true)
          }
        } else if (!audioEnabled && hasAudioTrack) {
          await toggleAudioTrack(false)
        }

        initialDevicesAppliedRef.current = true
      }

      applyInitialDevices().catch(err => {
        console.warn('Failed to apply initial devices:', err)
      })
    }
  }, [
    isConnected,
    localParticipant,
    videoEnabled,
    audioEnabled,
    hasCamera,
    hasMicrophone,
    preferredAudioDeviceId,
    preferredVideoDeviceId,
    preferredVideoFacingMode,
    toggleVideoTrack,
    toggleAudioTrack,
    switchDevice,
  ])

  // Check available devices on mount
  useEffect(() => {
    const checkDevices = async () => {
      const devices = await getAvailableDevices()
      setHasCamera(devices.hasCamera)
      setHasMicrophone(devices.hasMicrophone)
      // Don't auto-enable - respect the user's choice from pre-join screen
    }
    checkDevices()
  }, [isConnected])

  // Request permissions and enable media
  const requestPermissionsAndEnable = useCallback(async () => {
    try {
      const result = await requestAllPermissions()

      // Only require microphone, camera is optional
      if (!result.microphone) {
        setPermissionError('Microphone permission is required for audio calls')
        setShowPermissionDialog(true)
        return
      }

      // Enable video only if camera is available and permission granted
      if (result.camera && hasCamera) {
        try {
          await toggleVideoTrack(true)
          setVideoEnabled(true)
        } catch (error: unknown) {
          // If video fails, continue with audio only
          if (error instanceof Error && error.name === 'NotFoundError') {
            console.warn('Camera not available, continuing with audio only')
            setHasCamera(false)
          }
        }
      }

      // Always try to enable microphone
      if (result.microphone && hasMicrophone) {
        try {
          await toggleAudioTrack(true)
          setAudioEnabled(true)
        } catch (error) {
          console.warn('Failed to enable microphone:', error)
        }
      }
    } catch (error: unknown) {
      // Only show error if it's not a device not found error
      if (!(error instanceof Error && error.name === 'NotFoundError')) {
        const errorMsg = getPermissionErrorMessage(error)
        setPermissionError(errorMsg)
        setShowPermissionDialog(true)
      }
    }
  }, [toggleVideoTrack, toggleAudioTrack, hasCamera, hasMicrophone])

  // Toggle video
  const handleVideoToggle = useCallback(async () => {
    // Don't allow enabling if no camera
    if (!videoEnabled && !hasCamera) {
      toast.info('No camera available. You can still participate with audio.')
      return
    }

    try {
      if (!videoEnabled) {
        // Request permission first
        const hasPermission = await requestAllPermissions()
        if (!hasPermission.camera) {
          if (!hasCamera) {
            toast.info('No camera available. You can still participate with audio.')
            return
          }
          setPermissionError('Camera permission is required')
          setShowPermissionDialog(true)
          return
        }
      }
      await toggleVideoTrack(!videoEnabled)
      setVideoEnabled(!videoEnabled)
    } catch (error: unknown) {
      // Don't show error for NotFoundError - just inform user
      if (error instanceof Error && error.name === 'NotFoundError') {
        toast.info('Camera not available. You can still participate with audio.')
        setHasCamera(false)
      } else {
        toast.error(getPermissionErrorMessage(error))
      }
    }
  }, [videoEnabled, toggleVideoTrack, hasCamera])

  // Toggle audio
  const handleAudioToggle = useCallback(async () => {
    try {
      if (!audioEnabled) {
        const hasPermission = await requestAllPermissions()
        if (!hasPermission.microphone) {
          setPermissionError('Microphone permission is required')
          setShowPermissionDialog(true)
          return
        }
      }
      await toggleAudioTrack(!audioEnabled)
      setAudioEnabled(!audioEnabled)
    } catch (error: unknown) {
      toast.error(getPermissionErrorMessage(error))
    }
  }, [audioEnabled, toggleAudioTrack])

  // Force re-render when local tracks change
  const [localTracksVersion, setLocalTracksVersion] = useState(0)

  useEffect(() => {
    if (!localParticipant) return

    const updateLocalTracks = () => {
      setLocalTracksVersion(prev => prev + 1)
    }

    localParticipant.on('trackPublished', updateLocalTracks)
    localParticipant.on('trackUnpublished', updateLocalTracks)

    return () => {
      localParticipant.off('trackPublished', updateLocalTracks)
      localParticipant.off('trackUnpublished', updateLocalTracks)
    }
  }, [localParticipant])

  // All participants (including local) - MOVED HERE to fix initialization order
  const allParticipants = useMemo(() => {
    const all = participants.map(p => ({
      identity: p.identity,
      name: p.name,
      videoTrack: p.videoTrack,
      screenShareTrack: p.screenShareTrack,
      audioTrack: p.audioTrack,
      isSpeaking: p.isSpeaking,
      audioLevel: p.audioLevel,
    }))

    // Add local participant
    if (localParticipant) {
      // Get camera track (not screen share)
      const cameraPub = Array.from(localParticipant.videoTrackPublications.values()).find(
        (pub: LocalTrackPublication) =>
          pub.source !== Track.Source.ScreenShare && pub.trackName !== 'screen'
      )

      // Get screen share track
      const screenSharePub = Array.from(localParticipant.videoTrackPublications.values()).find(
        (pub: LocalTrackPublication) =>
          pub.source === Track.Source.ScreenShare || pub.trackName === 'screen'
      )

      const audioPub = Array.from(localParticipant.audioTrackPublications.values())[0]

      all.push({
        identity: localParticipant.identity,
        name: localParticipant.name || 'You',
        videoTrack: cameraPub?.track,
        screenShareTrack: screenSharePub?.track,
        audioTrack: audioPub?.track,
        isSpeaking: false,
        audioLevel: 0,
      })
    }
    return all
  }, [participants, localParticipant, localTracksVersion])

  // Detect if anyone is sharing screen (local or remote)
  const screenShareParticipant = useMemo(() => {
    // Check all participants for screen share tracks
    return allParticipants.find(p => p.screenShareTrack)
  }, [allParticipants])

  // Toggle screen share
  const [isSharingScreenState, setIsSharingScreenState] = useState(false)
  const [lastScreenShareState, setLastScreenShareState] = useState(false)

  const handleScreenShareToggle = useCallback(async () => {
    try {
      await toggleScreenShareTrack(!isSharingScreenState)
      setIsSharingScreenState(!isSharingScreenState)
    } catch (error: unknown) {
      console.error('Screen share error:', error)
      // Error is already handled in the hook
    }
  }, [isSharingScreenState, toggleScreenShareTrack])

  // Handle device changes
  const handleDeviceChange = useCallback(
    async (
      audioDeviceId: string,
      videoDeviceId: string,
      videoFacingMode?: 'user' | 'environment'
    ) => {
      try {
        await switchDevice(audioDeviceId, videoDeviceId, videoFacingMode)
        setCurrentAudioDeviceId(audioDeviceId)
        setCurrentVideoDeviceId(videoDeviceId)
      } catch (error: unknown) {
        console.error('Error changing devices:', error)
        throw error // Re-throw so dialog can show error
      }
    },
    [switchDevice]
  )

  const handleOutputDeviceChange = useCallback(async (outputDeviceId: string) => {
    if (!outputDeviceId) return

    type HTMLMediaElementWithSinkId = HTMLMediaElement & {
      setSinkId?: (id: string) => Promise<void>
    }
    const supportsSinkId =
      typeof (HTMLMediaElement.prototype as HTMLMediaElementWithSinkId).setSinkId === 'function'

    if (!supportsSinkId) {
      return
    }

    const audioElements = Array.from(audioRefs.current.values())
    try {
      await Promise.all(
        audioElements.map(el =>
          (el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId?.(
            outputDeviceId
          )
        )
      )
    } catch (error: unknown) {
      const err = error as { name?: string; message?: string }
      const errorName = err?.name || ''
      const errorMessage = String(err?.message || '')
      if (
        errorName === 'NotSupportedError' ||
        errorName === 'SecurityError' ||
        errorMessage.toLowerCase().includes('not allowed')
      ) {
        return
      }
      console.warn('Speaker selection failed:', error)
      return
    }

    setCurrentOutputDeviceId(outputDeviceId)
  }, [])

  // Track the current video track to prevent unnecessary re-attachments
  const localVideoTrackRef = useRef<Track | null>(null)

  // Attach local video track when it changes (e.g., camera toggled on/off)
  useEffect(() => {
    if (!localParticipant || !user?.uid) return

    const localParticipantData = allParticipants.find(p => p.identity === user.uid)
    if (!localParticipantData) return

    const localVideoEl = videoRefs.current.get(user.uid)
    if (!localVideoEl) return

    const currentTrack = localParticipantData.videoTrack
    const trackKey = user.uid // key used in attachedTracksRef and videoRefs

    // Only re-attach if the track actually changed
    if (currentTrack !== localVideoTrackRef.current) {
      localVideoTrackRef.current = currentTrack || null

      // If we have a video track, attach it
      if (currentTrack) {
        // attachVideoTrack is idempotent — skips if same track already attached
        attachVideoTrack(currentTrack, trackKey)
        console.log('Local video track attached to video element')
      } else {
        // Clear the video element if track is removed
        const prevTrack = attachedTracksRef.current.get(trackKey)
        if (prevTrack) {
          try {
            prevTrack.detach(localVideoEl)
          } catch (_e) {
            /* ignore */
          }
          localVideoEl.srcObject = null
          attachedTracksRef.current.delete(trackKey)
          console.log('Local video track removed from video element')
        }
      }
    }
  }, [allParticipants, localParticipant, user?.uid])

  // Fix black screen after screen share stops
  useEffect(() => {
    if (lastScreenShareState && !isSharingScreen) {
      console.log('Screen share stopped - refreshing video tracks')

      // Wait a moment for tracks to settle
      setTimeout(() => {
        // Refresh all video tracks by clearing the Map and re-attaching
        allParticipants.forEach(participant => {
          if (participant.videoTrack) {
            const trackKey = participant.identity
            // Clear the attached state to force re-attachment
            attachedTracksRef.current.delete(trackKey)
            attachVideoTrack(participant.videoTrack, trackKey)
          }
        })
      }, 500)
    }
    setLastScreenShareState(isSharingScreen)
  }, [isSharingScreen, allParticipants, lastScreenShareState])

  // Session timer
  useEffect(() => {
    if (sessionStatus === 'active') {
      const interval = setInterval(() => {
        sessionTimeRef.current += 1
        setSessionTime(sessionTimeRef.current)
      }, 1000)
      return () => clearInterval(interval)
    }
  }, [sessionStatus])

  // Fullscreen handling
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // Detect mobile viewport
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 640)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  const handleFullscreen = async () => {
    if (!containerRef.current) return
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch (error) {
      console.error('Error toggling fullscreen:', error)
    }
  }

  // Send message
  const handleSendMessage = useCallback(() => {
    if (!message.trim() || !room) return

    const newMessage: Message = {
      id: Date.now().toString(),
      from: 'You',
      text: message.trim(),
      time: format(new Date(), 'h:mm a'),
      timestamp: new Date(),
    }

    setMessages(prev => [...prev, newMessage])
    setMessage('')

    // Send via LiveKit data channel
    room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(newMessage)), {
      reliable: true,
    })
  }, [message, room])

  // Handle incoming messages
  useEffect(() => {
    if (!room) return

    const handleData = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      _topic?: string,
      _encryptionType?: unknown
    ) => {
      try {
        const message = JSON.parse(new TextDecoder().decode(payload))
        const participantName = participant?.name || 'Provider'
        setMessages(prev => [...prev, { ...message, from: participantName }])

        // Increment unread count if chat is closed
        if (!chatOpen) {
          setUnreadMessages(prev => prev + 1)
        }
      } catch (error) {
        console.error('Error parsing message:', error)
      }
    }

    room.on('dataReceived', handleData)
    return () => {
      room.off('dataReceived', handleData)
    }
  }, [room, chatOpen])

  // Clear unread messages when chat is opened
  useEffect(() => {
    if (chatOpen) {
      setUnreadMessages(0)
    }
  }, [chatOpen])

  // End call
  const handleEndCall = async () => {
    // Capture appointmentId before clearing session state
    const appointmentId = session?.appointmentId

    // Disconnect from LiveKit FIRST so the room can cleanly tear down
    // while its internal participant map is still consistent
    await disconnect()

    // Now safe to clear UI state
    setSessionStatus('ended')
    setWaitingForProvider(false)
    setMeetingPhase('active')
    setSession(null)

    // Mark session as needs_note so the dashboard no longer shows a "Join" button
    if (appointmentId) {
      try {
        await fetch('/api/appointments/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appointmentId }),
        })
      } catch (err) {
        console.error('[Care Room] Failed to complete appointment on patient leave:', err)
      }
    }
    router.push('/dashboard/patient')
  }

  // Get provider initials and color (must be called unconditionally to follow Rules of Hooks)
  const _providerInitials = useMemo(
    () => (session?.provider?.displayName ? getInitials(session.provider.displayName) : ''),
    [session?.provider?.displayName]
  )
  const _providerColor = useMemo(
    () =>
      session?.provider?.displayName
        ? getColorFromName(session.provider.displayName)
        : AVATAR_COLORS[0],
    [session?.provider?.displayName]
  )

  // Note: allParticipants and screenShareParticipant moved earlier in the code
  // to fix initialization order issue

  // Show loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-8rem)]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading session...</p>
        </div>
      </div>
    )
  }

  // Show meeting selector if no appointmentId was provided
  if (showMeetingSelector) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-8rem)] p-6">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Video className="h-5 w-5" />
              Your Sessions
            </CardTitle>
            <CardDescription>
              {availableMeetings.length > 0
                ? 'Select a session to join'
                : 'You have no active or upcoming sessions'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {availableMeetings.length > 0 ? (
              <div className="space-y-3">
                {availableMeetings.map(meeting => {
                  const scheduledAt = new Date(meeting.scheduledAt)
                  const now = new Date()
                  const isActive = meeting.status === 'active'
                  const minutesUntilStart = Math.floor(
                    (scheduledAt.getTime() - now.getTime()) / (1000 * 60)
                  )

                  return (
                    <div
                      key={String(meeting.appointmentId || meeting.id)}
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <Avatar className="h-12 w-12">
                          <AvatarImage
                            src={String(meeting.providerAvatar || '')}
                            alt={String(meeting.providerName || 'Provider')}
                          />
                          <AvatarFallback>
                            {String(meeting.providerName || 'P').charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">{meeting.providerName}</p>
                          <p className="text-sm text-muted-foreground">
                            {isActive ? (
                              <span className="text-green-600 font-medium">● Active now</span>
                            ) : minutesUntilStart <= 0 ? (
                              <span className="text-orange-600 font-medium">Starting now</span>
                            ) : (
                              `Starts in ${minutesUntilStart} minute${minutesUntilStart !== 1 ? 's' : ''}`
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {scheduledAt.toLocaleString('en-US', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>
                      <Button
                        onClick={() =>
                          router.push(
                            `/dashboard/patient/care-room?appointmentId=${meeting.appointmentId}`
                          )
                        }
                        className="gap-2"
                      >
                        <Video className="h-4 w-4" />
                        {isActive ? 'Join Now' : 'Join Early'}
                      </Button>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="text-center py-12">
                <Video className="h-16 w-16 mx-auto text-muted-foreground/50 mb-4" />
                <h3 className="text-lg font-medium mb-2">No Active Sessions</h3>
                <p className="text-sm text-muted-foreground mb-6">
                  You don't have any sessions that are active or starting soon.
                </p>
                <Button onClick={() => router.push('/dashboard/patient/appointments')}>
                  <Calendar className="mr-2 h-4 w-4" />
                  View Appointments
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  // Show error state if no session
  if (!session) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-8rem)]">
        <div className="text-center">
          <p className="text-lg font-semibold text-foreground mb-2">No active session found</p>
          <p className="text-muted-foreground mb-4">Please check your appointment details.</p>
          <Button onClick={() => router.push('/dashboard/patient/appointments')}>
            View Appointments
          </Button>
        </div>
      </div>
    )
  }

  // Pre-join screen
  if (meetingPhase === 'pre-join') {
    return (
      <TooltipProvider>
        <PreJoinScreen
          userName={user?.displayName || 'Patient'}
          otherPartyName={session?.provider?.displayName}
          userRole="patient"
          onJoin={handleRequestJoin}
          onEnableMedia={async (video: boolean, audio: boolean) => {
            // Set initial video/audio state from pre-join screen
            setVideoEnabled(video)
            setAudioEnabled(audio)
          }}
          onDeviceSelectionChange={(audioDeviceId, videoDeviceId, facingMode) => {
            setPreferredAudioDeviceId(audioDeviceId)
            setPreferredVideoDeviceId(videoDeviceId)
            setPreferredVideoFacingMode(facingMode)
          }}
        />
      </TooltipProvider>
    )
  }

  // Waiting room
  if (meetingPhase === 'waiting') {
    return (
      <TooltipProvider>
        <WaitingRoom
          userName={user?.displayName || 'Patient'}
          providerName={session?.provider?.displayName}
        />
      </TooltipProvider>
    )
  }

  // Active meeting
  return (
    <TooltipProvider>
      <div
        ref={containerRef}
        data-video-room
        className="h-screen max-h-screen flex flex-col overflow-y-auto md:overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-2 sm:mb-4 px-2 sm:px-0">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-bold">Care Room</h1>
            <Badge variant="secondary" className="bg-green-500/20 text-green-600 text-xs">
              <span className="mr-1.5 h-2 w-2 rounded-full bg-green-500 animate-pulse inline-block"></span>
              {sessionStatus === 'active' ? 'In Session' : 'Connecting...'}
            </Badge>
            {isRecording && (
              <Badge variant="destructive" className="text-xs">
                <Circle className="mr-1 h-2 w-2 fill-current" />
                Recording
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm text-muted-foreground">
              <Clock className="h-3 w-3 sm:h-4 sm:w-4" />
              <span>{format(new Date(sessionTime * 1000), 'mm:ss')}</span>
            </div>
            <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm text-green-600">
              <Wifi className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">
                {isConnected ? 'Connected' : 'Connecting...'}
              </span>
            </div>
          </div>
        </div>

        {/* Main content area */}
        <div
          className="flex-1 grid gap-2 sm:gap-4 overflow-y-auto md:overflow-hidden"
          style={{ gridTemplateColumns: chatOpen ? '1fr minmax(0, 350px)' : '1fr' }}
        >
          {/* Video grid - Google Meet style */}
          <Card className="relative overflow-hidden bg-black">
            <CardContent className="p-0 h-full overflow-hidden">
              <div className="relative h-full w-full flex items-center justify-center pb-16 sm:pb-24">
                {/* Participant grid - Fullscreen mode when screen sharing */}
                {allParticipants.length > 0 ? (
                  screenShareParticipant ? (
                    // Fullscreen screen share layout
                    <div className="w-full h-full flex flex-col gap-2 p-2">
                      {/* Main screen share video - takes up most space */}
                      <div className="flex-1 bg-gray-900 rounded-lg overflow-hidden relative">
                        <video
                          ref={el => {
                            if (el) {
                              const trackId = `${screenShareParticipant.identity}-screenshare`
                              videoRefs.current.set(trackId, el)
                              if (screenShareParticipant.screenShareTrack) {
                                attachVideoTrack(screenShareParticipant.screenShareTrack, trackId)
                              }
                            }
                          }}
                          autoPlay
                          playsInline
                          muted={screenShareParticipant.identity === user?.uid}
                          className="w-full h-full object-contain"
                        />
                        {/* Screen sharer badge */}
                        <div className="absolute top-4 left-4 bg-blue-600 text-white px-3 py-1 rounded text-sm font-medium">
                          <ScreenShare className="inline-block h-4 w-4 mr-2" />
                          {screenShareParticipant.name} is presenting
                        </div>
                      </div>

                      {/* Thumbnails of other participants - show camera, not screen share */}
                      <div className="flex gap-2 h-32">
                        {allParticipants
                          .filter(p => p.identity !== screenShareParticipant.identity)
                          .map(participant => {
                            // Use camera track for thumbnails, not screen share
                            const hasVideo = !!participant.videoTrack
                            const isLocal = participant.identity === user?.uid
                            const initials = getInitials(participant.name)
                            const color = getColorFromName(participant.name)
                            const avatarUrl = isLocal
                              ? user?.photoURL
                              : session?.provider?.avatarUrl

                            return (
                              <div
                                key={participant.identity}
                                className="relative bg-gray-900 rounded-lg overflow-hidden aspect-video h-full"
                              >
                                {hasVideo ? (
                                  <video
                                    ref={el => {
                                      if (el) {
                                        videoRefs.current.set(participant.identity, el)
                                        if (participant.videoTrack) {
                                          attachVideoTrack(
                                            participant.videoTrack,
                                            participant.identity
                                          )
                                        }
                                      }
                                    }}
                                    autoPlay
                                    playsInline
                                    muted={isLocal}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div
                                    className="w-full h-full flex items-center justify-center"
                                    style={{ backgroundColor: avatarUrl ? '#1f2937' : color }}
                                  >
                                    {avatarUrl ? (
                                      <img
                                        src={avatarUrl}
                                        alt={participant.name}
                                        className="w-16 h-16 rounded-full object-cover border-2 border-white/20"
                                      />
                                    ) : (
                                      <span className="text-2xl font-semibold text-white select-none">
                                        {initials}
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="absolute bottom-1 left-1 bg-black/60 text-white px-1 py-0.5 rounded text-xs">
                                  {participant.name} {isLocal && '(You)'}
                                </div>

                                {!participant.audioTrack && (
                                  <div className="absolute top-1 left-1 bg-red-500 text-white p-0.5 rounded">
                                    <MicOff className="h-3 w-3" />
                                  </div>
                                )}
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  ) : (
                    // Google Meet style layout - remote participant large, local small in corner
                    <div className="relative w-full h-full">
                      {allParticipants.map(participant => {
                        // Use camera track (not screen share) for main view
                        const hasVideo = !!participant.videoTrack
                        const isLocal = participant.identity === user?.uid
                        const initials = getInitials(participant.name)
                        const color = getColorFromName(participant.name)

                        // Get avatar URL - for provider, use session data; for local, use user data
                        const avatarUrl = isLocal ? user?.photoURL : session?.provider?.avatarUrl

                        // Large view for remote participant, small PiP for local
                        if (!isLocal) {
                          // Remote participant - LARGE (takes full container)
                          return (
                            <div
                              key={participant.identity}
                              className="absolute inset-0 bg-gray-900"
                            >
                              {hasVideo ? (
                                <video
                                  ref={el => {
                                    if (el && participant.videoTrack) {
                                      videoRefs.current.set(participant.identity, el)
                                      attachVideoTrack(participant.videoTrack, participant.identity)
                                    }
                                  }}
                                  autoPlay
                                  playsInline
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex items-center justify-center"
                                  style={{ backgroundColor: avatarUrl ? '#1f2937' : color }}
                                >
                                  {avatarUrl ? (
                                    <img
                                      src={avatarUrl}
                                      alt={participant.name}
                                      className="w-48 h-48 rounded-full object-cover border-4 border-white/20"
                                    />
                                  ) : (
                                    <span className="text-9xl font-semibold text-white select-none">
                                      {initials}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Name badge */}
                              <div className="absolute bottom-4 left-4 bg-black/70 text-white px-3 py-1.5 rounded-lg text-base font-medium">
                                {participant.name}
                              </div>

                              {/* Muted indicator */}
                              {!participant.audioTrack && (
                                <div className="absolute top-4 left-4 bg-red-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-2">
                                  <MicOff className="h-4 w-4" />
                                  <span className="text-sm font-medium">Muted</span>
                                </div>
                              )}
                            </div>
                          )
                        } else {
                          // Local participant - SMALL PiP in bottom-right corner
                          return (
                            <div
                              key={participant.identity}
                              className="absolute bottom-2 right-2 sm:bottom-4 sm:right-4 w-32 h-20 sm:w-64 sm:h-36 bg-gray-900 rounded-lg overflow-hidden border-2 border-white/20 shadow-2xl z-10"
                            >
                              {hasVideo ? (
                                <video
                                  ref={el => {
                                    if (el) {
                                      videoRefs.current.set(participant.identity, el)
                                      if (participant.videoTrack) {
                                        attachVideoTrack(
                                          participant.videoTrack,
                                          participant.identity
                                        )
                                      }
                                    }
                                  }}
                                  autoPlay
                                  playsInline
                                  muted={true}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex items-center justify-center"
                                  style={{ backgroundColor: avatarUrl ? '#1f2937' : color }}
                                >
                                  {avatarUrl ? (
                                    <img
                                      src={avatarUrl}
                                      alt={participant.name}
                                      className="w-20 h-20 rounded-full object-cover border-2 border-white/20"
                                    />
                                  ) : (
                                    <span className="text-4xl font-semibold text-white select-none">
                                      {initials}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Name badge */}
                              <div className="absolute bottom-2 left-2 bg-black/70 text-white px-2 py-1 rounded text-xs font-medium">
                                You
                              </div>

                              {/* Audio muted indicator */}
                              {!participant.audioTrack && (
                                <div className="absolute top-2 left-2 bg-red-500 text-white p-1 rounded">
                                  <MicOff className="h-3 w-3" />
                                </div>
                              )}
                            </div>
                          )
                        }
                      })}
                    </div>
                  )
                ) : (
                  <div className="text-center text-white">
                    <p className="text-lg">No participants yet</p>
                  </div>
                )}

                {/* Google Meet Controls */}
                <GoogleMeetControls
                  videoEnabled={videoEnabled}
                  audioEnabled={audioEnabled}
                  isSharingScreen={isSharingScreen}
                  chatOpen={chatOpen}
                  isFullscreen={isFullscreen}
                  unreadMessages={unreadMessages}
                  hasCamera={hasCamera}
                  hasMicrophone={hasMicrophone}
                  showRecordingsButton={true}
                  onVideoToggle={handleVideoToggle}
                  onAudioToggle={handleAudioToggle}
                  onScreenShareToggle={handleScreenShareToggle}
                  onChatToggle={() => setChatOpen(!chatOpen)}
                  onFullscreenToggle={handleFullscreen}
                  onRecordingsToggle={() => setShowRecordingsPanel(true)}
                  onSettingsClick={() => setShowDeviceSettings(true)}
                  onEndCall={() => setShowEndCallDialog(true)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Chat sidebar - Desktop */}
          {chatOpen && (
            <Card className="hidden sm:flex sm:flex-col">
              <div className="p-4 border-b">
                <h3 className="font-semibold">Session Chat</h3>
              </div>
              <CardContent className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map(msg => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.from === 'You' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-lg px-3 py-2 ${
                        msg.from === 'You' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                      }`}
                    >
                      <p className="text-sm">{msg.text}</p>
                    </div>
                    <span className="text-xs text-muted-foreground mt-1">{msg.time}</span>
                  </div>
                ))}
              </CardContent>
              <div className="p-4 border-t">
                <div className="flex gap-2">
                  <Input
                    placeholder="Type a message..."
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    onKeyPress={e => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                  />
                  <Button size="icon" onClick={handleSendMessage} disabled={!message.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Permission dialog */}
        <Dialog open={showPermissionDialog} onOpenChange={setShowPermissionDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Permission Required</DialogTitle>
              <DialogDescription>
                {permissionError ||
                  'Camera and microphone permissions are required for video calls.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => setShowPermissionDialog(false)}>Cancel</Button>
              <Button onClick={requestPermissionsAndEnable}>Grant Permissions</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* End call dialog */}
        <Dialog open={showEndCallDialog} onOpenChange={setShowEndCallDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>End Session?</DialogTitle>
              <DialogDescription>Are you sure you want to end this session?</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowEndCallDialog(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleEndCall}>
                End Session
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Chat Sheet - Mobile */}
        <Sheet
          open={chatOpen && isMobile}
          onOpenChange={open => {
            // Only update state on mobile
            if (isMobile) {
              setChatOpen(open)
            }
          }}
        >
          <SheetContent side="bottom" className="h-[80vh] sm:hidden flex flex-col p-0">
            <SheetHeader className="px-4 pt-4 pb-2 border-b">
              <SheetTitle>Session Chat</SheetTitle>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map(msg => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.from === 'You' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-lg px-3 py-2 ${
                      msg.from === 'You' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                    }`}
                  >
                    <p className="text-sm">{msg.text}</p>
                  </div>
                  <span className="text-xs text-muted-foreground mt-1">{msg.time}</span>
                </div>
              ))}
            </div>
            <div className="p-4 border-t">
              <div className="flex gap-2">
                <Input
                  placeholder="Type a message..."
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  onKeyPress={e => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                />
                <Button size="icon" onClick={handleSendMessage} disabled={!message.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>

        {/* Recordings Panel */}
        <Sheet open={showRecordingsPanel} onOpenChange={setShowRecordingsPanel}>
          <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Session Recordings</SheetTitle>
            </SheetHeader>
            <div className="mt-6">
              {session?.appointmentId && <RecordingsPanel appointmentId={session.appointmentId} />}
            </div>
          </SheetContent>
        </Sheet>

        {/* Device Settings Dialog */}
        <DeviceSettingsDialog
          open={showDeviceSettings}
          onOpenChange={setShowDeviceSettings}
          currentAudioDeviceId={currentAudioDeviceId}
          currentVideoDeviceId={currentVideoDeviceId}
          currentOutputDeviceId={currentOutputDeviceId}
          onDeviceChange={handleDeviceChange}
          onOutputDeviceChange={handleOutputDeviceChange}
        />
      </div>
    </TooltipProvider>
  )
}
