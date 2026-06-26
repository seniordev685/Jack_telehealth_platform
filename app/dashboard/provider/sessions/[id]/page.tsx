'use client'

import { useState, useEffect } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  ArrowLeft,
  Calendar,
  Clock,
  Video,
  FileText,
  Play,
  Loader2,
  Mail,
  Phone,
  Save,
  X,
} from 'lucide-react'
import { RecordingPlayer } from '@/components/meeting/recording-player'
import Link from 'next/link'
import { format } from 'date-fns'
import { useAuth } from '@/lib/auth/context'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { toast } from 'sonner'

interface ProviderSessionDetail {
  id: string
  appointmentId: string
  patient: {
    id: string
    displayName: string
    avatarUrl?: string
    email?: string
    phone?: string
  }
  scheduledAt: Date
  startedAt?: Date
  endedAt?: Date
  duration: number
  status: string
  summary?: string
  note?: {
    noteId: string
    subjective: string
    objective: string
    assessment: string
    plan: string
    isSigned: boolean
    signedAt?: Date
  }
  recording?: {
    recordingId: string
    recordingUrl: string
    duration: number
    status: string
  }
}

const statusColors: Record<string, string> = {
  booked: 'bg-blue-100 text-blue-700',
  scheduled: 'bg-blue-100 text-blue-700',
  active: 'bg-green-100 text-green-700',
  in_progress: 'bg-green-100 text-green-700',
  needs_note: 'bg-amber-100 text-amber-700',
  completed: 'bg-gray-100 text-gray-700',
  cancelled: 'bg-red-100 text-red-700',
}

export default function ProviderSessionDetailPage() {
  const { user } = useAuth()
  const params = useParams()
  const searchParams = useSearchParams()
  const router = useRouter()
  const sessionId = params.id as string
  const view = searchParams.get('view') || 'summary'
  const [session, setSession] = useState<ProviderSessionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [showNoteDialog, setShowNoteDialog] = useState(false)
  const [soapNote, setSoapNote] = useState({
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
  })
  const [savingNote, setSavingNote] = useState(false)
  const [downloadingRecording, setDownloadingRecording] = useState(false)
  const [playingRecording, setPlayingRecording] = useState(false)

  useEffect(() => {
    const fetchSession = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(
          `/api/provider/sessions/${encodeURIComponent(sessionId)}?providerId=${encodeURIComponent(user.uid)}`,
          {
            credentials: 'include',
          }
        )

        if (!response.ok) {
          throw new Error('Failed to fetch session')
        }

        const data = await response.json()
        const fetchedSession = data.session

        if (fetchedSession) {
          fetchedSession.scheduledAt = new Date(fetchedSession.scheduledAt)
          if (fetchedSession.startedAt) {
            fetchedSession.startedAt = new Date(fetchedSession.startedAt)
          }
          if (fetchedSession.endedAt) {
            fetchedSession.endedAt = new Date(fetchedSession.endedAt)
          }
          if (fetchedSession.note?.signedAt) {
            fetchedSession.note.signedAt = new Date(fetchedSession.note.signedAt)
          }
          setSession(fetchedSession)
        }
      } catch (error) {
        console.error('Error fetching session:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchSession()
  }, [user, sessionId])

  const [recordingUrl, setRecordingUrl] = useState<string | null>(null)

  const handlePlayRecording = async () => {
    if (!session?.recording?.recordingId || !user) return

    setPlayingRecording(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch(
        `/api/sessions/${sessionId}/recordings/${session.recording.recordingId}/download`,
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
        `/api/sessions/${sessionId}/recordings/${session.recording.recordingId}/download`,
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
        link.download = `recording-${sessionId}.mp4`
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

  const handleSaveNote = async () => {
    if (!session || !user?.uid) return

    if (!soapNote.subjective || !soapNote.objective || !soapNote.assessment || !soapNote.plan) {
      toast.error('Please fill in all SOAP sections')
      return
    }

    if (!session.patient?.id) {
      toast.error('Patient information is missing. Please refresh the page and try again.')
      return
    }

    setSavingNote(true)
    try {
      const response = await fetch('/api/provider/notes/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appointmentId: session.appointmentId,
          providerId: user.uid,
          patientId: session.patient.id,
          subjective: soapNote.subjective,
          objective: soapNote.objective,
          assessment: soapNote.assessment,
          plan: soapNote.plan,
          isSigned: true,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to save note')
      }

      toast.success('Note saved successfully!')
      setShowNoteDialog(false)
      setSoapNote({ subjective: '', objective: '', assessment: '', plan: '' })

      const refreshResponse = await fetch(
        `/api/provider/sessions/${encodeURIComponent(sessionId)}?providerId=${encodeURIComponent(user.uid)}`,
        { credentials: 'include' }
      )
      if (refreshResponse.ok) {
        const refreshData = await refreshResponse.json()
        if (refreshData.session) {
          refreshData.session.scheduledAt = new Date(refreshData.session.scheduledAt)
          if (refreshData.session.startedAt)
            refreshData.session.startedAt = new Date(refreshData.session.startedAt)
          if (refreshData.session.endedAt)
            refreshData.session.endedAt = new Date(refreshData.session.endedAt)
          if (refreshData.session.note?.signedAt)
            refreshData.session.note.signedAt = new Date(refreshData.session.note.signedAt)
          setSession(refreshData.session)
        }
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error saving note:', error)
      toast.error(err.message || 'Failed to save note')
    } finally {
      setSavingNote(false)
    }
  }

  if (loading) {
    return <LoadingSpinner message="Loading session details..." fullScreen />
  }

  if (!session) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild>
          <Link href="/dashboard/provider/sessions">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Sessions
          </Link>
        </Button>
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground">Session not found</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const dateStr = format(session.scheduledAt, 'MMMM d, yyyy')
  const timeStr = session.endedAt
    ? `${format(session.scheduledAt, 'h:mm a')} - ${format(session.endedAt, 'h:mm a')}`
    : format(session.scheduledAt, 'h:mm a')

  const now = new Date()
  const scheduledTime = new Date(session.scheduledAt)
  const sessionEndTime = new Date(scheduledTime.getTime() + session.duration * 60000)
  const fifteenMinutesBefore = new Date(scheduledTime.getTime() - 15 * 60000)

  const canStartSession =
    (session.status === 'booked' ||
      session.status === 'scheduled' ||
      session.status === 'active') &&
    now >= fifteenMinutesBefore &&
    now <= sessionEndTime

  const isUpcoming = session.status === 'booked' || session.status === 'scheduled'
  const _isCompleted = session.status === 'completed'
  const _isCancelled = session.status === 'cancelled'

  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild>
        <Link href="/dashboard/provider/sessions">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Sessions
        </Link>
      </Button>

      <div className="grid gap-6 lg:grid-cols-3">
        {}
        <div className="lg:col-span-2 space-y-6">
          {}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16">
                    <AvatarImage
                      src={session.patient.avatarUrl || '/placeholder.svg'}
                      alt={session.patient.displayName}
                    />
                    <AvatarFallback>
                      {session.patient.displayName
                        .split(' ')
                        .map(n => n[0])
                        .join('')
                        .toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="text-2xl">{session.patient.displayName}</CardTitle>
                    <CardDescription>Patient Session</CardDescription>
                  </div>
                </div>
                <Badge className={statusColors[session.status] || statusColors.completed}>
                  {session.status.replace('_', ' ').charAt(0).toUpperCase() +
                    session.status.replace('_', ' ').slice(1)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Calendar className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Date</p>
                    <p className="font-medium">{dateStr}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10">
                    <Clock className="h-5 w-5 text-accent" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Time</p>
                    <p className="font-medium">{timeStr}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-chart-4/10">
                    <Video className="h-5 w-5 text-chart-4" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Session Type</p>
                    <p className="font-medium">Video Session</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-chart-3/10">
                    <Clock className="h-5 w-5 text-chart-3" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Duration</p>
                    <p className="font-medium">{session.duration} minutes</p>
                  </div>
                </div>
              </div>
              {session.patient.email || session.patient.phone ? (
                <div className="pt-4 border-t">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {session.patient.email && (
                      <div className="flex items-center gap-3">
                        <Mail className="h-4 w-4 text-muted-foreground" />
                        <a
                          href={`mailto:${session.patient.email}`}
                          className="text-sm text-primary hover:underline"
                        >
                          {session.patient.email}
                        </a>
                      </div>
                    )}
                    {session.patient.phone && (
                      <div className="flex items-center gap-3">
                        <Phone className="h-4 w-4 text-muted-foreground" />
                        <a
                          href={`tel:${session.patient.phone}`}
                          className="text-sm text-primary hover:underline"
                        >
                          {session.patient.phone}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {}
          {canStartSession && (
            <Card className="border-primary bg-primary/5">
              <CardContent className="py-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold mb-1">Ready to start session</h3>
                    <p className="text-sm text-muted-foreground">
                      You can join the session room now
                    </p>
                  </div>
                  <Button asChild size="lg" className="ml-4">
                    <Link
                      href={`/dashboard/provider/sessions/active?appointmentId=${session.appointmentId}`}
                    >
                      <Video className="mr-2 h-5 w-5" />
                      Start Session
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {}
          {isUpcoming && !canStartSession && (
            <Card className="border-blue-200 bg-blue-50">
              <CardContent className="py-6">
                <div className="flex items-center gap-3">
                  <Calendar className="h-5 w-5 text-blue-600" />
                  <div>
                    <h3 className="font-semibold text-blue-900">Upcoming Session</h3>
                    <p className="text-sm text-blue-700">
                      You can start this session 15 minutes before the scheduled time
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {}
          <Tabs
            value={view}
            onValueChange={v => router.push(`/dashboard/provider/sessions/${sessionId}?view=${v}`)}
          >
            <TabsList>
              <TabsTrigger value="summary">Summary</TabsTrigger>
              {session.note && <TabsTrigger value="note">Clinical Note</TabsTrigger>}
              {session.recording && <TabsTrigger value="recording">Recording</TabsTrigger>}
            </TabsList>

            <TabsContent value="summary" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Session Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground leading-relaxed">
                    {session.summary || 'No summary available for this session.'}
                  </p>
                </CardContent>
              </Card>
            </TabsContent>

            {session.note && (
              <TabsContent value="note" className="space-y-4">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle>Clinical Note (SOAP Format)</CardTitle>
                      {session.note.isSigned && (
                        <Badge className="bg-green-100 text-green-700">
                          Signed{' '}
                          {session.note.signedAt
                            ? format(session.note.signedAt, 'MMM d, yyyy')
                            : ''}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div>
                      <h4 className="font-semibold text-foreground mb-2">Subjective</h4>
                      <p className="text-muted-foreground leading-relaxed">
                        {session.note.subjective}
                      </p>
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground mb-2">Objective</h4>
                      <p className="text-muted-foreground leading-relaxed">
                        {session.note.objective}
                      </p>
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground mb-2">Assessment</h4>
                      <p className="text-muted-foreground leading-relaxed">
                        {session.note.assessment}
                      </p>
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground mb-2">Plan</h4>
                      <p className="text-muted-foreground leading-relaxed">{session.note.plan}</p>
                    </div>
                  </CardContent>
                </Card>
                {!session.note.isSigned && (
                  <Card>
                    <CardContent className="pt-6">
                      <Button asChild>
                        <Link
                          href={`/dashboard/provider/notes?session=${session.appointmentId}&patient=${encodeURIComponent(session.patient.displayName)}`}
                        >
                          <FileText className="mr-2 h-4 w-4" />
                          Edit Note
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                )}
              </TabsContent>
            )}

            {session.recording && (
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
                        appointmentId={sessionId}
                        onDownload={handleDownloadRecording}
                        isDownloading={downloadingRecording}
                      />
                    ) : (
                      <div className="aspect-video bg-muted rounded-lg flex items-center justify-center">
                        <div className="text-center">
                          <Play className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                          <p className="text-sm text-muted-foreground mb-4">
                            Click to load recording
                          </p>
                          <Button
                            onClick={handlePlayRecording}
                            disabled={playingRecording || !session.recording?.recordingId}
                          >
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
        </div>

        {}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Quick Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Appointment ID</p>
                <p className="font-mono text-sm">{session.appointmentId}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <Badge className={statusColors[session.status] || statusColors.completed}>
                  {session.status.replace('_', ' ').charAt(0).toUpperCase() +
                    session.status.replace('_', ' ').slice(1)}
                </Badge>
              </div>
              {session.startedAt && (
                <div>
                  <p className="text-sm text-muted-foreground">Started At</p>
                  <p className="text-sm font-medium">{format(session.startedAt, 'h:mm a')}</p>
                </div>
              )}
              {session.endedAt && (
                <div>
                  <p className="text-sm text-muted-foreground">Ended At</p>
                  <p className="text-sm font-medium">{format(session.endedAt, 'h:mm a')}</p>
                </div>
              )}
              {session.note ? (
                <div>
                  <p className="text-sm text-muted-foreground">Clinical Note</p>
                  <p className="text-sm font-medium">Available</p>
                </div>
              ) : session.status === 'needs_note' ? (
                <div>
                  <p className="text-sm text-muted-foreground">Clinical Note</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => setShowNoteDialog(true)}
                  >
                    <FileText className="mr-2 h-4 w-4" />
                    Add Note
                  </Button>
                </div>
              ) : null}
              {session.recording && (
                <div>
                  <p className="text-sm text-muted-foreground">Recording</p>
                  <p className="text-sm font-medium">Available</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" className="w-full" asChild>
                <Link
                  href={`/dashboard/provider/patients?patientId=${session.patient.displayName}`}
                >
                  View Patient Profile
                </Link>
              </Button>
              {session.status === 'needs_note' && (
                <Button className="w-full" onClick={() => setShowNoteDialog(true)}>
                  <FileText className="mr-2 h-4 w-4" />
                  Add Note
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {}
      <Dialog open={showNoteDialog} onOpenChange={setShowNoteDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Session Note - {session?.patient.displayName}</DialogTitle>
            <DialogDescription>
              {session && `${format(session.scheduledAt, "MMM d, yyyy 'at' h:mm a")}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="subjective">Subjective</Label>
              <Textarea
                id="subjective"
                placeholder="Patient's reported symptoms, concerns, and feelings..."
                value={soapNote.subjective}
                onChange={e => setSoapNote({ ...soapNote, subjective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="objective">Objective</Label>
              <Textarea
                id="objective"
                placeholder="Observable findings, behaviors, and clinical observations..."
                value={soapNote.objective}
                onChange={e => setSoapNote({ ...soapNote, objective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="assessment">Assessment</Label>
              <Textarea
                id="assessment"
                placeholder="Clinical interpretation, diagnosis updates, progress evaluation..."
                value={soapNote.assessment}
                onChange={e => setSoapNote({ ...soapNote, assessment: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan">Plan</Label>
              <Textarea
                id="plan"
                placeholder="Treatment plan, interventions, follow-up recommendations..."
                value={soapNote.plan}
                onChange={e => setSoapNote({ ...soapNote, plan: e.target.value })}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowNoteDialog(false)}
              disabled={savingNote}
            >
              <X className="mr-2 h-4 w-4" />
              Cancel
            </Button>
            <Button onClick={handleSaveNote} disabled={savingNote}>
              {savingNote ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save Note
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
