'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Video, VideoOff, Mic, MicOff, ChevronDown, Camera } from 'lucide-react'
import { requestAllPermissions, getAvailableDevices } from '@/lib/permissions'
import { toast } from 'sonner'

interface PreJoinScreenProps {
  userName: string
  otherPartyName?: string
  userRole: 'patient' | 'provider'
  onJoin: () => void
  onEnableMedia?: (video: boolean, audio: boolean) => Promise<void>
  onDeviceSelectionChange?: (
    audioDeviceId: string,
    videoDeviceId: string,
    videoFacingMode?: 'user' | 'environment'
  ) => void
}

export function PreJoinScreen({
  userName,
  otherPartyName,
  userRole,
  onJoin,
  onEnableMedia,
  onDeviceSelectionChange,
}: PreJoinScreenProps) {
  const [videoEnabled, setVideoEnabled] = useState(true)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [hasCamera, setHasCamera] = useState(true)
  const [hasMicrophone, setHasMicrophone] = useState(true)
  const [permissionsGranted, setPermissionsGranted] = useState(false)
  const [cameraPermission, setCameraPermission] = useState<boolean | null>(null)
  const [microphonePermission, setMicrophonePermission] = useState<boolean | null>(null)
  const [_localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedAudioDevice, setSelectedAudioDevice] = useState<string>('')
  const [selectedVideoDevice, setSelectedVideoDevice] = useState<string>('')

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const permissionErrorShownRef = useRef(false)

  const inferFacingMode = (label?: string): 'user' | 'environment' | undefined => {
    if (!label) return undefined
    const normalized = label.toLowerCase()
    if (
      normalized.includes('back') ||
      normalized.includes('rear') ||
      normalized.includes('environment')
    ) {
      return 'environment'
    }
    if (normalized.includes('front') || normalized.includes('user')) {
      return 'user'
    }
    return undefined
  }

  // Get user initials for avatar
  const getUserInitials = (name: string) => {
    const parts = name.trim().split(/\s+/)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    }
    return name.substring(0, 1).toUpperCase()
  }

  // Simplify device labels for better UX
  const getSimplifiedDeviceLabel = (
    device: MediaDeviceInfo,
    index: number,
    allDevices: MediaDeviceInfo[]
  ) => {
    let label = device.label || `Device ${index + 1}`

    // Handle "Default" or "Communications" devices specially
    if (label.toLowerCase().includes('default')) {
      return 'Default'
    }
    if (label.toLowerCase().includes('communications')) {
      return 'Communications'
    }

    // Remove everything in parentheses (technical details)
    label = label.replace(/\([^)]*\)/g, '').trim()

    // Remove common technical prefixes/suffixes
    label = label.replace(/\s*\/\s*/g, ' / ')
    label = label.replace(/Analog Stereo|Digital Stereo|Mono|Stereo/gi, '').trim()

    // If label starts with model numbers, clean it up
    label = label.replace(/^[A-Z0-9]+\/[A-Z0-9]+\s*\/?\s*/i, '')

    // Shorten very long labels (keep first meaningful part)
    const parts = label.split(/\s*\/\s*/)
    if (parts.length > 0 && parts[0].length > 5) {
      label = parts[0]
    }

    // Limit to 40 characters
    if (label.length > 40) {
      label = label.substring(0, 37) + '...'
    }

    // If multiple devices have the same simplified name, add number
    const sameNameCount = allDevices.filter((d, i) => {
      if (i >= index) return false
      const otherLabel = d.label || ''
      const simplifiedOther = otherLabel
        .replace(/\([^)]*\)/g, '')
        .trim()
        .split(/\s*\/\s*/)[0]
      return simplifiedOther === label
    }).length

    if (sameNameCount > 0) {
      label += ` (${sameNameCount + 1})`
    }

    return label || `Device ${index + 1}`
  }

  // Check available devices
  useEffect(() => {
    const checkDevices = async () => {
      const devices = await getAvailableDevices()
      setHasCamera(devices.hasCamera)
      setHasMicrophone(devices.hasMicrophone)

      // If no camera, disable video by default
      if (!devices.hasCamera) {
        setVideoEnabled(false)
      }
    }
    checkDevices()
  }, [])

  // Get available devices
  const getDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const audio = devices.filter(d => d.kind === 'audioinput')
      const video = devices.filter(d => d.kind === 'videoinput')

      setAudioDevices(audio)
      setVideoDevices(video)

      if (audio.length > 0 && !selectedAudioDevice) {
        setSelectedAudioDevice(audio[0].deviceId)
      }
      if (video.length > 0 && !selectedVideoDevice) {
        const isMobile =
          typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
        const frontCamera = isMobile
          ? video.find(device => inferFacingMode(device.label) === 'user')
          : undefined
        setSelectedVideoDevice((frontCamera || video[0]).deviceId)
      }
    } catch (error) {
      console.error('Error getting devices:', error)
    }
  }, [selectedAudioDevice, selectedVideoDevice])

  // Notify parent when device selection changes
  useEffect(() => {
    if (!onDeviceSelectionChange) return
    const selectedVideo = videoDevices.find(device => device.deviceId === selectedVideoDevice)
    const isMobile =
      typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
    const facingMode = inferFacingMode(selectedVideo?.label) || (isMobile ? 'user' : undefined)
    onDeviceSelectionChange(selectedAudioDevice, selectedVideoDevice, facingMode)
  }, [selectedAudioDevice, selectedVideoDevice, videoDevices, onDeviceSelectionChange])

  // Request permissions and start preview (only run once on mount)
  useEffect(() => {
    let mounted = true

    const startPreview = async () => {
      try {
        const permissions = await requestAllPermissions()
        if (!mounted) return

        // Store individual permission states
        setCameraPermission(permissions.camera)
        setMicrophonePermission(permissions.microphone)

        // At least one permission (camera or microphone) is required
        const hasAnyPermission = permissions.camera || permissions.microphone
        setPermissionsGranted(hasAnyPermission)

        // Show error only once if no permissions
        if (!hasAnyPermission && !permissionErrorShownRef.current) {
          permissionErrorShownRef.current = true
          toast.error('Camera or microphone permission is required')
          return
        }

        // If no permissions, disable video/audio accordingly
        if (!permissions.camera) {
          setVideoEnabled(false)
        }
        if (!permissions.microphone) {
          setAudioEnabled(false)
        }

        // Get devices list
        await getDevices()
        if (!mounted) return

        // Start media stream only if we have at least one permission
        if (hasAnyPermission) {
          const constraints: MediaStreamConstraints = {
            audio: permissions.microphone ? true : false,
            video:
              permissions.camera && videoEnabled
                ? {
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                  }
                : false,
          }

          const stream = await navigator.mediaDevices.getUserMedia(constraints)
          if (!mounted) {
            stream.getTracks().forEach(track => track.stop())
            return
          }

          streamRef.current = stream
          setLocalStream(stream)

          // Attach to video element
          if (videoRef.current && stream.getVideoTracks().length > 0) {
            videoRef.current.srcObject = stream
          }
        }
      } catch (error: unknown) {
        if (!mounted) return
        const err = error instanceof Error ? error : { name: undefined, message: 'Unknown error' }
        console.error('Error starting preview:', error)
        if (err.name === 'NotAllowedError') {
          // Only show error if we haven't shown it yet
          if (!permissionErrorShownRef.current) {
            permissionErrorShownRef.current = true
            toast.error('Camera or microphone permission is required')
          }
          // Update permission states based on error
          if (err.message?.includes('camera') || err.message?.includes('video')) {
            setCameraPermission(false)
            setVideoEnabled(false)
          }
          if (err.message?.includes('microphone') || err.message?.includes('audio')) {
            setMicrophonePermission(false)
            setAudioEnabled(false)
          }
        } else if (err.name === 'NotFoundError') {
          setHasCamera(false)
          setVideoEnabled(false)
        }
      }
    }

    startPreview()

    // Cleanup
    return () => {
      mounted = false
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop())
      }
    }
  }, []) // Only run once on mount

  // Toggle video
  const handleVideoToggle = useCallback(async () => {
    if (!hasCamera) {
      toast.info('No camera available')
      return
    }

    try {
      if (!videoEnabled && streamRef.current) {
        // Enable video
        const videoTrack = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: selectedVideoDevice ? { exact: selectedVideoDevice } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })

        const newVideoTrack = videoTrack.getVideoTracks()[0]
        streamRef.current.addTrack(newVideoTrack)

        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current
        }
        setVideoEnabled(true)
      } else if (streamRef.current) {
        // Disable video
        streamRef.current.getVideoTracks().forEach(track => {
          track.stop()
          streamRef.current?.removeTrack(track)
        })
        setVideoEnabled(false)
      }
    } catch (error) {
      console.error('Error toggling video:', error)
      toast.error('Failed to toggle video')
    }
  }, [hasCamera, videoEnabled, selectedVideoDevice])

  // Update preview when camera selection changes
  useEffect(() => {
    if (!videoEnabled || !hasCamera || !streamRef.current) return

    let cancelled = false
    const updatePreviewTrack = async () => {
      try {
        const selectedVideo = videoDevices.find(device => device.deviceId === selectedVideoDevice)
        const facingMode = inferFacingMode(selectedVideo?.label)
        const constraints: MediaTrackConstraints = {
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
        if (selectedVideoDevice) {
          constraints.deviceId = { exact: selectedVideoDevice }
        }
        if (facingMode) {
          constraints.facingMode = facingMode
        }

        const previewStream = await navigator.mediaDevices.getUserMedia({ video: constraints })
        if (cancelled) {
          previewStream.getTracks().forEach(track => track.stop())
          return
        }

        const newVideoTrack = previewStream.getVideoTracks()[0]
        if (!newVideoTrack) return

        if (streamRef.current) {
          streamRef.current.getVideoTracks().forEach(track => {
            track.stop()
            streamRef.current?.removeTrack(track)
          })

          streamRef.current.addTrack(newVideoTrack)
        }
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current
        }
      } catch (error) {
        console.warn('Error updating preview camera:', error)
      }
    }

    updatePreviewTrack()
    return () => {
      cancelled = true
    }
  }, [selectedVideoDevice, videoDevices, videoEnabled, hasCamera])

  // Toggle audio
  const handleAudioToggle = useCallback(() => {
    if (!hasMicrophone || microphonePermission === false) {
      if (microphonePermission === false) {
        if (!permissionErrorShownRef.current) {
          permissionErrorShownRef.current = true
          toast.error('Microphone permission is required')
        }
      } else {
        toast.info('No microphone available')
      }
      return
    }

    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !audioEnabled
      })
      setAudioEnabled(!audioEnabled)
    }
  }, [hasMicrophone, audioEnabled, microphonePermission])

  // Handle join
  const handleJoin = async () => {
    if (onEnableMedia) {
      await onEnableMedia(videoEnabled, audioEnabled)
    }
    onJoin()
  }

  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-8rem)] bg-background">
      <div className="w-full max-w-4xl p-6">
        <div className="grid md:grid-cols-2 gap-8">
          {/* Left side - Video preview */}
          <div className="flex flex-col gap-4">
            <Card className="relative overflow-hidden bg-black aspect-video">
              <CardContent className="p-0 h-full">
                {videoEnabled && hasCamera && permissionsGranted ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover mirror"
                    style={{ transform: 'scaleX(-1)' }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gray-900">
                    <div className="text-center">
                      <div className="w-24 h-24 rounded-full bg-blue-600 flex items-center justify-center mx-auto mb-4">
                        <span className="text-4xl font-semibold text-white">
                          {getUserInitials(userName)}
                        </span>
                      </div>
                      {!hasCamera && <p className="text-sm text-gray-400">Camera not found</p>}
                    </div>
                  </div>
                )}

                {/* Name badge */}
                <div className="absolute bottom-4 left-4 bg-black/60 text-white px-3 py-1 rounded text-sm">
                  {userName} (You)
                </div>

                {/* Audio muted indicator */}
                {!audioEnabled && (
                  <div className="absolute top-4 left-4 bg-red-500 text-white p-2 rounded-full">
                    <MicOff className="h-4 w-4" />
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Controls */}
            <div className="flex items-center justify-center gap-3">
              <Button
                variant={videoEnabled ? 'secondary' : 'destructive'}
                size="icon"
                className="h-12 w-12 rounded-full"
                onClick={handleVideoToggle}
                disabled={!hasCamera || cameraPermission === false}
                title={
                  cameraPermission === false
                    ? 'Camera permission denied'
                    : !hasCamera
                      ? 'No camera available'
                      : videoEnabled
                        ? 'Turn off camera'
                        : 'Turn on camera'
                }
              >
                {videoEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
              </Button>

              <Button
                variant={audioEnabled ? 'secondary' : 'destructive'}
                size="icon"
                className="h-12 w-12 rounded-full"
                onClick={handleAudioToggle}
                disabled={!hasMicrophone || microphonePermission === false}
                title={
                  microphonePermission === false
                    ? 'Microphone permission denied'
                    : !hasMicrophone
                      ? 'No microphone available'
                      : audioEnabled
                        ? 'Mute microphone'
                        : 'Unmute microphone'
                }
              >
                {audioEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
              </Button>
            </div>

            {/* Device selection */}
            <div className="space-y-2">
              {videoDevices.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="w-full justify-between">
                      <div className="flex items-center gap-2">
                        <Camera className="h-4 w-4" />
                        <span className="text-sm truncate">
                          {videoDevices.find(d => d.deviceId === selectedVideoDevice)?.label ||
                            'Camera'}
                        </span>
                      </div>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-[300px]">
                    {videoDevices.map((device, index) => (
                      <DropdownMenuItem
                        key={device.deviceId}
                        onClick={() => setSelectedVideoDevice(device.deviceId)}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center gap-2 w-full">
                          <Camera className="h-4 w-4 shrink-0" />
                          <span className="truncate" title={device.label}>
                            {getSimplifiedDeviceLabel(device, index, videoDevices)}
                          </span>
                          {device.deviceId === selectedVideoDevice && (
                            <Badge variant="secondary" className="ml-auto text-xs">
                              Active
                            </Badge>
                          )}
                        </div>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {audioDevices.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="w-full justify-between">
                      <div className="flex items-center gap-2">
                        <Mic className="h-4 w-4" />
                        <span className="text-sm truncate">
                          {audioDevices.find(d => d.deviceId === selectedAudioDevice)?.label ||
                            'Microphone'}
                        </span>
                      </div>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-[300px]">
                    {audioDevices.map((device, index) => (
                      <DropdownMenuItem
                        key={device.deviceId}
                        onClick={() => setSelectedAudioDevice(device.deviceId)}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center gap-2 w-full">
                          <Mic className="h-4 w-4 shrink-0" />
                          <span className="truncate" title={device.label}>
                            {getSimplifiedDeviceLabel(device, index, audioDevices)}
                          </span>
                          {device.deviceId === selectedAudioDevice && (
                            <Badge variant="secondary" className="ml-auto text-xs">
                              Active
                            </Badge>
                          )}
                        </div>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          {/* Right side - Ready to join */}
          <div className="flex flex-col justify-center gap-6">
            <div>
              <h1 className="text-4xl font-bold mb-2">Ready to join?</h1>
              {otherPartyName && (
                <p className="text-lg text-muted-foreground">
                  {userRole === 'patient'
                    ? `Meeting with ${otherPartyName}`
                    : `Session with ${otherPartyName}`}
                </p>
              )}
            </div>

            <Button
              onClick={handleJoin}
              size="lg"
              className="w-full text-lg h-14 bg-blue-600 hover:bg-blue-700"
            >
              {userRole === 'patient' ? 'Ask to join' : 'Join now'}
            </Button>

            {userRole === 'patient' && (
              <div className="text-sm text-muted-foreground text-center">
                <p>Your provider will be notified and can admit you to the meeting</p>
              </div>
            )}

            {/* Status badges */}
            <div className="flex flex-wrap gap-2">
              {cameraPermission === false ? (
                <Badge variant="secondary" className="bg-red-500/10 text-red-600 border-red-500/20">
                  <Camera className="h-3 w-3 mr-1" />
                  Camera permission denied
                </Badge>
              ) : hasCamera && cameraPermission ? (
                <Badge
                  variant="secondary"
                  className="bg-green-500/10 text-green-600 border-green-500/20"
                >
                  <Camera className="h-3 w-3 mr-1" />
                  Camera ready
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20"
                >
                  <Camera className="h-3 w-3 mr-1" />
                  No camera
                </Badge>
              )}

              {microphonePermission === false ? (
                <Badge variant="secondary" className="bg-red-500/10 text-red-600 border-red-500/20">
                  <Mic className="h-3 w-3 mr-1" />
                  Microphone permission denied
                </Badge>
              ) : hasMicrophone && microphonePermission ? (
                <Badge
                  variant="secondary"
                  className="bg-green-500/10 text-green-600 border-green-500/20"
                >
                  <Mic className="h-3 w-3 mr-1" />
                  Microphone ready
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20"
                >
                  <Mic className="h-3 w-3 mr-1" />
                  No microphone
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
