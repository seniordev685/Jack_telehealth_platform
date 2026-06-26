'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  ArrowLeft,
  Calendar,
  Clock,
  Video,
  FileText,
  Printer,
  // Download,
  Play,
  Loader2,
  Brain,
} from 'lucide-react'
import { RecordingPlayer } from '@/components/meeting/recording-player'
import { format } from 'date-fns'
import Link from 'next/link'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { useAuth } from '@/lib/auth/context'
import { toast } from 'sonner'

interface SessionDetail {
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
  }
  scheduledAt: Date
  endedAt?: Date
  duration: number
  status: string
  specialty?: string
  summary?: string
  hasNote: boolean
  hasRecording: boolean
  noteId?: string
  recordingId?: string
  recording?: {
    recordingId: string
    recordingUrl: string
    duration: number
    status: string
  }
  clinicalNote?: {
    noteId: string
    subjective: string
    objective: string
    assessment: string
    plan: string
    signedAt: Date
    providerName: string
  }
}

export default function SessionDetailPage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const appointmentId = params.id as string
  const view = searchParams.get('view') || 'summary'

  const [session, setSession] = useState<SessionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [downloadingRecording, setDownloadingRecording] = useState(false)
  const [playingRecording, setPlayingRecording] = useState(false)
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null)

  useEffect(() => {
    const fetchSession = async () => {
      if (!appointmentId) return

      setLoading(true)
      setError(null)

      try {
        // Fetch session details (without auth since we're not using the LiveKit endpoint)
        const sessionResponse = await fetch(`/api/appointments/${appointmentId}`)

        if (!sessionResponse.ok) {
          throw new Error('Failed to fetch session')
        }

        const sessionData = await sessionResponse.json()

        console.log('[Session Detail] Fetched session:', sessionData)

        // Check if there's a note
        let clinicalNote = null
        if (sessionData.patient) {
          // Try to fetch the clinical note
          try {
            const noteResponse = await fetch(`/api/sessions/${appointmentId}/note`)

            if (noteResponse.ok) {
              const noteData = await noteResponse.json()
              clinicalNote = noteData.note
            }
          } catch (noteError) {
            console.log('[Session Detail] No note found or error fetching note:', noteError)
          }
        }

        // Check for recordings (requires authentication)
        let recording = null
        let hasRecording = false
        if (user) {
          try {
            const token = await user.getIdToken()
            const recordingsResponse = await fetch(`/api/sessions/${appointmentId}/recordings`, {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            })
            if (recordingsResponse.ok) {
              const recordingsData = await recordingsResponse.json()
              if (recordingsData.recordings && recordingsData.recordings.length > 0) {
                const completedRecording = recordingsData.recordings.find(
                  (r: { recording_status?: string }) => r.recording_status === 'completed'
                )
                if (completedRecording) {
                  recording = {
                    recordingId: completedRecording.recording_id,
                    recordingUrl: completedRecording.recording_url,
                    duration: completedRecording.duration_seconds || 0,
                    status: completedRecording.recording_status,
                  }
                  hasRecording = true
                }
              }
            }
          } catch (recordingError) {
            console.log(
              '[Session Detail] No recording found or error fetching recording:',
              recordingError
            )
          }
        }

        setSession({
          appointmentId: sessionData.appointmentId,
          provider: {
            displayName:
              `${sessionData.provider?.firstName || ''} ${sessionData.provider?.lastName || ''}`.trim() ||
              'Provider',
            avatarUrl: sessionData.provider?.avatarUrl,
          },
          scheduledAt: new Date(sessionData.scheduledAt),
          endedAt: sessionData.endedAt ? new Date(sessionData.endedAt) : undefined,
          duration: sessionData.duration || 50,
          status: sessionData.status || 'completed',
          specialty: undefined, // Not available from this endpoint
          summary: sessionData.summary,
          hasNote: !!clinicalNote,
          hasRecording,
          noteId: clinicalNote?.noteId,
          recordingId: recording?.recordingId,
          recording: recording || undefined,
          clinicalNote,
        })
        // Fetch AI summary (non-blocking)
        try {
          const summaryResponse = await fetch(
            `/api/sessions/${appointmentId}/summary?role=patient&uid=${user?.uid || ''}`
          )
          if (summaryResponse.ok) {
            const summaryData = await summaryResponse.json()
            if (summaryData.summary?.patient) {
              setAiSummary(summaryData.summary.patient)
            }
          }
        } catch {
          // Summary not available yet — silent fail
        }
      } catch (err: unknown) {
        const error = err instanceof Error ? err : { message: 'Unknown error' }
        console.error('[Session Detail] Error:', err)
        setError(error.message || 'Failed to load session')
      } finally {
        setLoading(false)
      }
    }

    fetchSession()
  }, [appointmentId])

  const handlePrint = () => {
    window.print()
  }

  const handlePlayRecording = async () => {
    if (!session?.recording?.recordingId || !user) return

    setPlayingRecording(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch(
        `/api/sessions/${appointmentId}/recordings/${session.recording.recordingId}/download`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (!response.ok) {
        throw new Error('Failed to get recording URL')
      }

      const data = await response.json()
      if (data.downloadUrl) {
        setRecordingUrl(data.downloadUrl)
        // Update session recording URL for the player
        if (session.recording) {
          setSession({
            ...session,
            recording: {
              ...session.recording,
              recordingUrl: data.downloadUrl,
            },
          })
        }
      } else {
        throw new Error('No download URL available')
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      toast.error(err.message || 'Failed to load recording')
    } finally {
      setPlayingRecording(false)
    }
  }

  const handleDownloadRecording = async () => {
    if (!session?.recording?.recordingId || !user) return

    setDownloadingRecording(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch(
        `/api/sessions/${appointmentId}/recordings/${session.recording.recordingId}/download`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (!response.ok) {
        throw new Error('Failed to get recording URL')
      }

      const data = await response.json()
      if (data.downloadUrl) {
        // Create a temporary link and trigger download
        const link = document.createElement('a')
        link.href = data.downloadUrl
        link.download = `recording-${appointmentId}.mp4`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        toast.success('Recording download started')
      } else {
        throw new Error('No download URL available')
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      toast.error(err.message || 'Failed to download recording')
    } finally {
      setDownloadingRecording(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <LoadingSpinner message="Loading session details..." />
      </div>
    )
  }

  if (error || !session) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild>
          <Link href="/dashboard/patient/sessions">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Sessions
          </Link>
        </Button>

        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-xl font-semibold mb-2">Session not found</h2>
            <p className="text-muted-foreground mb-4">
              {error || "The session you're looking for doesn't exist."}
            </p>
            <Button asChild>
              <Link href="/dashboard/patient/sessions">View All Sessions</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" asChild>
          <Link href="/dashboard/patient/sessions">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Sessions
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
        </div>
      </div>

      {/* Session Overview */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarImage src={session.provider.avatarUrl} />
                <AvatarFallback>{session.provider.displayName.charAt(0)}</AvatarFallback>
              </Avatar>
              <div>
                <CardTitle className="text-2xl">{session.provider.displayName}</CardTitle>
                {session.specialty && <p className="text-muted-foreground">{session.specialty}</p>}
              </div>
            </div>
            <Badge variant="secondary" className="capitalize">
              {session.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">{format(session.scheduledAt, 'MMMM d, yyyy')}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">
                {format(session.scheduledAt, 'h:mm a')} -{' '}
                {session.endedAt
                  ? format(session.endedAt, 'h:mm a')
                  : format(
                      new Date(session.scheduledAt.getTime() + session.duration * 60000),
                      'h:mm a'
                    )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">Video Session ({session.duration} minutes)</span>
            </div>
          </div>

          {session.summary && (
            <>
              <Separator className="my-4" />
              <div>
                <h3 className="font-semibold mb-2">Session Summary</h3>
                <p className="text-sm text-muted-foreground">{session.summary}</p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Tabs for Summary, Note, and Recording */}
      <Tabs
        value={view}
        onValueChange={value =>
          router.push(`/dashboard/patient/sessions/${appointmentId}?view=${value}`)
        }
      >
        <TabsList>
          <TabsTrigger value="summary">Summary</TabsTrigger>
          {session.hasNote && <TabsTrigger value="note">Clinical Note</TabsTrigger>}
          {session.hasRecording && <TabsTrigger value="recording">Recording</TabsTrigger>}
        </TabsList>

        <TabsContent value="summary" className="space-y-4">
          {aiSummary ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                    <Brain className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-base">Session Summary</CardTitle>
                    <CardDescription>
                      AI-assisted summary reviewed by your therapist
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-foreground">{aiSummary}</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="py-12 text-center">
                <Brain className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">Summary Not Yet Available</h3>
                <p className="text-muted-foreground text-sm">
                  Your session summary will appear here once your therapist has completed their
                  notes.
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {session.hasNote && (
          <TabsContent value="note" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Clinical Note</CardTitle>
                <CardDescription>
                  Completed by {session.clinicalNote?.providerName} on{' '}
                  {session.clinicalNote &&
                    format(new Date(session.clinicalNote.signedAt), "MMMM d, yyyy 'at' h:mm a")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Subjective */}
                <div>
                  <h3 className="font-semibold mb-2 text-blue-600">Subjective</h3>
                  <p className="text-sm whitespace-pre-wrap">{session.clinicalNote?.subjective}</p>
                </div>

                <Separator />

                {/* Objective */}
                <div>
                  <h3 className="font-semibold mb-2 text-green-600">Objective</h3>
                  <p className="text-sm whitespace-pre-wrap">{session.clinicalNote?.objective}</p>
                </div>

                <Separator />

                {/* Assessment */}
                <div>
                  <h3 className="font-semibold mb-2 text-orange-600">Assessment</h3>
                  <p className="text-sm whitespace-pre-wrap">{session.clinicalNote?.assessment}</p>
                </div>

                <Separator />

                {/* Plan */}
                <div>
                  <h3 className="font-semibold mb-2 text-purple-600">Plan</h3>
                  <p className="text-sm whitespace-pre-wrap">{session.clinicalNote?.plan}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {session.hasRecording && session.recording && (
          <TabsContent value="recording" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Session Recording</CardTitle>
                <CardDescription>
                  {session.recording.duration > 0 ? (
                    <>
                      Duration: {Math.floor(session.recording.duration / 60)} minutes{' '}
                      {Math.floor(session.recording.duration % 60)} seconds
                    </>
                  ) : (
                    'Duration: Not available'
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {recordingUrl ? (
                  <RecordingPlayer
                    recordingUrl={recordingUrl}
                    recordingId={session.recording.recordingId}
                    appointmentId={appointmentId}
                    onDownload={handleDownloadRecording}
                    isDownloading={downloadingRecording}
                  />
                ) : (
                  <div className="aspect-video bg-muted rounded-lg flex items-center justify-center">
                    <div className="text-center">
                      <Play className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                      <p className="text-sm text-muted-foreground mb-4">Click to load recording</p>
                      <Button onClick={handlePlayRecording} disabled={playingRecording}>
                        {playingRecording ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="mr-2 h-4 w-4" />
                        )}
                        Load Recording
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* No Note Message */}
      {!session.hasNote && view === 'note' && (
        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Clinical Note Not Available</h3>
            <p className="text-muted-foreground">
              Your provider is still completing the clinical note for this session.
            </p>
          </CardContent>
        </Card>
      )}

      {/* No Recording Message */}
      {!session.hasRecording && view === 'recording' && (
        <Card>
          <CardContent className="py-12 text-center">
            <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Recording Not Available</h3>
            <p className="text-muted-foreground">No recording is available for this session.</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
