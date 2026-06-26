'use client'

import { memo, useState, useEffect, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Video, Clock, Calendar, Loader2, CreditCard } from 'lucide-react'
import Link from 'next/link'
import { useDashboardData } from '@/lib/contexts/dashboard-data'
import { Separator } from '@/components/ui/separator'

const UpcomingSessionsComponent = () => {
  const { upcomingSessions, loading } = useDashboardData()
  const [timeRemaining, setTimeRemaining] = useState<Record<string, string>>({})

  // Filter to only show today's sessions (not future dates)
  const todaySessions = useMemo(() => {
    if (!upcomingSessions) return []
    const now = new Date()
    const todayStart = new Date(now)
    todayStart.setHours(0, 0, 0, 0)
    const todayEnd = new Date(now)
    todayEnd.setHours(23, 59, 59, 999)

    return upcomingSessions.filter(session => {
      const scheduledAt = new Date(session.scheduledAt)
      return scheduledAt >= todayStart && scheduledAt <= todayEnd
    })
  }, [upcomingSessions])

  useEffect(() => {
    if (!todaySessions || todaySessions.length === 0) return

    // Update countdown every 10 seconds (less frequent for performance)
    const interval = setInterval(() => {
      const now = new Date()
      const newTimeRemaining: Record<string, string> = {}

      todaySessions.forEach(session => {
        const scheduled = new Date(session.scheduledAt)
        const diff = scheduled.getTime() - now.getTime()

        if (diff > 0) {
          const minutes = Math.floor(diff / 60000)
          const hours = Math.floor(minutes / 60)
          const days = Math.floor(hours / 24)

          let timeStr: string
          if (days > 0) {
            timeStr = `${days}d ${hours % 24}h`
          } else if (hours > 0) {
            timeStr = `${hours}h ${minutes % 60}m`
          } else {
            timeStr = `${minutes}m`
          }
          newTimeRemaining[session.id] = timeStr
        } else {
          newTimeRemaining[session.id] = 'Now'
        }
      })

      setTimeRemaining(newTimeRemaining)
    }, 10000) // Update every 10 seconds instead of 1 second

    // Initial calculation
    const now = new Date()
    const initialTimeRemaining: Record<string, string> = {}

    todaySessions.forEach(session => {
      const scheduled = new Date(session.scheduledAt)
      const diff = scheduled.getTime() - now.getTime()

      if (diff > 0) {
        const minutes = Math.floor(diff / 60000)
        const hours = Math.floor(minutes / 60)
        const days = Math.floor(hours / 24)
        let timeStr: string
        if (days > 0) {
          timeStr = `${days}d ${hours % 24}h`
        } else if (hours > 0) {
          timeStr = `${hours}h ${minutes % 60}m`
        } else {
          timeStr = `${minutes}m`
        }
        initialTimeRemaining[session.id] = timeStr
      } else {
        initialTimeRemaining[session.id] = 'Now'
      }
    })

    setTimeRemaining(initialTimeRemaining)

    return () => clearInterval(interval)
  }, [todaySessions])

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Today's Sessions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!todaySessions || todaySessions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Today's Sessions</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-center py-8">No sessions scheduled for today</p>
        </CardContent>
      </Card>
    )
  }

  const statusColors = {
    completed: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
    needs_note: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
    'in-progress': 'bg-primary/20 text-primary',
    in_progress: 'bg-primary/20 text-primary',
    active: 'bg-primary/20 text-primary',
    upcoming: 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
    booked: 'bg-muted text-muted-foreground',
    scheduled: 'bg-muted text-muted-foreground',
    no_show: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Today's Sessions</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {todaySessions.map((session, index) => {
            const isPaid = session.paymentStatus === 'paid'
            const isUnpaid =
              session.paymentStatus === 'unpaid' || session.paymentStatus === 'pending'

            // Whether the session is within the joinable time window (ignoring payment)
            const nowCheck = new Date()
            const scheduledAtCheck =
              session.scheduledAt instanceof Date
                ? session.scheduledAt
                : new Date(session.scheduledAt)
            const expiryCheck = new Date(
              scheduledAtCheck.getTime() + (session.duration || 50) * 60 * 1000
            )
            const isWithinJoinWindow = nowCheck >= scheduledAtCheck && nowCheck <= expiryCheck

            // Determine display status
            const now = new Date()
            const scheduledAt = new Date(session.scheduledAt)
            const duration = session.duration || 50
            const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)

            let displayStatus = session.status
            // Override display status based on time for booked/active/in-progress sessions
            if (
              session.status === 'booked' ||
              session.status === 'scheduled' ||
              session.status === 'active' ||
              session.status === 'in_progress' ||
              session.status === 'in-progress'
            ) {
              if (now > sessionExpiry) {
                displayStatus = 'completed'
              } else if (now >= scheduledAt && now <= sessionExpiry) {
                displayStatus = 'in-progress'
              } else {
                displayStatus = 'upcoming'
              }
            }
            // Keep completed and needs_note status as-is
            if (session.status === 'completed' || session.status === 'needs_note') {
              displayStatus = session.status
            }

            return (
              <div key={session.id}>
                {index > 0 && <Separator className="my-4" />}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <Avatar className="h-16 w-16 shrink-0">
                    <AvatarImage
                      src={session.provider.avatarUrl}
                      alt={session.provider.displayName}
                    />
                    <AvatarFallback>{session.provider.displayName.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0 w-full">
                    <h3 className="font-semibold text-foreground">
                      {session.provider.displayName}
                    </h3>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mt-2 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        {new Date(session.scheduledAt).toLocaleDateString('en-US', {
                          month: 'numeric',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        {new Date(session.scheduledAt).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </div>
                    <div className="mt-3">
                      <Badge
                        variant="secondary"
                        className={
                          statusColors[displayStatus as keyof typeof statusColors] ||
                          'bg-muted text-muted-foreground'
                        }
                      >
                        {displayStatus === 'in-progress' || displayStatus === 'in_progress'
                          ? 'In Progress'
                          : displayStatus === 'upcoming'
                            ? 'Starting Soon'
                            : displayStatus === 'no_show'
                              ? 'No Show'
                              : displayStatus === 'needs_note'
                                ? 'Needs Note'
                                : displayStatus.charAt(0).toUpperCase() +
                                  displayStatus.slice(1).replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 w-full sm:w-auto shrink-0">
                    {displayStatus === 'completed' || displayStatus === 'needs_note' ? (
                      <Button variant="outline" asChild className="w-full sm:w-auto">
                        <Link href={`/dashboard/patient/sessions/${session.appointmentId}`}>
                          View Session
                        </Link>
                      </Button>
                    ) : displayStatus === 'no_show' ? (
                      <Button variant="outline" disabled className="w-full sm:w-auto text-red-600">
                        No Show
                      </Button>
                    ) : isUnpaid && isWithinJoinWindow ? (
                      // Session is starting soon but payment is required
                      <Button asChild className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700">
                        <Link href={`/dashboard/patient/appointments/${session.appointmentId}`}>
                          <CreditCard className="mr-2 h-4 w-4" />
                          Pay to Join
                        </Link>
                      </Button>
                    ) : isUnpaid && !isPaid ? (
                      // Session is not yet starting — show pay now prompt
                      <Button variant="outline" asChild className="w-full sm:w-auto">
                        <Link href={`/dashboard/patient/appointments/${session.appointmentId}`}>
                          <CreditCard className="mr-2 h-4 w-4" />
                          Pay Now
                        </Link>
                      </Button>
                    ) : isWithinJoinWindow ? (
                      <Button asChild className="w-full sm:w-auto">
                        <Link
                          href={`/dashboard/patient/care-room?session=${session.appointmentId}`}
                        >
                          <Video className="mr-2 h-4 w-4" />
                          Join Room
                        </Link>
                      </Button>
                    ) : (
                      <Button variant="outline" disabled className="w-full sm:w-auto">
                        <Clock className="mr-2 h-4 w-4" />
                        {timeRemaining[session.id]
                          ? `Join in ${timeRemaining[session.id]}`
                          : 'Not yet available'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

export const UpcomingSessions = memo(UpcomingSessionsComponent)
