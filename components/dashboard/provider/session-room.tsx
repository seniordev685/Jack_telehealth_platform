'use client'

import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
// import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
  AlertCircle,
  CircleDot,
  ScreenShare,
  MicOff,
  Mic,
  Loader2,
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
// import { ParticipantPanel } from '@/components/meeting/participant-panel'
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

interface SessionRoomData {
  appointmentId: string
  patient: {
    displayName: string
    avatarUrl?: string
    email?: string
    phone?: string
  }
  scheduledAt: Date
  duration: number
  status: string
  roomId?: string
}

export function ProviderSessionRoom() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()

  // Session state
  const [session, setSession] = useState<SessionRoomData | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionStatus, setSessionStatus] = useState<'waiting' | 'active' | 'ended'>('waiting')
  const [_patientWaiting, setPatientWaiting] = useState(false)
  const [meetingPhase, setMeetingPhase] = useState<'pre-join' | 'active'>('pre-join')
  interface WaitingParticipant {
    identity: string
    name: string
    timestamp: Date
  }
  const [waitingParticipants, setWaitingParticipants] = useState<WaitingParticipant[]>([])
  const [_showParticipantPanel, setShowParticipantPanel] = useState(false)
  const [showRecordingsPanel, setShowRecordingsPanel] = useState(false)
  const [sessionRecordingEnabled, setSessionRecordingEnabled] = useState(false)
  const [providerAvatar, setProviderAvatar] = useState<string | null>(null)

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
  const [showStartSessionDialog, setShowStartSessionDialog] = useState(false)
  const [showPermissionDialog, setShowPermissionDialog] = useState(false)
  const [permissionError, setPermissionError] = useState<string | null>(null)

  // LiveKit
  const [livekitToken, setLivekitToken] = useState<string | null>(null)
  const [wsUrl, setWsUrl] = useState<string>('')
  const [roomName, setRoomName] = useState<string>('')

  // Refs
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map())
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const sessionTimeRef = useRef(0)
  const initialDevicesAppliedRef = useRef(false)
  // Tracks whether the patient just disconnected to suppress spurious reconnect events
  const patientJustLeftRef = useRef(false)
  const [sessionTime, setSessionTime] = useState(0)
  const [hasCamera, setHasCamera] = useState(true)
  const [hasMicrophone, setHasMicrophone] = useState(true)
  const [isMobile, setIsMobile] = useState(false)

  const handleParticipantConnected = useCallback(
    (participant: RemoteParticipant) => {
      console.log('Participant connected:', participant.identity)
      if (participant.identity !== user?.uid) {
        // Suppress spurious reconnect events that fire immediately after a disconnect
        if (patientJustLeftRef.current) {
          console.log('[Session Room] Ignoring reconnect event — patient just left')
          return
        }
        setPatientWaiting(false)
        setSessionStatus('active')
        toast.success('Patient joined the session')
      }
    },
    [user?.uid]
  )

  const handleParticipantDisconnected = useCallback(
    (participant: RemoteParticipant) => {
      console.log('Participant disconnected:', participant.identity)
      if (participant.identity !== user?.uid) {
        patientJustLeftRef.current = true
        // Clear the flag after 3 s so a genuine rejoin later is still announced
        setTimeout(() => {
          patientJustLeftRef.current = false
        }, 3000)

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
        attachedTracksRef.current.delete(`${pid}-video`)
        attachedTracksRef.current.delete(`${pid}-screenshare-video`)

        setSessionStatus('waiting')
        toast.info('Patient left the session')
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
    isRecordingLoading,
    isSharingScreen,
    connect,
    disconnect,
    toggleVideo: toggleVideoTrack,
    toggleAudio: toggleAudioTrack,
    toggleScreenShare: toggleScreenShareTrack,
    toggleRecording,
    switchDevice,
  } = useLiveKitRoom({
    wsUrl,
    token: livekitToken || '',
    roomName,
    telemetryContext: {
      appointmentId: session?.appointmentId,
      participantRole: 'provider',
    },
    onParticipantConnected: handleParticipantConnected,
    onParticipantDisconnected: handleParticipantDisconnected,
    onTrackSubscribed: (track, publication, participant) => {
      console.log('Track subscribed:', track.kind, participant.identity)
      if (track.kind === 'video') {
        attachVideoTrack(track, participant.identity)
      } else if (track.kind === 'audio') {
        attachAudioTrack(track, participant.identity)
      }
    },
  })

  // Track which participants have video attached to prevent re-attachment
  const attachedTracksRef = useRef<Set<string>>(new Set())

  // Attach video track to video element
  const attachVideoTrack = useCallback((track: Track, participantId: string) => {
    const trackId = `${participantId}-video`

    // Prevent duplicate attachments
    if (attachedTracksRef.current.has(trackId)) {
      return
    }

    attachedTracksRef.current.add(trackId)

    // Use requestAnimationFrame for better timing
    requestAnimationFrame(() => {
      const videoEl = videoRefs.current.get(participantId)
      if (videoEl) {
        try {
          // Attach the media stream
          if (track.mediaStream) {
            videoEl.srcObject = track.mediaStream
          } else if (track instanceof MediaStreamTrack) {
            const stream = new MediaStream([track])
            videoEl.srcObject = stream
          }

          // Ensure video attributes are set
          videoEl.autoplay = true
          videoEl.playsInline = true
          videoEl.muted = false // Don't mute remote participant videos

          // Play the video
          const playPromise = videoEl.play()
          if (playPromise !== undefined) {
            playPromise.catch(error => {
              console.warn('Error playing video:', error)
              // Retry with muted if autoplay policy blocks it
              videoEl.muted = true
              videoEl.play().catch(console.error)
            })
          }
        } catch (error) {
          console.error('Error attaching video track:', error)
          attachedTracksRef.current.delete(trackId)
        }
      } else {
        console.warn('Video element not found for participant:', participantId)
        attachedTracksRef.current.delete(trackId)
      }
    })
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
        attachedTracksRef.current.delete(`${participant.identity}-video`)
        if (isScreenShare) {
          attachedTracksRef.current.delete(`${participant.identity}-screenshare-video`)
        }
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

  // Fetch provider avatar
  useEffect(() => {
    const fetchProviderAvatar = async () => {
      if (!user?.uid) return

      try {
        // Try to get from photoURL first
        if (user.photoURL) {
          setProviderAvatar(user.photoURL)
          return
        }

        // If not in photoURL, fetch from user profile API
        const response = await fetch(`/api/users/${user.uid}`)
        if (response.ok) {
          const userData = await response.json()
          setProviderAvatar(userData.avatarUrl || userData.avatar_url || null)
        }
      } catch (error) {
        console.error('Error fetching provider avatar:', error)
      }
    }

    fetchProviderAvatar()
  }, [user?.uid, user?.photoURL])

  // Fetch session data
  useEffect(() => {
    const fetchSession = async () => {
      const appointmentId = searchParams.get('session') || searchParams.get('appointmentId')

      if (!appointmentId || !user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        console.log('[ProviderSessionRoom] Fetching session:', appointmentId, 'for user:', user.uid)

        const response = await fetch(`/api/sessions/${appointmentId}?userId=${user.uid}`, {
          credentials: 'include',
        })

        console.log(
          '[ProviderSessionRoom] API response status:',
          response.status,
          response.statusText
        )

        try {
          const settingsResponse = await fetch(
            `/api/provider/settings?providerId=${user.uid}&section=practice`
          )
          if (settingsResponse.ok) {
            const settingsData = await settingsResponse.json()
            setSessionRecordingEnabled(settingsData?.practice?.sessionRecording === true)
          }
        } catch (error) {
          console.error('Error fetching provider settings:', error)
          // Default to false if settings can't be fetched
          setSessionRecordingEnabled(false)
        }

        if (!response.ok) {
          let errorData
          try {
            errorData = await response.json()
          } catch (_e) {
            errorData = { error: 'Failed to parse error response' }
          }
          console.error('Failed to fetch session:', {
            status: response.status,
            statusText: response.statusText,
            errorData,
            appointmentId,
            userId: user.uid,
          })
          throw new Error(errorData.error || `Failed to fetch session (${response.status})`)
        }

        const data = await response.json()
        console.log('[ProviderSessionRoom] Session data received:', data)

        if (data.success && data.session) {
          const sessionData: SessionRoomData = {
            appointmentId: data.session.appointmentId || appointmentId,
            patient: {
              displayName:
                `${data.session.patient.firstName || ''} ${data.session.patient.lastName || ''}`.trim() ||
                'Patient',
              avatarUrl: data.session.patient.avatarUrl,
              email: data.session.patient.email,
              phone: data.session.patient.phone,
            },
            scheduledAt: new Date(data.session.scheduledAt),
            duration: data.session.durationMinutes || 50,
            status: data.session.status || 'booked',
            roomId: data.session.roomId,
          }
          console.log('[ProviderSessionRoom] Setting session data:', sessionData)
          setSession(sessionData)

          // Check if patient has joined
          if (data.session.status === 'active' && data.session.roomId) {
            setSessionStatus('active')
            setPatientWaiting(false)
          } else {
            setPatientWaiting(true)
            setSessionStatus('waiting')
          }
        } else {
          console.error('[ProviderSessionRoom] Invalid response format:', data)
          toast.error('Failed to load session data')
        }
      } catch (error) {
        console.error('Error fetching session:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchSession()
  }, [searchParams, user?.uid])

  // Handle join meeting (from pre-join screen)
  const handleJoinMeeting = useCallback(async () => {
    await handleStartSession()
    setMeetingPhase('active')
  }, [])

  // Start session (provider accepts and starts)
  const handleStartSession = useCallback(async () => {
    if (!session?.appointmentId || !user?.uid) return

    try {
      const token = await user.getIdToken()
      const response = await fetch(`/api/sessions/${session.appointmentId}/start`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      const data = await response.json()
      if (data.success) {
        setLivekitToken(data.livekitToken)
        setWsUrl(data.wsUrl)
        setRoomName(data.roomId)
        setSessionStatus('active')
        setPatientWaiting(false)
        setShowStartSessionDialog(false)
        toast.success('Session started! Patient has been notified.')
      }
    } catch (error) {
      console.error('Error starting session:', error)
      toast.error('Failed to start session')
    }
  }, [session, user])

  // Handle admit participant
  const handleAdmitParticipant = useCallback(
    async (participantIdentity: string) => {
      if (!session?.appointmentId || !user?.uid) return

      try {
        const token = await user.getIdToken()
        const response = await fetch(`/api/sessions/${session.appointmentId}/admit`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ participantIdentity }),
        })

        if (response.ok) {
          // Remove from waiting list
          setWaitingParticipants(prev => prev.filter(p => p.identity !== participantIdentity))
          toast.success('Participant admitted')
        }
      } catch (error) {
        console.error('Error admitting participant:', error)
        toast.error('Failed to admit participant')
      }
    },
    [session, user]
  )

  // Handle admit all
  const _handleAdmitAll = useCallback(async () => {
    for (const participant of waitingParticipants) {
      await handleAdmitParticipant(participant.identity)
    }
  }, [waitingParticipants, handleAdmitParticipant])

  // Join session
  useEffect(() => {
    const joinSession = async () => {
      if (!session?.appointmentId || !user?.uid || livekitToken) return

      try {
        const token = await user.getIdToken()
        const response = await fetch(`/api/sessions/${session.appointmentId}/join`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        })

        const data = await response.json()
        if (data.success) {
          setLivekitToken(data.livekitToken)
          setWsUrl(data.wsUrl)
          setRoomName(data.roomId)
          setSessionStatus(data.sessionStatus === 'active' ? 'active' : 'waiting')

          if (data.sessionStatus !== 'active') {
            setPatientWaiting(true)
            setShowStartSessionDialog(true)
          }
        }
      } catch (error) {
        console.error('Error joining session:', error)
        toast.error('Failed to join session')
      }
    }

    if (session && user && !livekitToken) {
      joinSession()
    }
  }, [session, user, livekitToken])

  // Connect to LiveKit when token is ready
  useEffect(() => {
    if (livekitToken && wsUrl && roomName && !isConnected && meetingPhase === 'active') {
      connect()
    }
  }, [livekitToken, wsUrl, roomName, isConnected, connect, meetingPhase])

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
            if (preferredVideoDeviceId) {
              setCurrentVideoDeviceId(preferredVideoDeviceId)
            }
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
            setCurrentAudioDeviceId(preferredAudioDeviceId)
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

  // Check for waiting participants
  useEffect(() => {
    if (meetingPhase !== 'active' || !session?.appointmentId || !user?.uid) return

    const checkWaitingParticipants = async () => {
      try {
        const token = await user.getIdToken()
        const response = await fetch(`/api/notifications/patient-waiting`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        if (response.ok) {
          const data = await response.json()
          const waiting = data.waitingPatients || []

          // Convert to participant format
          interface WaitingPatient {
            appointmentId: string
            patientName: string
            timestamp: string | Date
          }
          const participants = waiting.map((p: WaitingPatient) => ({
            identity: p.appointmentId,
            name: p.patientName,
            timestamp: new Date(p.timestamp),
          }))

          setWaitingParticipants(participants)
        }
      } catch (error) {
        console.error('Error checking waiting participants:', error)
      }
    }

    // Check immediately and then every 5 seconds
    checkWaitingParticipants()
    const interval = setInterval(checkWaitingParticipants, 5000)
    return () => clearInterval(interval)
  }, [meetingPhase, session?.appointmentId, user])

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

      if (!result.microphone) {
        setPermissionError('Microphone permission is required for audio calls')
        setShowPermissionDialog(true)
        return
      }

      if (result.camera && hasCamera) {
        try {
          await toggleVideoTrack(true)
          setVideoEnabled(true)
        } catch (error: unknown) {
          const err = error instanceof Error ? error : { name: undefined }
          if (err.name === 'NotFoundError') {
            setHasCamera(false)
          }
        }
      }

      if (result.microphone && hasMicrophone) {
        try {
          await toggleAudioTrack(true)
          setAudioEnabled(true)
        } catch (error) {
          console.warn('Failed to enable microphone:', error)
        }
      }
    } catch (error: unknown) {
      if (!(error instanceof Error && error.name === 'NotFoundError')) {
        const errorMsg = getPermissionErrorMessage(error)
        setPermissionError(errorMsg)
        setShowPermissionDialog(true)
      }
    }
  }, [toggleVideoTrack, toggleAudioTrack, hasCamera, hasMicrophone])

  // Toggle video
  const handleVideoToggle = useCallback(async () => {
    if (!videoEnabled && !hasCamera) {
      toast.info('No camera available. You can still participate with audio.')
      return
    }

    try {
      if (!videoEnabled) {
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
          if (!hasMicrophone) {
            toast.info('No microphone available')
            return
          }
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
  }, [audioEnabled, toggleAudioTrack, hasMicrophone])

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
    const trackId = `${user.uid}-video`

    // Only re-attach if the track actually changed
    if (currentTrack !== localVideoTrackRef.current) {
      localVideoTrackRef.current = currentTrack || null

      // If we have a video track, attach it
      if (currentTrack) {
        // Only attach if not already attached to prevent blinking
        if (!attachedTracksRef.current.has(trackId)) {
          try {
            if (currentTrack.mediaStream) {
              localVideoEl.srcObject = currentTrack.mediaStream
            } else if (currentTrack instanceof MediaStreamTrack) {
              const stream = new MediaStream([currentTrack])
              localVideoEl.srcObject = stream
            }
            localVideoEl.play().catch(err => console.warn('Error playing local video:', err))
            attachedTracksRef.current.add(trackId)
            console.log('Local video track attached to video element')
          } catch (error) {
            console.error('Error attaching local video track:', error)
          }
        }
      } else {
        // Clear the video element if track is removed
        if (attachedTracksRef.current.has(trackId)) {
          localVideoEl.srcObject = null
          attachedTracksRef.current.delete(trackId)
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
        // Refresh all video tracks
        allParticipants.forEach(participant => {
          if (participant.videoTrack) {
            const trackId = `${participant.identity}-video`
            // Clear the attached state to allow re-attachment
            attachedTracksRef.current.delete(trackId)

            // Re-attach the video track
            const videoEl = videoRefs.current.get(participant.identity)
            if (videoEl) {
              try {
                if (participant.videoTrack.mediaStream) {
                  videoEl.srcObject = participant.videoTrack.mediaStream
                } else if (participant.videoTrack instanceof MediaStreamTrack) {
                  const stream = new MediaStream([participant.videoTrack])
                  videoEl.srcObject = stream
                }
                videoEl.play().catch(err => console.warn('Error replaying video:', err))
              } catch (error) {
                console.error('Error refreshing video track:', error)
              }
            }
          }
        })
      }, 500)
    }
    setLastScreenShareState(isSharingScreen)
  }, [isSharingScreen, allParticipants, lastScreenShareState])

  // Recording type selection state
  const [showRecordingTypeDialog, setShowRecordingTypeDialog] = useState(false)
  const [recordingType, setRecordingType] = useState<'audio' | 'video'>('video')

  // Toggle recording (provider only)
  const handleRecordingToggle = useCallback(async () => {
    if (!isRecording) {
      // Show dialog to select recording type
      setShowRecordingTypeDialog(true)
    } else {
      // Stop recording directly
      try {
        await toggleRecording(false, session?.appointmentId)
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Failed to stop recording'
        toast.error(errorMessage)
      }
    }
  }, [isRecording, toggleRecording, session?.appointmentId])

  // Start recording with selected type
  const handleStartRecording = useCallback(async () => {
    try {
      setShowRecordingTypeDialog(false)
      // Pass recording type to the API
      await toggleRecording(true, session?.appointmentId, recordingType)
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to start recording'
      toast.error(errorMessage)
    }
  }, [toggleRecording, session?.appointmentId, recordingType])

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

  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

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
        const participantName = participant?.name || 'Patient'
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
    try {
      console.log('[Session Room] Ending session:', session?.appointmentId)

      // Mark appointment as complete (needs_note status)
      if (session?.appointmentId) {
        const response = await fetch('/api/appointments/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            appointmentId: session.appointmentId,
          }),
        })

        if (!response.ok) {
          console.error('[Session Room] Failed to complete appointment:', await response.text())
        } else {
          console.log('[Session Room] Appointment marked as needs_note')
        }
      }

      // Disconnect from LiveKit
      await disconnect()

      // Redirect to notes page so provider can document the session
      const notesUrl = session?.appointmentId
        ? `/dashboard/provider/notes?session=${encodeURIComponent(session.appointmentId)}&patient=${encodeURIComponent(session.patient?.displayName || '')}`
        : '/dashboard/provider/notes'
      router.push(notesUrl)
    } catch (error) {
      console.error('[Session Room] Error ending session:', error)
      // Still disconnect and redirect even if API call fails
      await disconnect()
      router.push('/dashboard/provider/notes')
    }
  }

  // Get patient initials and color (must be called unconditionally to follow Rules of Hooks)
  const _patientInitials = useMemo(
    () => (session?.patient?.displayName ? getInitials(session.patient.displayName) : ''),
    [session?.patient?.displayName]
  )
  const _patientColor = useMemo(
    () =>
      session?.patient?.displayName
        ? getColorFromName(session.patient.displayName)
        : AVATAR_COLORS[0],
    [session?.patient?.displayName]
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

  // Show error state if no session
  if (!session) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-8rem)]">
        <div className="text-center">
          <p className="text-lg font-semibold text-foreground mb-2">No active session found</p>
          <p className="text-muted-foreground mb-4">Please check your appointment details.</p>
          <Button onClick={() => router.push('/dashboard/provider/sessions')}>View Sessions</Button>
        </div>
      </div>
    )
  }

  // Pre-join screen
  if (meetingPhase === 'pre-join') {
    return (
      <TooltipProvider>
        <PreJoinScreen
          userName={user?.displayName || 'Provider'}
          otherPartyName={session?.patient?.displayName}
          userRole="provider"
          onJoin={handleJoinMeeting}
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
            <h1 className="text-lg sm:text-2xl font-bold">Session Room</h1>
            <Badge variant="secondary" className="bg-green-500/20 text-green-600 text-xs">
              <span className="mr-1.5 h-2 w-2 rounded-full bg-green-500 animate-pulse inline-block"></span>
              {sessionStatus === 'active' ? 'In Session' : 'Connecting...'}
            </Badge>
            {isRecording && (
              <Badge variant="destructive" className="text-xs">
                <CircleDot className="mr-1 h-2 w-2 fill-current" />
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
                            const avatarUrl = isLocal ? providerAvatar : session?.patient?.avatarUrl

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

                        // Get avatar URL - for patient, use session data; for provider (local), use provider avatar
                        const avatarUrl = isLocal ? providerAvatar : session?.patient?.avatarUrl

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
                  isRecording={isRecording}
                  isRecordingLoading={isRecordingLoading}
                  chatOpen={chatOpen}
                  isFullscreen={isFullscreen}
                  unreadMessages={unreadMessages}
                  hasCamera={hasCamera}
                  hasMicrophone={hasMicrophone}
                  showRecordButton={sessionRecordingEnabled}
                  showParticipantsButton={true}
                  showRecordingsButton={sessionRecordingEnabled}
                  onVideoToggle={handleVideoToggle}
                  onAudioToggle={handleAudioToggle}
                  onScreenShareToggle={handleScreenShareToggle}
                  onRecordingToggle={handleRecordingToggle}
                  onChatToggle={() => setChatOpen(!chatOpen)}
                  onFullscreenToggle={handleFullscreen}
                  onParticipantsToggle={() => setShowParticipantPanel(true)}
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
                <div ref={messagesEndRef} />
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

        {/* Start session dialog */}
        <Dialog open={showStartSessionDialog} onOpenChange={setShowStartSessionDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Start Session?</DialogTitle>
              <DialogDescription>
                Patient is waiting. Start the session to begin the meeting.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowStartSessionDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handleStartSession}>Start Session</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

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

        {/* Recording Type Selection Dialog */}
        <Dialog open={showRecordingTypeDialog} onOpenChange={setShowRecordingTypeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Select Recording Type</DialogTitle>
              <DialogDescription>
                Choose whether to record audio only or audio with video.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <Button
                  variant={recordingType === 'audio' ? 'default' : 'outline'}
                  className="h-24 flex-col gap-2"
                  onClick={() => setRecordingType('audio')}
                >
                  <Mic className="h-6 w-6" />
                  <span>Audio Only</span>
                </Button>
                <Button
                  variant={recordingType === 'video' ? 'default' : 'outline'}
                  className="h-24 flex-col gap-2"
                  onClick={() => setRecordingType('video')}
                >
                  <Video className="h-6 w-6" />
                  <span>Audio + Video</span>
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowRecordingTypeDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handleStartRecording} disabled={isRecordingLoading}>
                {isRecordingLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Starting...
                  </>
                ) : (
                  'Start Recording'
                )}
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
              <div ref={messagesEndRef} />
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
