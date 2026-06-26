'use client'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  MessageSquare,
  Maximize2,
  Minimize2,
  ScreenShare,
  CircleDot,
  FileVideo,
  Settings,
  Loader2,
} from 'lucide-react'

interface GoogleMeetControlsProps {
  videoEnabled: boolean
  audioEnabled: boolean
  isSharingScreen: boolean
  isRecording?: boolean
  isRecordingLoading?: boolean
  chatOpen: boolean
  isFullscreen: boolean
  unreadMessages: number
  hasCamera: boolean
  hasMicrophone: boolean
  showParticipantsButton?: boolean
  showRecordButton?: boolean
  showRecordingsButton?: boolean
  onVideoToggle: () => void
  onAudioToggle: () => void
  onScreenShareToggle: () => void
  onRecordingToggle?: () => void
  onChatToggle: () => void
  onFullscreenToggle: () => void
  onParticipantsToggle?: () => void
  onRecordingsToggle?: () => void
  onSettingsClick?: () => void
  onInfo?: () => void
  onEndCall: () => void
}

export function GoogleMeetControls({
  videoEnabled,
  audioEnabled,
  isSharingScreen,
  isRecording = false,
  isRecordingLoading = false,
  chatOpen,
  isFullscreen,
  unreadMessages,
  hasCamera,
  hasMicrophone,
  showParticipantsButton: _showParticipantsButton = false,
  showRecordButton = false,
  showRecordingsButton = false,
  onVideoToggle,
  onAudioToggle,
  onScreenShareToggle,
  onRecordingToggle,
  onChatToggle,
  onFullscreenToggle,
  onParticipantsToggle: _onParticipantsToggle,
  onRecordingsToggle,
  onSettingsClick,
  onInfo: _onInfo,
  onEndCall,
}: GoogleMeetControlsProps) {
  return (
    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-50 sm:bottom-6 w-full max-w-[calc(100vw-1rem)] sm:max-w-none flex justify-center px-2 sm:px-0">
      <div
        data-video-controls
        className="flex items-center gap-1 sm:gap-2 bg-gray-900/95 backdrop-blur-lg rounded-full px-2 py-2 sm:px-4 sm:py-3 shadow-2xl border border-white/10 max-w-full"
      >
        {/* Main controls */}
        <div className="flex items-center flex-nowrap">
          {/* Camera toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`h-10 w-10 sm:h-12 sm:w-12 rounded-full ${
                  videoEnabled
                    ? 'hover:bg-white/10 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
                onClick={onVideoToggle}
                disabled={!hasCamera && !videoEnabled}
              >
                {videoEnabled ? (
                  <Video className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <VideoOff className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
              {!hasCamera && !videoEnabled
                ? 'No camera available'
                : videoEnabled
                  ? 'Turn off camera'
                  : 'Turn on camera'}
            </TooltipContent>
          </Tooltip>

          {/* Microphone toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`h-10 w-10 sm:h-12 sm:w-12 rounded-full ${
                  audioEnabled
                    ? 'hover:bg-white/10 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
                onClick={onAudioToggle}
                disabled={!hasMicrophone}
              >
                {audioEnabled ? (
                  <Mic className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <MicOff className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
              {audioEnabled ? 'Mute' : 'Unmute'}
            </TooltipContent>
          </Tooltip>

          {/* Screen share toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`h-10 w-10 sm:h-12 sm:w-12 rounded-full ${
                  isSharingScreen
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'hover:bg-white/10 text-white'
                }`}
                onClick={onScreenShareToggle}
              >
                <ScreenShare className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
              {isSharingScreen ? 'Stop presenting' : 'Present now'}
            </TooltipContent>
          </Tooltip>

          {/* Recording toggle (provider only) */}
          {showRecordButton && onRecordingToggle && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={`h-10 w-10 sm:h-12 sm:w-12 rounded-full ${
                    isRecordingLoading
                      ? 'bg-yellow-600 hover:bg-yellow-700 text-white opacity-80'
                      : isRecording
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'hover:bg-white/10 text-white'
                  }`}
                  onClick={onRecordingToggle}
                  disabled={isRecordingLoading}
                >
                  {isRecordingLoading ? (
                    <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin" />
                  ) : (
                    <CircleDot
                      className={`h-4 w-4 sm:h-5 sm:w-5 ${isRecording ? 'fill-current animate-pulse' : ''}`}
                    />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={8}>
                {isRecordingLoading
                  ? isRecording
                    ? 'Stopping recording...'
                    : 'Starting recording...'
                  : isRecording
                    ? 'Stop recording'
                    : 'Start recording'}
              </TooltipContent>
            </Tooltip>
          )}

          {/* Chat toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`h-10 w-10 sm:h-12 sm:w-12 rounded-full relative ${
                  chatOpen
                    ? 'bg-white/20 hover:bg-white/30 text-white'
                    : 'hover:bg-white/10 text-white'
                }`}
                onClick={onChatToggle}
              >
                <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" />
                {unreadMessages > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-semibold">
                    {unreadMessages > 9 ? '9+' : unreadMessages}
                  </span>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
              {chatOpen ? 'Close chat' : 'Chat with everyone'}
            </TooltipContent>
          </Tooltip>

          {/* Fullscreen toggle - Hidden on small mobile */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="hidden min-[400px]:flex h-10 w-10 sm:h-12 sm:w-12 rounded-full hover:bg-white/10 text-white"
                onClick={onFullscreenToggle}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <Maximize2 className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
              {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            </TooltipContent>
          </Tooltip>

          {/* Settings */}
          {onSettingsClick && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 sm:h-12 sm:w-12 rounded-full hover:bg-white/10 text-white"
                  onClick={onSettingsClick}
                >
                  <Settings className="h-4 w-4 sm:h-5 sm:w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={8}>
                Device settings
              </TooltipContent>
            </Tooltip>
          )}

          {/* Participants toggle */}
          {/* {showParticipantsButton && onParticipantsToggle && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 sm:h-12 sm:w-12 rounded-full hover:bg-white/10 text-white"
                  onClick={onParticipantsToggle}
                >
                  <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Participants</TooltipContent>
            </Tooltip>
          )} */}

          {/* Recordings toggle - Hidden on small mobile */}
          {showRecordingsButton && onRecordingsToggle && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden min-[400px]:flex h-10 w-10 sm:h-12 sm:w-12 rounded-full hover:bg-white/10 text-white"
                  onClick={onRecordingsToggle}
                >
                  <FileVideo className="h-4 w-4 sm:h-5 sm:w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={8}>
                View recordings
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* End call */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 sm:h-12 sm:w-12 rounded-full bg-red-600 hover:bg-red-700 text-white"
              onClick={onEndCall}
            >
              <PhoneOff className="h-4 w-4 sm:h-5 sm:w-5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={8}>
            Leave call
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
