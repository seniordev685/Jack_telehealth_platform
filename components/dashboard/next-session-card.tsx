'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Video, Clock, Calendar, Loader2, CreditCard } from 'lucide-react'
import Link from 'next/link'
import { canJoinAppointment } from '@/lib/appointments/state'
import { format } from 'date-fns'

interface NextSessionCardProps {
  session: {
    id: string
    appointmentId: string
    scheduledAt: Date
    durationMinutes: number
    status: string
    paymentStatus?: string
    endedAt?: string | null
    provider?: {
      displayName: string
      avatarUrl?: string
    }
    patient?: {
      displayName: string
      avatarUrl?: string
    }
  } | null
  loading?: boolean
  userRole: 'patient' | 'provider'
  userId?: string
}

export function NextSessionCard({
  session,
  loading = false,
  userRole,
  userId,
}: NextSessionCardProps) {
  const [countdown, setCountdown] = useState<string>('')
  const [canJoin, setCanJoin] = useState(false)

  const [isExpired, setIsExpired] = useState(false)

  // Calculate countdown and join availability
  useEffect(() => {
    if (!session) {
      setCountdown('')
      setCanJoin(false)
      setIsExpired(false)
      return
    }

    const updateCountdown = () => {
      const now = new Date()
      const scheduled = new Date(session.scheduledAt)
      const diff = scheduled.getTime() - now.getTime()

      // Check if can join
      const appointment = {
        id: session.id,
        appointmentId: session.appointmentId,
        scheduledAt: session.scheduledAt,
        duration: session.durationMinutes,
        status: session.status as 'booked' | 'active' | 'needs_note' | 'completed' | 'cancelled',
        patientId: userRole === 'patient' ? userId || '' : '',
        providerId: userRole === 'provider' ? userId || '' : '',
        paymentStatus: session.paymentStatus,
        endedAt: session.endedAt ? new Date(session.endedAt) : undefined,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      setCanJoin(canJoinAppointment(appointment))

      if (diff > 0) {
        // Session hasn't started yet
        const totalSeconds = Math.floor(diff / 1000)
        const days = Math.floor(totalSeconds / 86400)
        const hours = Math.floor((totalSeconds % 86400) / 3600)
        const minutes = Math.floor((totalSeconds % 3600) / 60)
        const seconds = totalSeconds % 60

        if (days > 0) {
          setCountdown(`${days}d ${hours}h ${minutes}m`)
        } else if (hours > 0) {
          setCountdown(`${hours}h ${minutes}m ${seconds}s`)
        } else if (minutes > 0) {
          setCountdown(`${minutes}m ${seconds}s`)
        } else {
          setCountdown(`${seconds}s`)
        }
        setIsExpired(false)
      } else {
        // Session has started or passed
        const sessionExpiry = new Date(scheduled.getTime() + session.durationMinutes * 60 * 1000)
        const timeAfterExpiry = now.getTime() - sessionExpiry.getTime()

        if (timeAfterExpiry > 0) {
          // Session has expired - hide the card
          setIsExpired(true)
          setCanJoin(false)
        } else {
          // Session is in progress - allow joining (payment is checked in render)
          setCountdown('In progress')
          setIsExpired(false)
          setCanJoin(true)
        }
      }
    }

    // Update immediately
    updateCountdown()

    // Update every second for accurate countdown
    const interval = setInterval(updateCountdown, 1000)

    return () => clearInterval(interval)
  }, [session, userRole, userId])

  if (loading) {
    return (
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-6">
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    )
  }

  // Don't show card if no session or if session has expired
  if (!session || isExpired) {
    return null
  }

  const displayName =
    userRole === 'patient'
      ? session.provider?.displayName || 'Provider'
      : session.patient?.displayName || 'Patient'

  const avatarUrl =
    userRole === 'patient' ? session.provider?.avatarUrl : session.patient?.avatarUrl

  const joinUrl =
    userRole === 'patient'
      ? `/dashboard/patient/care-room?appointmentId=${session.appointmentId}`
      : `/dashboard/provider/sessions/active?appointmentId=${session.appointmentId}`

  return (
    <Card className="border-primary/20 bg-primary/5 shadow-lg">
      <CardContent className="p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <Avatar className="h-16 w-16 shrink-0 border-2 border-primary/20">
            <AvatarImage src={avatarUrl} alt={displayName} />
            <AvatarFallback className="bg-primary/10 text-primary">
              {displayName.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-xl font-bold text-foreground">{displayName}</h3>
              {canJoin &&
                !(
                  userRole === 'patient' &&
                  session.paymentStatus &&
                  session.paymentStatus !== 'paid'
                ) && (
                  <Badge className="bg-green-600 text-white animate-pulse">
                    <Clock className="h-3 w-3 mr-1" />
                    Joinable
                  </Badge>
                )}
              {userRole === 'patient' &&
                session.paymentStatus &&
                session.paymentStatus !== 'paid' && (
                  <Badge className="bg-amber-600 text-white">
                    <CreditCard className="h-3 w-3 mr-1" />
                    Payment required
                  </Badge>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-3">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                {format(new Date(session.scheduledAt), 'EEEE, MMMM d, yyyy')}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                {format(new Date(session.scheduledAt), 'h:mm a')}
              </span>
              <span className="flex items-center gap-1.5">
                <Video className="h-4 w-4" />
                {session.durationMinutes} min
              </span>
            </div>

            {countdown && (
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="bg-accent/20 text-accent font-medium">
                  <Clock className="h-3 w-3 mr-1" />
                  {countdown}
                </Badge>
              </div>
            )}
          </div>

          <div className="w-full sm:w-auto shrink-0">
            {userRole === 'patient' && session.paymentStatus && session.paymentStatus !== 'paid' ? (
              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700"
              >
                <Link href={`/dashboard/patient/appointments/${session.appointmentId}`}>
                  <CreditCard className="mr-2 h-5 w-5" />
                  Pay to Join
                </Link>
              </Button>
            ) : canJoin ? (
              <Button asChild size="lg" className="w-full sm:w-auto bg-primary hover:bg-primary/90">
                <Link href={joinUrl}>
                  <Video className="mr-2 h-5 w-5" />
                  Join Now
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="lg" disabled className="w-full sm:w-auto">
                <Clock className="mr-2 h-5 w-5" />
                {countdown || 'Starting soon'}
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
