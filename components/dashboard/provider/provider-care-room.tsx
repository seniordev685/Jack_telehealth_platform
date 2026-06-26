'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  MessageSquare,
  Settings,
  Maximize2,
  ScreenShare,
  Clock,
  Wifi,
  FileText,
  User,
  Save,
  Circle,
} from 'lucide-react'

export function ProviderCareRoom() {
  const [videoEnabled, setVideoEnabled] = useState(true)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [recording, setRecording] = useState(false)
  const [notes, setNotes] = useState('')

  return (
    <div className="h-[calc(100vh-8rem)]">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-foreground">Session Room</h1>
          <Badge variant="secondary" className="bg-accent/20 text-accent">
            <span className="mr-1.5 h-2 w-2 rounded-full bg-accent animate-pulse inline-block"></span>
            In Session
          </Badge>
          {recording && (
            <Badge variant="destructive">
              <Circle className="mr-1.5 h-2 w-2 fill-current" />
              Recording
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>32:45</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-accent">
            <Wifi className="h-4 w-4" />
            <span>Good</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 h-[calc(100%-3rem)] lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card className="relative overflow-hidden bg-foreground h-full">
            <CardContent className="p-0 h-full">
              <div className="relative h-full flex items-center justify-center">
                <img
                  src="/patient-on-video-therapy-call.jpg"
                  alt="Video call"
                  className="w-full h-full object-cover"
                />

                <div className="absolute bottom-4 right-4 w-48 h-36 rounded-lg overflow-hidden border-2 border-background shadow-lg">
                  <img
                    src="/placeholder.svg?height=150&width=200"
                    alt="Your video"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="absolute top-4 left-4 flex items-center gap-3 bg-background/90 backdrop-blur rounded-lg px-4 py-2">
                  <Avatar className="h-10 w-10">
                    <AvatarImage src="/placeholder.svg?height=40&width=40" alt="Patient" />
                    <AvatarFallback>MJ</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-medium text-foreground">Michael Johnson</p>
                    <p className="text-xs text-muted-foreground">Age 32 • Anxiety, Depression</p>
                  </div>
                </div>

                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2">
                  <Button
                    variant={videoEnabled ? 'secondary' : 'destructive'}
                    size="icon"
                    className="h-12 w-12 rounded-full"
                    onClick={() => setVideoEnabled(!videoEnabled)}
                  >
                    {videoEnabled ? (
                      <Video className="h-5 w-5" />
                    ) : (
                      <VideoOff className="h-5 w-5" />
                    )}
                  </Button>
                  <Button
                    variant={audioEnabled ? 'secondary' : 'destructive'}
                    size="icon"
                    className="h-12 w-12 rounded-full"
                    onClick={() => setAudioEnabled(!audioEnabled)}
                  >
                    {audioEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </Button>
                  <Button variant="secondary" size="icon" className="h-12 w-12 rounded-full">
                    <ScreenShare className="h-5 w-5" />
                  </Button>
                  <Button
                    variant={recording ? 'destructive' : 'secondary'}
                    size="icon"
                    className="h-12 w-12 rounded-full"
                    onClick={() => setRecording(!recording)}
                  >
                    <Circle className={`h-5 w-5 ${recording ? 'fill-current' : ''}`} />
                  </Button>
                  <Button variant="secondary" size="icon" className="h-12 w-12 rounded-full">
                    <Settings className="h-5 w-5" />
                  </Button>
                  <Button variant="secondary" size="icon" className="h-12 w-12 rounded-full">
                    <Maximize2 className="h-5 w-5" />
                  </Button>
                  <Button variant="destructive" size="icon" className="h-12 w-12 rounded-full">
                    <PhoneOff className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Tabs defaultValue="notes" className="h-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="notes">
                <FileText className="h-4 w-4 mr-1" />
                Notes
              </TabsTrigger>
              <TabsTrigger value="patient">
                <User className="h-4 w-4 mr-1" />
                Patient
              </TabsTrigger>
              <TabsTrigger value="chat">
                <MessageSquare className="h-4 w-4 mr-1" />
                Chat
              </TabsTrigger>
            </TabsList>

            <TabsContent value="notes" className="mt-4">
              <Card>
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Session Notes</CardTitle>
                    <Badge variant="secondary" className="text-xs">
                      Auto-saving
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <Textarea
                    placeholder="Take notes during the session..."
                    className="min-h-[300px] resize-none"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                  />
                  <Button className="w-full mt-4">
                    <Save className="mr-2 h-4 w-4" />
                    Save Notes
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="patient" className="mt-4">
              <Card>
                <CardHeader className="py-3">
                  <CardTitle className="text-sm">Patient Context</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-12 w-12">
                      <AvatarImage src="/placeholder.svg?height=48&width=48" alt="Patient" />
                      <AvatarFallback>MJ</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium text-foreground">Michael Johnson</p>
                      <p className="text-sm text-muted-foreground">Patient since Oct 2025</p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-4 border-t border-border">
                    <div>
                      <p className="text-xs text-muted-foreground">Age</p>
                      <p className="text-sm font-medium text-foreground">32 years old</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Primary Concern</p>
                      <p className="text-sm font-medium text-foreground">Anxiety, Depression</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Sessions</p>
                      <p className="text-sm font-medium text-foreground">12 completed</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Last Session</p>
                      <p className="text-sm font-medium text-foreground">Jan 6, 2026</p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-border">
                    <p className="text-xs text-muted-foreground mb-2">Recent Notes</p>
                    <p className="text-sm text-foreground">
                      Patient reported improved sleep patterns. Continuing CBT exercises. Discussed
                      work-related stress triggers.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="chat" className="mt-4">
              <Card className="h-[400px] flex flex-col">
                <CardHeader className="py-3">
                  <CardTitle className="text-sm">Session Chat</CardTitle>
                </CardHeader>
                <CardContent className="flex-1 flex items-center justify-center text-muted-foreground">
                  <p className="text-sm">Chat messages will appear here</p>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
