'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Camera, Mic, Monitor, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'

interface DeviceSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentAudioDeviceId?: string
  currentVideoDeviceId?: string
  currentOutputDeviceId?: string
  onDeviceChange?: (
    audioDeviceId: string,
    videoDeviceId: string,
    videoFacingMode?: 'user' | 'environment'
  ) => Promise<void>
  onOutputDeviceChange?: (outputDeviceId: string) => Promise<void>
}

export function DeviceSettingsDialog({
  open,
  onOpenChange,
  currentAudioDeviceId,
  currentVideoDeviceId,
  currentOutputDeviceId,
  onDeviceChange,
  onOutputDeviceChange,
}: DeviceSettingsDialogProps) {
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedAudioId, setSelectedAudioId] = useState(currentAudioDeviceId || '')
  const [selectedVideoId, setSelectedVideoId] = useState(currentVideoDeviceId || '')
  const [selectedOutputId, setSelectedOutputId] = useState(currentOutputDeviceId || '')
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const isMobileDevice =
    typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  type HTMLMediaElementWithSetSinkId = HTMLMediaElement & {
    setSinkId?: (sinkId: string) => Promise<void>
  }
  const supportsOutputSelection =
    !isMobileDevice &&
    typeof window !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as HTMLMediaElementWithSetSinkId).setSinkId === 'function'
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

  // Get available devices
  const getDevices = useCallback(async () => {
    try {
      let devices = await navigator.mediaDevices.enumerateDevices()

      // Some browsers require permissions before showing device labels
      const hasLabels = devices.some(device => device.label && device.label.trim() !== '')
      if (!hasLabels) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
          stream.getTracks().forEach(track => track.stop())
          devices = await navigator.mediaDevices.enumerateDevices()
        } catch (permissionError) {
          console.warn('Device permissions not granted:', permissionError)
        }
      }

      const audio = devices.filter(d => d.kind === 'audioinput' && d.deviceId !== '')
      const video = devices.filter(d => d.kind === 'videoinput' && d.deviceId !== '')
      const output = devices.filter(d => d.kind === 'audiooutput' && d.deviceId !== '')

      setAudioDevices(audio)
      setVideoDevices(video)
      setOutputDevices(output)

      // Set defaults if not already set
      if (!selectedAudioId && audio.length > 0) {
        setSelectedAudioId(audio[0].deviceId)
      }
      if (!selectedVideoId && video.length > 0) {
        setSelectedVideoId(video[0].deviceId)
      }
      if (!selectedOutputId && output.length > 0) {
        setSelectedOutputId(output[0].deviceId)
      }
    } catch (_error) {
      console.error('Error enumerating devices:', _error)
      toast.error('Failed to load devices')
    }
  }, [selectedAudioId, selectedVideoId, selectedOutputId])

  // Load devices on mount and when dialog opens
  useEffect(() => {
    if (open) {
      getDevices()
    }
  }, [open, getDevices])

  // Update selected devices when props change
  useEffect(() => {
    if (currentAudioDeviceId) {
      setSelectedAudioId(currentAudioDeviceId)
    }
    if (currentVideoDeviceId) {
      setSelectedVideoId(currentVideoDeviceId)
    }
    if (currentOutputDeviceId) {
      setSelectedOutputId(currentOutputDeviceId)
    }
  }, [currentAudioDeviceId, currentVideoDeviceId, currentOutputDeviceId])

  // Refresh device list
  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      await getDevices()
      toast.success('Device list refreshed')
    } catch (_error) {
      toast.error('Failed to refresh devices')
    } finally {
      setIsRefreshing(false)
    }
  }

  // Apply changes
  const handleApply = async () => {
    if (!onDeviceChange && !onOutputDeviceChange) return

    setIsLoading(true)
    try {
      const audioChanged = selectedAudioId !== currentAudioDeviceId
      const videoChanged = selectedVideoId !== currentVideoDeviceId
      const outputChanged = selectedOutputId !== currentOutputDeviceId

      if (onDeviceChange && (audioChanged || videoChanged)) {
        const selectedVideoDevice = videoDevices.find(device => device.deviceId === selectedVideoId)
        const facingMode = inferFacingMode(selectedVideoDevice?.label)
        await onDeviceChange(selectedAudioId, selectedVideoId, facingMode)
      }
      if (onOutputDeviceChange && outputChanged && selectedOutputId) {
        await onOutputDeviceChange(selectedOutputId)
      }
      toast.success('Devices updated successfully')
      onOpenChange(false)
    } catch (_error: unknown) {
      const err = _error instanceof Error ? _error : { message: 'Unknown error' }
      console.error('Error changing devices:', err)
      toast.error(err.message || 'Failed to change devices')
    } finally {
      setIsLoading(false)
    }
  }

  // Simplify device label for display
  const getSimplifiedLabel = (device: MediaDeviceInfo) => {
    let label = device.label || device.deviceId

    // Remove technical details in parentheses
    label = label.replace(/\([^)]*\)/g, '').trim()

    // Shorten if too long
    if (label.length > 50) {
      label = label.substring(0, 47) + '...'
    }

    return label || 'Unknown Device'
  }

  // Check if any device selection has changed
  const hasChanges =
    selectedAudioId !== currentAudioDeviceId ||
    selectedVideoId !== currentVideoDeviceId ||
    (supportsOutputSelection && selectedOutputId !== currentOutputDeviceId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5" />
            Device Settings
          </DialogTitle>
          <DialogDescription>Choose your camera, microphone, and speakers</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Microphone Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="microphone" className="flex items-center gap-2">
                <Mic className="h-4 w-4" />
                Microphone
              </Label>
              {audioDevices.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {audioDevices.length} available
                </Badge>
              )}
            </div>
            <Select value={selectedAudioId} onValueChange={setSelectedAudioId}>
              <SelectTrigger id="microphone" className="w-full">
                <SelectValue placeholder="Select microphone" />
              </SelectTrigger>
              <SelectContent>
                {audioDevices.length === 0 ? (
                  <SelectItem value="none" disabled>
                    No microphones found
                  </SelectItem>
                ) : (
                  audioDevices.map(device => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      <div className="flex items-center gap-2">
                        <Mic className="h-3 w-3" />
                        <span>{getSimplifiedLabel(device)}</span>
                        {device.deviceId === currentAudioDeviceId && (
                          <Badge variant="secondary" className="ml-2 text-xs">
                            Current
                          </Badge>
                        )}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Camera Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="camera" className="flex items-center gap-2">
                <Camera className="h-4 w-4" />
                Camera
              </Label>
              {videoDevices.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {videoDevices.length} available
                </Badge>
              )}
            </div>
            <Select value={selectedVideoId} onValueChange={setSelectedVideoId}>
              <SelectTrigger id="camera" className="w-full">
                <SelectValue placeholder="Select camera" />
              </SelectTrigger>
              <SelectContent>
                {videoDevices.length === 0 ? (
                  <SelectItem value="none" disabled>
                    No cameras found
                  </SelectItem>
                ) : (
                  videoDevices.map(device => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      <div className="flex items-center gap-2">
                        <Camera className="h-3 w-3" />
                        <span>{getSimplifiedLabel(device)}</span>
                        {device.deviceId === currentVideoDeviceId && (
                          <Badge variant="secondary" className="ml-2 text-xs">
                            Current
                          </Badge>
                        )}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Speaker Selection (supported browsers only) */}
          {supportsOutputSelection && outputDevices.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="speakers" className="flex items-center gap-2">
                  <Monitor className="h-4 w-4" />
                  Speakers
                </Label>
                <Badge variant="secondary" className="text-xs">
                  {outputDevices.length} available
                </Badge>
              </div>
              <Select value={selectedOutputId} onValueChange={setSelectedOutputId}>
                <SelectTrigger id="speakers" className="w-full">
                  <SelectValue placeholder="Select speakers" />
                </SelectTrigger>
                <SelectContent>
                  {outputDevices.map(device => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      <div className="flex items-center gap-2">
                        <Monitor className="h-3 w-3" />
                        <span>{getSimplifiedLabel(device)}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {!supportsOutputSelection && (
            <p className="text-xs text-muted-foreground">
              Speaker selection is not supported in this browser. Use your system audio settings
              instead.
            </p>
          )}

          {/* Refresh button */}
          <div className="flex justify-center pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Refreshing...' : 'Refresh devices'}
            </Button>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleApply}
            disabled={isLoading || !hasChanges}
            className="min-w-[100px]"
          >
            {isLoading ? 'Applying...' : 'Apply'}
          </Button>
        </div>

        {hasChanges && (
          <p className="text-xs text-muted-foreground text-center -mt-2">
            Click "Apply" to switch to the selected devices
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
