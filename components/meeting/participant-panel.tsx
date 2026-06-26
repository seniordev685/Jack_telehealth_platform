'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Users,
  UserPlus,
  Search,
  // MoreVertical,
  Video,
  VideoOff,
  Shield,
  X,
  Check,
  Mic,
  MicOff,
} from 'lucide-react'
import { Input } from '@/components/ui/input'

interface WaitingParticipant {
  identity: string
  name: string
  avatarUrl?: string
  timestamp: Date
}

interface ActiveParticipant {
  identity: string
  name: string
  avatarUrl?: string
  hasVideo: boolean
  hasAudio: boolean
  isSpeaking: boolean
  isLocal: boolean
}

interface ParticipantPanelProps {
  waitingParticipants: WaitingParticipant[]
  activeParticipants: ActiveParticipant[]
  onAdmitParticipant: (identity: string) => void
  onAdmitAll: () => void
  onRemoveParticipant?: (identity: string) => void
  onMuteParticipant?: (identity: string) => void
  isHost?: boolean
}

export function ParticipantPanel({
  waitingParticipants,
  activeParticipants,
  onAdmitParticipant,
  onAdmitAll,
  onRemoveParticipant,
  onMuteParticipant: _onMuteParticipant,
  isHost = true,
}: ParticipantPanelProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  // Get user initials
  const getUserInitials = (name: string) => {
    const parts = name.trim().split(/\s+/)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    }
    return name.substring(0, 1).toUpperCase()
  }

  // Filter participants
  const filteredActive = activeParticipants.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const filteredWaiting = waitingParticipants.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <>
      {/* Trigger button - shows waiting count */}
      {waitingParticipants.length > 0 && (
        <Button
          onClick={() => setIsOpen(true)}
          className="fixed top-20 right-6 z-50 bg-blue-600 hover:bg-blue-700 shadow-lg"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          Admit {waitingParticipants.length} guest{waitingParticipants.length > 1 ? 's' : ''}
        </Button>
      )}

      {/* Participant icon with count */}
      <Button variant="ghost" size="icon" onClick={() => setIsOpen(true)} className="relative">
        <Users className="h-5 w-5" />
        <Badge className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs">
          {activeParticipants.length}
        </Badge>
      </Button>

      {/* Participant panel dialog */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md h-[600px] flex flex-col p-0">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle className="text-2xl">People</DialogTitle>
            <DialogDescription>Manage participants in this meeting</DialogDescription>
          </DialogHeader>

          {/* Search */}
          <div className="px-6 pb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search for people"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <ScrollArea className="flex-1 px-6">
            <div className="space-y-6 pb-6">
              {/* Waiting to be admitted */}
              {filteredWaiting.length > 0 && isHost && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm uppercase text-muted-foreground">
                        Waiting to be admitted
                      </h3>
                      <Badge variant="secondary">{filteredWaiting.length}</Badge>
                    </div>
                    {filteredWaiting.length > 1 && (
                      <Button
                        variant="link"
                        size="sm"
                        onClick={onAdmitAll}
                        className="text-blue-600 hover:text-blue-700"
                      >
                        Admit all
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {filteredWaiting.map(participant => (
                      <Card
                        key={participant.identity}
                        className="border-2 border-blue-500/20 bg-blue-500/5"
                      >
                        <CardContent className="p-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center">
                                {participant.avatarUrl ? (
                                  <img
                                    src={participant.avatarUrl}
                                    alt={participant.name}
                                    className="w-full h-full rounded-full object-cover"
                                  />
                                ) : (
                                  <span className="text-sm font-semibold text-white">
                                    {getUserInitials(participant.name)}
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className="font-medium text-sm">{participant.name}</p>
                                <p className="text-xs text-muted-foreground">Asking to join</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => onRemoveParticipant?.(participant.identity)}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => onAdmitParticipant(participant.identity)}
                                className="bg-blue-600 hover:bg-blue-700"
                              >
                                <Check className="h-4 w-4 mr-1" />
                                Admit
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* In the meeting */}
              {filteredActive.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="font-semibold text-sm uppercase text-muted-foreground">
                      In the meeting
                    </h3>
                    <Badge variant="secondary">{filteredActive.length}</Badge>
                  </div>

                  <div className="space-y-2">
                    {filteredActive.map(participant => (
                      <div
                        key={participant.identity}
                        className="flex items-center justify-between p-3 rounded-lg hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 flex-1">
                          <div className="relative">
                            <div className="w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center">
                              {participant.avatarUrl ? (
                                <img
                                  src={participant.avatarUrl}
                                  alt={participant.name}
                                  className="w-full h-full rounded-full object-cover"
                                />
                              ) : (
                                <span className="text-sm font-semibold text-white">
                                  {getUserInitials(participant.name)}
                                </span>
                              )}
                            </div>
                            {participant.isSpeaking && (
                              <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-green-500 rounded-full border-2 border-background flex items-center justify-center">
                                <div className="w-2 h-2 bg-green-600 rounded-full animate-pulse"></div>
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-sm truncate">{participant.name}</p>
                              {participant.isLocal && (
                                <Badge variant="secondary" className="text-xs">
                                  You
                                </Badge>
                              )}
                              {isHost && !participant.isLocal && (
                                <Shield className="h-3 w-3 text-muted-foreground" />
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {participant.hasAudio ? (
                              <Mic className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <MicOff className="h-4 w-4 text-red-500" />
                            )}
                            {participant.hasVideo ? (
                              <Video className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <VideoOff className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* No results */}
              {filteredActive.length === 0 && filteredWaiting.length === 0 && searchTerm && (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No participants found</p>
                </div>
              )}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  )
}
