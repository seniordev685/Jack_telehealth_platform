'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Video, Clock, ArrowRight, FileText } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { format } from 'date-fns'

interface Session {
  id: number | string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  time: string
  duration: string
  status:
    | 'completed'
    | 'in-progress'
    | 'upcoming'
    | 'scheduled'
    | 'active'
    | 'needs_note'
    | 'no_show'
  noteStatus: 'completed' | 'pending' | null
  scheduledAt: Date | string
}

const statusColors = {
  completed: 'bg-accent/20 text-accent',
  'in-progress': 'bg-primary/20 text-primary',
  active: 'bg-primary/20 text-primary',
  upcoming: 'bg-amber-100 text-amber-700',
  scheduled: 'bg-muted text-muted-foreground',
  needs_note: 'bg-chart-4/20 text-chart-4',
  pending: 'bg-chart-4/20 text-chart-4',
  booked: 'bg-muted text-muted-foreground',
  no_show: 'bg-red-100 text-red-700',
}

export function TodaySchedule() {
  const { user } = useAuth()
  const router = useRouter()
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    const fetchTodaySessions = async () => {
      try {
        const response = await fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`)
        const data = await response.json()

        if (data._error) {
          console.error('Provider dashboard API returned error:', data._error)
          setLoading(false)
          return
        }

        if (data.todaySchedule) {
          interface AppointmentData {
            id: string
            appointmentId: string
            patient: { name: string; id: string; avatarUrl?: string }
            scheduledAt: string | Date
            duration: number
            status: string
            noteStatus?: 'completed' | 'pending' | null
          }
          const formattedSessions: Session[] = data.todaySchedule.map((apt: AppointmentData) => ({
            id: apt.id,
            appointmentId: apt.appointmentId,
            patient: apt.patient.name,
            patientId: apt.patient.id,
            avatar: apt.patient.avatarUrl,
            time: format(new Date(apt.scheduledAt), 'h:mm a'),
            duration: `${apt.duration} min`,
            status: (apt.status === 'active' ? 'in-progress' : apt.status) as Session['status'],
            noteStatus: apt.noteStatus || null,
            scheduledAt: new Date(apt.scheduledAt),
          }))
          setSessions(formattedSessions)
        }
      } catch (error) {
        console.error("Error fetching today's schedule:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchTodaySessions()
  }, [user])

  const _handleStartSession = async (session: Session) => {
    router.push(`/dashboard/provider/sessions/active?appointmentId=${session.appointmentId}`)
  }

  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground">Today&apos;s Schedule</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className="flex items-center justify-between p-4 rounded-lg border border-border animate-pulse"
              >
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 bg-muted rounded-full"></div>
                  <div>
                    <div className="h-4 bg-muted rounded w-24 mb-2"></div>
                    <div className="h-3 bg-muted rounded w-32"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-foreground">Today&apos;s Schedule</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard/provider/schedule">
            Full schedule
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {sessions.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <p>No sessions scheduled for today.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map(session => (
              <div
                key={session.id}
                className="flex items-center justify-between p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors group"
              >
                <Link
                  href={`/dashboard/provider/sessions/${session.appointmentId}`}
                  className="flex items-center gap-4 flex-1 cursor-pointer"
                >
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={session.avatar || '/placeholder.svg'} alt={session.patient} />
                    <AvatarFallback>{session.patient.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-medium text-foreground group-hover:text-primary transition-colors">
                      {session.patient}
                    </p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      <span>{session.time}</span>
                      <span>•</span>
                      <span>{session.duration}</span>
                    </div>
                  </div>
                </Link>
                <div className="flex items-center gap-3">
                  <Badge className={statusColors[session.status as keyof typeof statusColors]}>
                    {session.status === 'in-progress'
                      ? 'In Progress'
                      : session.status === 'upcoming'
                        ? 'Starting Soon'
                        : session.status === 'needs_note'
                          ? 'Needs Note'
                          : session.status === 'no_show'
                            ? 'No Show'
                            : session.status.charAt(0).toUpperCase() + session.status.slice(1)}
                  </Badge>
                  {session.noteStatus === 'pending' && session.status === 'completed' && (
                    <Badge variant="outline" className="border-chart-4 text-chart-4">
                      <FileText className="mr-1 h-3 w-3" />
                      Needs Note
                    </Badge>
                  )}
                  {(session.status === 'in-progress' ||
                    session.status === 'active' ||
                    session.status === 'upcoming') && (
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white cursor-pointer"
                      onClick={e => {
                        e.preventDefault()
                        router.push(
                          `/dashboard/provider/sessions/active?appointmentId=${session.appointmentId}`
                        )
                      }}
                    >
                      <Video className="mr-2 h-4 w-4" />
                      Join Now
                    </Button>
                  )}
                  {session.status === 'needs_note' && (
                    <Button size="sm" variant="outline" asChild>
                      <Link
                        href={`/dashboard/provider/notes?session=${session.appointmentId}&patient=${encodeURIComponent(session.patient)}`}
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        Add Note
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
