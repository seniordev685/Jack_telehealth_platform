'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Video,
  Clock,
  FileText,
  Play,
  CheckCircle,
  AlertCircle,
  Calendar,
  Search,
} from 'lucide-react'
import Link from 'next/link'
import { format, isAfter, isBefore } from 'date-fns'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

interface Session {
  id: string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  date: string
  time: string
  scheduledAt: Date
  duration: number
  type: string
  status: string
  startedAt?: string
  completedAt?: string
  overdue?: boolean
  hasNote?: boolean
}

const statusConfig: Record<string, { color: string; icon: typeof Clock }> = {
  scheduled: { color: 'bg-blue-100 text-blue-700', icon: Calendar },
  booked: { color: 'bg-blue-100 text-blue-700', icon: Calendar },
  active: { color: 'bg-green-100 text-green-700', icon: Play },
  in_progress: { color: 'bg-green-100 text-green-700', icon: Play },
  needs_note: { color: 'bg-amber-100 text-amber-700', icon: FileText },
  completed: { color: 'bg-gray-100 text-gray-700', icon: CheckCircle },
  no_show: { color: 'bg-red-100 text-red-700', icon: AlertCircle },
  cancelled: { color: 'bg-red-100 text-red-700', icon: AlertCircle },
}

export default function SessionsPage() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState('upcoming')

  useEffect(() => {
    const fetchSessions = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(
          `/api/provider/sessions?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()

        if (data._error) {
          console.error('Provider sessions API returned error:', data._error)
          setSessions([])
          setLoading(false)
          return
        }

        if (data.sessions) {
          // Transform sessions to ensure scheduledAt is a Date object and patient is a string
          interface SessionData {
            id: string
            appointmentId: string
            scheduledAt: string | Date
            duration?: number
            status?: string
            patient?: { name?: string; id?: string; avatarUrl?: string }
            provider?: { name?: string; id?: string }
            specialty?: string
            summary?: string
            hasNote?: boolean
            hasRecording?: boolean
          }
          const transformedSessions = data.sessions.map((session: SessionData) => ({
            ...session,
            scheduledAt: new Date(session.scheduledAt),
            // Handle patient as either object or string for backward compatibility
            patient:
              typeof session.patient === 'object'
                ? (session.patient as { displayName?: string; name?: string }).displayName ||
                  (session.patient as { displayName?: string; name?: string }).name ||
                  'Patient'
                : typeof session.patient === 'string'
                  ? session.patient
                  : 'Patient',
            avatar:
              typeof session.patient === 'object'
                ? (session.patient as { avatarUrl?: string }).avatarUrl
                : (session as { avatar?: string }).avatar,
            patientId: ((typeof session.patient === 'object'
              ? (session.patient as { id?: string }).id
              : (session as { patientId?: string }).patientId) || '') as string,
          }))
          setSessions(transformedSessions)
        } else {
          setSessions([])
        }
      } catch (_error) {
        console.error('Error fetching sessions:', _error)
        setSessions([])
      } finally {
        setLoading(false)
      }
    }

    fetchSessions()
  }, [user])

  const categorizedSessions = useMemo(() => {
    const now = new Date()
    const upcoming: Session[] = []
    const inProgress: Session[] = []
    const needsNote: Session[] = []
    const completed: Session[] = []
    const noShow: Session[] = []

    sessions.forEach(session => {
      // Handle no_show and cancelled sessions
      if (session.status === 'no_show' || session.status === 'cancelled') {
        noShow.push(session)
        return
      }

      // Calculate session end time (scheduledAt is guaranteed to be a Date)
      const sessionEnd = new Date(session.scheduledAt.getTime() + session.duration * 60 * 1000)
      const sessionHasEnded = isBefore(sessionEnd, now)

      // Session is only "active" if status is active/in_progress AND time hasn't ended
      const isActive =
        (session.status === 'active' || session.status === 'in_progress') && !sessionHasEnded

      // If session status is active but time has ended, it needs a note
      const sessionEndedNeedsNote =
        (session.status === 'active' || session.status === 'in_progress') &&
        sessionHasEnded &&
        !session.hasNote

      const isUpcoming =
        isAfter(session.scheduledAt, now) &&
        (session.status === 'booked' || session.status === 'scheduled')
      const needsNoteStatus =
        session.status === 'needs_note' ||
        (!session.hasNote && session.status === 'completed') ||
        sessionEndedNeedsNote
      const isCompleted = session.status === 'completed' && session.hasNote

      if (isActive) {
        inProgress.push(session)
      } else if (needsNoteStatus) {
        needsNote.push(session)
      } else if (isUpcoming) {
        upcoming.push(session)
      } else if (isCompleted) {
        completed.push(session)
      }
    })

    return { upcoming, inProgress, needsNote, completed, noShow }
  }, [sessions])

  const filteredSessions = useMemo(() => {
    const category =
      categorizedSessions[
        activeTab === 'upcoming'
          ? 'upcoming'
          : activeTab === 'in_progress'
            ? 'inProgress'
            : activeTab === 'needs_note'
              ? 'needsNote'
              : activeTab === 'no_show'
                ? 'noShow'
                : 'completed'
      ]

    if (!searchQuery.trim()) return category

    const query = searchQuery.toLowerCase()
    return category.filter(
      session =>
        session.patient.toLowerCase().includes(query) ||
        session.type.toLowerCase().includes(query) ||
        session.appointmentId.toLowerCase().includes(query)
    )
  }, [categorizedSessions, activeTab, searchQuery])

  if (loading) {
    return <LoadingSpinner message="Loading sessions..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Sessions</h1>
          <p className="text-muted-foreground">Manage and track all your therapy sessions.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search sessions..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-5">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                <Calendar className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{categorizedSessions.upcoming.length}</p>
                <p className="text-sm text-muted-foreground">Upcoming</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <Play className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{categorizedSessions.inProgress.length}</p>
                <p className="text-sm text-muted-foreground">In Progress</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <FileText className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{categorizedSessions.needsNote.length}</p>
                <p className="text-sm text-muted-foreground">Needs Note</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100">
                <CheckCircle className="h-5 w-5 text-gray-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{categorizedSessions.completed.length}</p>
                <p className="text-sm text-muted-foreground">Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100">
                <AlertCircle className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{categorizedSessions.noShow.length}</p>
                <p className="text-sm text-muted-foreground">No Show</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-full grid grid-cols-3 sm:grid-cols-5 h-auto gap-y-2">
          <TabsTrigger value="upcoming" className="text-xs sm:text-sm px-2">
            Upcoming
          </TabsTrigger>
          <TabsTrigger value="in_progress" className="text-xs sm:text-sm px-2">
            Active
          </TabsTrigger>
          <TabsTrigger value="needs_note" className="relative text-xs sm:text-sm px-2">
            <span className="truncate">Notes</span>
            {categorizedSessions.needsNote.length > 0 && (
              <span className="ml-1 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] sm:text-xs text-white">
                {categorizedSessions.needsNote.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="completed" className="text-xs sm:text-sm px-2">
            Done
          </TabsTrigger>
          <TabsTrigger value="no_show" className="text-xs sm:text-sm px-2">
            No Show
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          <Card>
            <CardHeader>
              <CardTitle>Upcoming Sessions</CardTitle>
              <CardDescription>Sessions scheduled for the future</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No upcoming sessions</p>
                </div>
              ) : (
                filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="in_progress">
          <Card>
            <CardHeader>
              <CardTitle>In Progress</CardTitle>
              <CardDescription>Currently active sessions</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Play className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No active sessions</p>
                </div>
              ) : (
                filteredSessions.map(session => (
                  <SessionCard key={session.id} session={session} showJoin />
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="needs_note">
          <Card>
            <CardHeader>
              <CardTitle>Needs Note</CardTitle>
              <CardDescription>Sessions awaiting documentation</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>All notes are up to date!</p>
                </div>
              ) : (
                filteredSessions.map(session => (
                  <SessionCard key={session.id} session={session} showNote />
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="completed">
          <Card>
            <CardHeader>
              <CardTitle>Completed</CardTitle>
              <CardDescription>Past sessions with completed notes</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No completed sessions yet</p>
                </div>
              ) : (
                filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="no_show">
          <Card>
            <CardHeader>
              <CardTitle>No Show / Cancelled</CardTitle>
              <CardDescription>Sessions that were missed or cancelled</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {filteredSessions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <AlertCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No missed or cancelled sessions</p>
                </div>
              ) : (
                filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function SessionCard({
  session,
  showJoin,
  showNote,
}: {
  session: Session
  showJoin?: boolean
  showNote?: boolean
}) {
  const config = statusConfig[session.status] || statusConfig.scheduled
  const StatusIcon = config.icon

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-4">
      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
        <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
          <AvatarImage src={session.avatar} />
          <AvatarFallback>
            {session.patient
              .split(' ')
              .map(n => n[0])
              .join('')
              .toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium truncate">{session.patient}</p>
            <Badge variant="secondary" className={config.color}>
              <StatusIcon className="mr-1 h-3 w-3" />
              {session.status.replace('_', ' ')}
            </Badge>
            {session.overdue && (
              <Badge variant="destructive" className="gap-1">
                <AlertCircle className="h-3 w-3" />
                Overdue
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground truncate">{session.type}</p>
          <div className="flex items-center gap-2 sm:gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Calendar className="h-3 w-3" />
              {format(new Date(session.date), 'MMM d, yyyy')}
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Clock className="h-3 w-3" />
              {session.time} ({session.duration} min)
            </span>
            {session.completedAt && (
              <span className="text-green-600 whitespace-nowrap">
                Completed at {session.completedAt}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        {showJoin && (
          <Button asChild className="w-full sm:w-auto">
            <Link href={`/dashboard/provider/sessions/active?session=${session.appointmentId}`}>
              <Video className="mr-2 h-4 w-4" />
              Join Session
            </Link>
          </Button>
        )}
        {showNote && (
          <Button asChild className="w-full sm:w-auto">
            <Link
              href={`/dashboard/provider/notes?session=${session.appointmentId}&patient=${encodeURIComponent(session.patient)}`}
            >
              <FileText className="mr-2 h-4 w-4" />
              Add Note
            </Link>
          </Button>
        )}
        {!showJoin && !showNote && (
          <Button variant="outline" size="sm" asChild className="w-full sm:w-auto">
            <Link href={`/dashboard/provider/sessions/${session.appointmentId}`}>View Details</Link>
          </Button>
        )}
      </div>
    </div>
  )
}
