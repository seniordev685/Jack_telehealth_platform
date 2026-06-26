'use client'

import { useState, useMemo, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { Video, Clock, FileText, Calendar, Search, Play, AlertCircle } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'
import { format } from 'date-fns'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { canJoinAppointment } from '@/lib/appointments/state'

interface Session {
  id: string
  appointmentId: string
  patientId?: string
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
  hasNote?: boolean
  hasRecording?: boolean
  noteId?: string
  recordingId?: string
}

const statusColors: Record<string, string> = {
  booked: 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  scheduled: 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  active: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  in_progress: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  completed: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
  no_show: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
}

export default function PatientSessionsPage() {
  const { user } = useAuth()
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState('all')
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchCompletedSessions = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(`/api/sessions?uid=${encodeURIComponent(user.uid)}`, {
          credentials: 'include',
        })

        if (!response.ok) {
          throw new Error('Failed to fetch sessions')
        }

        const data = await response.json()
        interface SessionData {
          id: string
          appointmentId: string
          scheduledAt: string | Date
          endedAt?: string | Date
          duration?: number
          status?: string
          provider?: { displayName?: string; avatarUrl?: string }
          specialty?: string
          summary?: string
          hasNote?: boolean
          hasRecording?: boolean
        }
        const fetchedSessions = (data.sessions || []).map((session: SessionData) => ({
          ...session,
          scheduledAt: new Date(session.scheduledAt),
          endedAt: session.endedAt ? new Date(session.endedAt) : undefined,
        }))

        setSessions(fetchedSessions)
      } catch (error) {
        console.error('Error fetching completed sessions:', error)
        setSessions([])
      } finally {
        setLoading(false)
      }
    }

    fetchCompletedSessions()
  }, [user?.uid])

  const filteredSessions = useMemo(() => {
    let filtered = [...sessions]
    const now = new Date()

    if (activeTab === 'upcoming') {
      filtered = filtered.filter(
        s =>
          (s.status === 'booked' ||
            s.status === 'scheduled' ||
            s.status === 'active' ||
            s.status === 'in_progress') &&
          s.scheduledAt >= now
      )
    } else if (activeTab === 'with-notes') {
      filtered = filtered.filter(s => s.hasNote)
    } else if (activeTab === 'with-recordings') {
      filtered = filtered.filter(s => s.hasRecording)
    } else if (activeTab === 'no-show') {
      filtered = filtered.filter(s => s.status === 'no_show' || s.status === 'cancelled')
    } else if (activeTab === 'completed') {
      filtered = filtered.filter(s => s.status === 'completed')
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(
        session =>
          session.provider.displayName.toLowerCase().includes(query) ||
          session.specialty?.toLowerCase().includes(query) ||
          session.summary?.toLowerCase().includes(query) ||
          format(session.scheduledAt, 'MMMM d, yyyy').toLowerCase().includes(query) ||
          format(session.scheduledAt, 'h:mm a').toLowerCase().includes(query)
      )
    }

    return filtered.sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime())
  }, [sessions, searchQuery, activeTab])

  const stats = useMemo(() => {
    const now = new Date()
    return {
      total: sessions.length,
      upcoming: sessions.filter(
        s =>
          (s.status === 'booked' ||
            s.status === 'scheduled' ||
            s.status === 'active' ||
            s.status === 'in_progress') &&
          s.scheduledAt >= now
      ).length,
      completed: sessions.filter(s => s.status === 'completed').length,
      withNotes: sessions.filter(s => s.hasNote).length,
      withRecordings: sessions.filter(s => s.hasRecording).length,
      noShow: sessions.filter(s => s.status === 'no_show' || s.status === 'cancelled').length,
    }
  }, [sessions])

  const _formatSessionDate = (date: Date) => {
    return format(date, 'MMMM d, yyyy')
  }

  const _formatSessionTime = (start: Date, end?: Date, duration?: number) => {
    const startTime = format(start, 'h:mm a')
    if (end) {
      const endTime = format(end, 'h:mm a')
      return `${startTime} - ${endTime}`
    } else if (duration) {
      const endTime = new Date(start.getTime() + duration * 60 * 1000)
      return `${startTime} - ${format(endTime, 'h:mm a')}`
    }
    return startTime
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Sessions</h1>
          <p className="text-muted-foreground">
            View your completed therapy sessions and access session materials.
          </p>
        </div>
      </div>

      <div className="flex gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search sessions by provider, specialty, date, or summary..."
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
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/20">
                <Calendar className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.upcoming}</p>
                <p className="text-sm text-muted-foreground">Upcoming</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/20">
                <Video className="h-5 w-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.completed}</p>
                <p className="text-sm text-muted-foreground">Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/20">
                <FileText className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.withNotes}</p>
                <p className="text-sm text-muted-foreground">With Notes</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/20">
                <Play className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.withRecordings}</p>
                <p className="text-sm text-muted-foreground">Recordings</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100 dark:bg-red-900/20">
                <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.noShow}</p>
                <p className="text-sm text-muted-foreground">No Show</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 sm:grid-cols-6 h-auto gap-y-2">
          <TabsTrigger value="all" className="text-xs sm:text-sm">
            All
          </TabsTrigger>
          <TabsTrigger value="upcoming" className="text-xs sm:text-sm">
            Upcoming
          </TabsTrigger>
          <TabsTrigger value="completed" className="text-xs sm:text-sm">
            Done
          </TabsTrigger>
          <TabsTrigger value="with-notes" className="text-xs sm:text-sm">
            Notes
          </TabsTrigger>
          <TabsTrigger value="with-recordings" className="text-xs sm:text-sm">
            Videos
          </TabsTrigger>
          <TabsTrigger value="no-show" className="text-xs sm:text-sm">
            No Show
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground">Loading sessions...</p>
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery ? 'No sessions found matching your search.' : 'No sessions yet.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Your therapy sessions will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>

        <TabsContent value="upcoming" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingSpinner message="Loading sessions..." />
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery
                    ? 'No upcoming sessions found matching your search.'
                    : 'No upcoming sessions.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Your upcoming sessions will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>

        <TabsContent value="with-notes" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingSpinner message="Loading sessions..." />
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery
                    ? 'No sessions with notes found matching your search.'
                    : 'No sessions with notes found.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Sessions with clinical notes will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>

        <TabsContent value="with-recordings" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingSpinner message="Loading sessions..." />
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Play className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery
                    ? 'No sessions with recordings found matching your search.'
                    : 'No sessions with recordings found.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Sessions with recordings will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>

        <TabsContent value="completed" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingSpinner message="Loading sessions..." />
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery
                    ? 'No completed sessions found matching your search.'
                    : 'No completed sessions yet.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Your completed sessions will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>

        <TabsContent value="no-show" className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingSpinner message="Loading sessions..." />
              </CardContent>
            </Card>
          ) : filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">
                  {searchQuery
                    ? 'No missed or cancelled sessions found matching your search.'
                    : 'No missed or cancelled sessions.'}
                </p>
                <p className="text-muted-foreground">
                  {searchQuery
                    ? 'Try adjusting your search terms.'
                    : 'Sessions that were missed or cancelled will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredSessions.map(session => <SessionCard key={session.id} session={session} />)
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function SessionCard({ session }: { session: Session }) {
  const dateStr = formatSessionDate(session.scheduledAt)
  const timeStr = formatSessionTime(session.scheduledAt, session.endedAt, session.duration)

  // Check if session can be joined now
  const canJoin = canJoinAppointment({
    id: session.id,
    patientId: session.patientId || '',
    providerId: '',
    scheduledAt: session.scheduledAt,
    duration: session.duration,
    status: (session.status || 'booked') as
      | 'booked'
      | 'active'
      | 'needs_note'
      | 'completed'
      | 'cancelled',
    createdAt: session.scheduledAt,
    updatedAt: session.scheduledAt,
  })

  const isUpcoming =
    session.status === 'booked' ||
    session.status === 'scheduled' ||
    session.status === 'active' ||
    session.status === 'in_progress'

  return (
    <Card key={session.id} className="hover:shadow-md transition-shadow">
      <CardContent className="p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4 flex-1">
            <Avatar className="h-14 w-14">
              <AvatarImage
                src={session.provider.avatarUrl || '/placeholder.svg'}
                alt={session.provider.displayName}
              />
              <AvatarFallback>{session.provider.displayName.charAt(0)}</AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <div className="flex items-center gap-3">
                <h3 className="font-semibold text-foreground">{session.provider.displayName}</h3>
                <Badge className={statusColors[session.status] || statusColors.completed}>
                  {session.status === 'in_progress'
                    ? 'In Progress'
                    : session.status.charAt(0).toUpperCase() +
                      session.status.slice(1).replace('_', ' ')}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {session.specialty || 'Therapy Session'}
              </p>
              <div className="flex flex-wrap items-center gap-4 mt-2">
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Calendar className="h-4 w-4" />
                  {dateStr}
                </span>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  {timeStr}
                </span>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Video className="h-4 w-4" />
                  Video Session
                </span>
              </div>
              {session.summary && (
                <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{session.summary}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isUpcoming && canJoin && (
              <Button size="sm" asChild>
                <Link href={`/dashboard/patient/care-room?session=${session.appointmentId}`}>
                  <Video className="mr-2 h-4 w-4" />
                  Join Now
                </Link>
              </Button>
            )}
            {session.hasNote && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/dashboard/patient/sessions/${session.appointmentId}?view=note`}>
                  <FileText className="mr-2 h-4 w-4" />
                  View Note
                </Link>
              </Button>
            )}
            {session.hasRecording && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/dashboard/patient/sessions/${session.appointmentId}?view=recording`}>
                  <Play className="mr-2 h-4 w-4" />
                  View Recording
                </Link>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function formatSessionDate(date: Date): string {
  return format(date, 'MMMM d, yyyy')
}

function formatSessionTime(start: Date, end?: Date, duration?: number): string {
  const startTime = format(start, 'h:mm a')
  if (end) {
    const endTime = format(end, 'h:mm a')
    return `${startTime} - ${endTime}`
  } else if (duration) {
    const endTime = new Date(start.getTime() + duration * 60 * 1000)
    return `${startTime} - ${format(endTime, 'h:mm a')}`
  }
  return startTime
}
