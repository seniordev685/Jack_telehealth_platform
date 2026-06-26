'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Video,
  Calendar,
  Clock,
  MoreVertical,
  X,
  CalendarClock,
  FileText,
  Loader2,
  CreditCard,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { format, isToday, isTomorrow } from 'date-fns'
import { toast } from 'sonner'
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

interface Appointment {
  id: string
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
    calComUsername?: string
  }
  scheduledAt: Date
  paymentStatus?: string
  copayAmount?: number
  duration: number
  status: string
  specialty?: string
  calComEventId?: string
}

function formatAppointmentDate(date: Date): string {
  if (isToday(date)) {
    return 'Today'
  } else if (isTomorrow(date)) {
    return 'Tomorrow'
  } else {
    return format(date, 'MMM d, yyyy')
  }
}

function formatAppointmentTime(date: Date): string {
  return format(date, 'h:mm a')
}

function canJoinAppointment(appointment: Appointment): boolean {
  // Payment must be completed before joining
  if (appointment.paymentStatus && appointment.paymentStatus !== 'paid') {
    return false
  }

  const now = new Date()
  const scheduledTime =
    appointment.scheduledAt instanceof Date
      ? appointment.scheduledAt
      : new Date(appointment.scheduledAt)

  const fiveMinutesBefore = new Date(scheduledTime.getTime() - 5 * 60 * 1000)
  const oneHourAfter = new Date(scheduledTime.getTime() + 60 * 60 * 1000)

  const validStatus =
    appointment.status === 'confirmed' ||
    appointment.status === 'booked' ||
    appointment.status === 'active'

  const withinTimeWindow =
    now.getTime() >= fiveMinutesBefore.getTime() && now.getTime() <= oneHourAfter.getTime()

  return validStatus && withinTimeWindow
}

const statusColors: Record<string, string> = {
  confirmed: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  booked: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  active: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
  completed: 'bg-muted text-muted-foreground',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
}

export default function AppointmentsPage() {
  const { user } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [allAppointments, setAllAppointments] = useState<Appointment[]>([])
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [showRescheduleDialog, setShowRescheduleDialog] = useState(false)
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const processedReschedulesRef = useRef<Set<string>>(new Set())

  // Handle payment success redirect from Stripe
  useEffect(() => {
    const handlePaymentSuccess = async () => {
      const success = searchParams?.get('success')
      const _sessionId = searchParams?.get('session_id')

      // Check if we've already processed this payment success
      const hasProcessed = sessionStorage.getItem('payment-processed')

      if (success === 'true' && !hasProcessed && user) {
        // Mark as processed in sessionStorage to prevent re-processing
        sessionStorage.setItem('payment-processed', 'true')

        console.log('[Payment Success] Stripe payment completed, syncing with database...')
        toast.success('Payment successful! Updating status...')

        try {
          // In local development, webhooks don't work, so we manually sync
          // Find the most recent pending appointment and mark it as paid
          const token = await user.getIdToken()

          // Get all appointments
          const appointmentsResponse = await fetch(
            `/api/appointments?uid=${encodeURIComponent(user.uid)}`
          )
          const appointmentsData = await appointmentsResponse.json()

          // Find the most recent unpaid appointment
          const unpaidAppointment = appointmentsData.appointments?.find(
            (apt: Appointment) => apt.paymentStatus === 'pending'
          )

          if (unpaidAppointment) {
            console.log(
              `[Payment Success] Syncing payment for appointment: ${unpaidAppointment.appointmentId}`
            )

            // Mark the appointment as paid
            const syncResponse = await fetch(
              `/api/appointments/${unpaidAppointment.appointmentId}/mark-paid`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              }
            )

            if (syncResponse.ok) {
              console.log('[Payment Success] Database updated successfully')
              toast.success('Payment confirmed!')
            } else {
              console.error('[Payment Success] Failed to sync payment')
              toast.warning('Payment received but status update pending. Please refresh.')
            }
          } else {
            console.log(
              '[Payment Success] No pending appointment found, webhook may have already processed it'
            )
          }
        } catch (error) {
          console.error('[Payment Success] Error syncing payment:', error)
          toast.warning('Payment received but status update pending. Please refresh.')
        }

        // Wait a moment before redirecting
        await new Promise(resolve => setTimeout(resolve, 1500))

        // Clear the flag after processing
        sessionStorage.removeItem('payment-processed')

        // Remove query params and reload page to show updated status
        const url = new URL(window.location.href)
        url.searchParams.delete('success')
        url.searchParams.delete('session_id')

        // Use window.location.href to do a full page reload with clean URL
        window.location.href = url.pathname
      }
    }

    handlePaymentSuccess()
  }, [searchParams, router, user])

  useEffect(() => {
    const fetchAppointments = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(`/api/appointments?uid=${encodeURIComponent(user.uid)}`, {
          credentials: 'include',
        })

        if (!response.ok) {
          throw new Error('Failed to fetch appointments')
        }

        const data = await response.json()

        if (data._error) {
          console.warn('API returned error:', data._error)
          setAllAppointments(prev => {
            if (prev.length === 0) {
              console.warn('Unable to load appointments:', data._error)
            } else {
              toast.warning('Unable to refresh appointments. Showing cached data.')
            }
            return prev
          })
        } else {
          interface AppointmentData {
            id: string
            appointmentId: string
            providerId: string
            providerName: string
            providerAvatar?: string
            provider: { displayName: string; avatarUrl?: string }
            scheduledAt: string | Date
            duration: number
            status: string
            paymentStatus?: string
            copayAmount?: number
            roomId?: string
          }
          const appointments = (data.appointments || []).map((apt: AppointmentData) => ({
            ...apt,
            scheduledAt: new Date(apt.scheduledAt),
          }))
          setAllAppointments(appointments)
        }
      } catch (error) {
        console.error('Error fetching appointments:', error)
        setAllAppointments(prev => {
          if (prev.length === 0) {
            toast.error('Failed to load appointments. Please try again.')
            return []
          } else {
            toast.warning('Unable to refresh appointments. Showing cached data.')
            return prev
          }
        })
      } finally {
        setLoading(false)
      }
    }

    fetchAppointments()
  }, [user?.uid])

  useEffect(() => {
    if (!showRescheduleDialog || !selectedAppointment?.calComEventId) {
      return
    }

    const debugAllMessages = (event: MessageEvent) => {
      console.log('🔍 ALL messages:', {
        origin: event.origin,
        type: event.data?.type,
        event: event.data?.event,
        keys: event.data ? Object.keys(event.data) : [],
        data: event.data,
      })
    }
    window.addEventListener('message', debugAllMessages)

    const handleMessage = async (event: MessageEvent) => {
      if (!event.origin.includes('cal.com') && !event.origin.includes('app.cal.com')) {
        return
      }

      const data = event.data

      const isRescheduleEvent =
        data?.type === 'rescheduleBookingSuccessful' ||
        data?.type === 'rescheduleBookingSuccessfulV2' ||
        data?.type === 'BOOKING_RESCHEDULED' ||
        data?.type === 'bookingRescheduled' ||
        data?.type === 'bookingSuccessful' ||
        data?.type === 'bookingSuccessfulV2' ||
        (data?.event &&
          typeof data.event === 'string' &&
          (data.event.includes('reschedule') || data.event.includes('booking'))) ||
        (typeof data === 'string' && data.includes('reschedule')) ||
        data?.payload?.triggerEvent === 'BOOKING_RESCHEDULED' ||
        data?.rescheduleUid ||
        data?.data?.rescheduleUid ||
        data?.detail?.rescheduleUid

      if (isRescheduleEvent) {
        const eventData = data?.data || data?.detail?.data || data?.detail || data
        const payload = data?.payload || eventData

        const bookingId =
          payload?.bookingId ||
          payload?.id ||
          payload?.uid ||
          payload?.bookingUid ||
          eventData?.bookingId ||
          eventData?.id ||
          eventData?.bookingUid ||
          eventData?.uid ||
          selectedAppointment.calComEventId

        const startTime =
          payload?.startTime ||
          payload?.start ||
          payload?.startTimeUTC ||
          eventData?.startTime ||
          eventData?.start ||
          eventData?.startTimeUTC

        const endTime =
          payload?.endTime ||
          payload?.end ||
          payload?.endTimeUTC ||
          eventData?.endTime ||
          eventData?.end ||
          eventData?.endTimeUTC

        const rescheduleUid =
          payload?.rescheduleUid ||
          eventData?.rescheduleUid ||
          (bookingId !== selectedAppointment.calComEventId
            ? selectedAppointment.calComEventId
            : null)

        if (startTime) {
          const rescheduleKey = `${bookingId}-${startTime}`
          if (processedReschedulesRef.current.has(rescheduleKey)) {
            return
          }
          processedReschedulesRef.current.add(rescheduleKey)

          try {
            const response = await fetch('/api/appointments/reschedule', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                appointmentId: selectedAppointment.appointmentId,
                startTime: startTime,
                endTime: endTime,
                calComEventId: bookingId,
                rescheduleUid: rescheduleUid,
                oldCalComEventId: selectedAppointment.calComEventId,
              }),
            })

            const result = await response.json()

            if (response.ok && result.success) {
              toast.success('Appointment rescheduled successfully!')
              setShowRescheduleDialog(false)
              setSelectedAppointment(null)

              setAllAppointments(prev =>
                prev.map(apt =>
                  apt.appointmentId === selectedAppointment.appointmentId
                    ? { ...apt, scheduledAt: new Date(startTime) }
                    : apt
                )
              )
            } else {
              processedReschedulesRef.current.delete(rescheduleKey)
              toast.error(result.error || 'Failed to update appointment')
            }
          } catch (error: unknown) {
            processedReschedulesRef.current.delete(rescheduleKey)
            const err = error instanceof Error ? error : { message: 'Unknown error' }
            console.error('Error updating rescheduled appointment:', err)
            toast.error('Failed to update appointment. Please refresh the page.')
          }
        } else {
          toast.info('Rescheduling completed. Please refresh to see changes.')
          setTimeout(() => {
            setShowRescheduleDialog(false)
            setSelectedAppointment(null)
            window.location.reload()
          }, 1500)
        }
      }
    }

    window.addEventListener('message', handleMessage)

    let pollCount = 0
    const maxPolls = 60

    const pollForReschedule = setInterval(async () => {
      pollCount++

      if (pollCount > maxPolls) {
        clearInterval(pollForReschedule)
        return
      }

      try {
        const response = await fetch(`/api/appointments/${selectedAppointment.appointmentId}`)
        if (response.ok) {
          const data = await response.json()
          const newScheduledAt = new Date(data.scheduledAt)
          const oldScheduledAt = selectedAppointment.scheduledAt

          if (newScheduledAt.getTime() !== oldScheduledAt.getTime()) {
            clearInterval(pollForReschedule)
            toast.success('Appointment rescheduled successfully!')
            setShowRescheduleDialog(false)
            setSelectedAppointment(null)

            setAllAppointments(prev =>
              prev.map(apt =>
                apt.appointmentId === selectedAppointment.appointmentId
                  ? { ...apt, scheduledAt: newScheduledAt }
                  : apt
              )
            )
          }
        }
      } catch (error) {
        console.error('Error polling for reschedule:', error)
      }
    }, 2000)

    return () => {
      window.removeEventListener('message', handleMessage)
      window.removeEventListener('message', debugAllMessages)
      clearInterval(pollForReschedule)
    }
  }, [
    showRescheduleDialog,
    selectedAppointment?.calComEventId,
    selectedAppointment?.appointmentId,
    selectedAppointment?.scheduledAt,
  ])

  const { upcoming, past } = useMemo(() => {
    const now = new Date()
    const upcomingList: Appointment[] = []
    const pastList: Appointment[] = []

    allAppointments.forEach(apt => {
      const scheduledTime = apt.scheduledAt
      const appointmentEndTime = new Date(scheduledTime.getTime() + apt.duration * 60 * 1000)

      const isInFuture = scheduledTime > now
      const hasNotEnded = appointmentEndTime > now
      const isActive = apt.status !== 'completed' && apt.status !== 'cancelled'

      if (isActive && (isInFuture || hasNotEnded)) {
        upcomingList.push(apt)
      } else {
        pastList.push(apt)
      }
    })

    upcomingList.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())

    pastList.sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime())

    return { upcoming: upcomingList, past: pastList }
  }, [allAppointments])

  const handleCancel = async () => {
    if (!selectedAppointment) return

    setCancellingId(selectedAppointment.appointmentId)
    try {
      const response = await fetch('/api/appointments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appointmentId: selectedAppointment.appointmentId,
          reason: cancelReason || 'Cancelled by patient',
          calComEventId: selectedAppointment.calComEventId,
        }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Failed to cancel appointment')
      }

      if (result.refund?.processed) {
        toast.success('Appointment cancelled and your payment has been refunded.')
      } else {
        toast.success('Appointment cancelled successfully.')
      }
      setShowCancelDialog(false)
      setCancelReason('')
      setSelectedAppointment(null)

      setAllAppointments(prev =>
        prev.map(apt =>
          apt.appointmentId === selectedAppointment.appointmentId
            ? {
                ...apt,
                status: 'cancelled',
                paymentStatus: result.refund?.processed ? 'refunded' : apt.paymentStatus,
              }
            : apt
        )
      )
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error canceling appointment:', err)
      toast.error(err.message || 'Failed to cancel appointment. Please try again.')
    } finally {
      setCancellingId(null)
    }
  }

  const handleReschedule = (appointment: Appointment) => {
    setSelectedAppointment(appointment)
    setShowRescheduleDialog(true)
  }

  const handleCancelClick = (appointment: Appointment) => {
    setSelectedAppointment(appointment)
    setCancelReason('')
    setShowCancelDialog(true)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Appointments</h1>
          <p className="text-muted-foreground">Manage your upcoming and past sessions.</p>
        </div>
        <Button asChild className="bg-green-600 hover:bg-green-700">
          <Link href="/dashboard/patient/providers">
            <Calendar className="mr-2 h-4 w-4" />
            Book New Session
          </Link>
        </Button>
      </div>

      <Tabs defaultValue="upcoming" className="w-full">
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="past">Past</TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming" className="mt-6">
          {upcoming.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">No upcoming appointments</p>
                <p className="text-muted-foreground mb-4">
                  Book your first session to get started.
                </p>
                <Button asChild>
                  <Link href="/dashboard/patient/providers">
                    <Calendar className="mr-2 h-4 w-4" />
                    Book New Session
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {upcoming.map(appointment => {
                const canJoin = canJoinAppointment(appointment)
                const dateStr = formatAppointmentDate(appointment.scheduledAt)
                const timeStr = formatAppointmentTime(appointment.scheduledAt)

                return (
                  <Card key={appointment.id} className="hover:shadow-md transition-shadow">
                    <CardContent className="p-4 sm:p-6">
                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                          <Link
                            href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                            className="cursor-pointer hover:opacity-80 transition-opacity shrink-0"
                          >
                            <Avatar className="h-12 w-12 sm:h-14 sm:w-14">
                              <AvatarImage
                                src={appointment.provider.avatarUrl || '/placeholder.svg'}
                                alt={appointment.provider.displayName}
                              />
                              <AvatarFallback>
                                {appointment.provider.displayName.charAt(0)}
                              </AvatarFallback>
                            </Avatar>
                          </Link>
                          <div className="flex-1">
                            <Link
                              href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                              className="font-semibold text-foreground hover:text-primary transition-colors cursor-pointer block"
                            >
                              {appointment.provider.displayName}
                            </Link>
                            <p className="text-sm text-muted-foreground">{appointment.specialty}</p>
                            <div className="flex items-center gap-4 mt-2">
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
                                Video
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
                          <div className="flex items-center gap-2">
                            <Badge
                              className={
                                statusColors[appointment.status as keyof typeof statusColors] ||
                                statusColors.pending
                              }
                            >
                              {appointment.status.charAt(0).toUpperCase() +
                                appointment.status.slice(1)}
                            </Badge>
                            {appointment.paymentStatus && appointment.paymentStatus !== 'paid' && (
                              <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                                Payment Due
                              </Badge>
                            )}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="shrink-0">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link
                                    href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                                    className="cursor-pointer"
                                  >
                                    <FileText className="mr-2 h-4 w-4" />
                                    View Details
                                  </Link>
                                </DropdownMenuItem>
                                {appointment.status !== 'completed' &&
                                  appointment.status !== 'cancelled' && (
                                    <>
                                      <DropdownMenuItem
                                        onClick={() => handleReschedule(appointment)}
                                        className="cursor-pointer"
                                      >
                                        <CalendarClock className="mr-2 h-4 w-4" />
                                        Reschedule
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => handleCancelClick(appointment)}
                                        disabled={cancellingId === appointment.appointmentId}
                                        className="cursor-pointer text-destructive focus:text-destructive"
                                      >
                                        <X className="mr-2 h-4 w-4" />
                                        {cancellingId === appointment.appointmentId
                                          ? 'Cancelling...'
                                          : 'Cancel'}
                                      </DropdownMenuItem>
                                    </>
                                  )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                          {appointment.paymentStatus && appointment.paymentStatus !== 'paid' ? (
                            <Button
                              asChild
                              className="bg-amber-600 hover:bg-amber-700 w-full sm:w-auto shrink-0"
                            >
                              <Link
                                href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                              >
                                <CreditCard className="mr-2 h-4 w-4" />
                                Pay Now
                              </Link>
                            </Button>
                          ) : canJoin ? (
                            <Button
                              asChild
                              className="bg-green-600 hover:bg-green-700 w-full sm:w-auto shrink-0"
                            >
                              <Link
                                href={`/dashboard/patient/care-room?session=${appointment.appointmentId}`}
                              >
                                <Video className="mr-2 h-4 w-4" />
                                Join Session
                              </Link>
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="past" className="mt-6">
          {past.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-foreground mb-2">No past appointments</p>
                <p className="text-muted-foreground">Your completed sessions will appear here.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {past.map(appointment => {
                const dateStr = formatAppointmentDate(appointment.scheduledAt)
                const timeStr = formatAppointmentTime(appointment.scheduledAt)

                return (
                  <Card key={appointment.id} className="hover:shadow-md transition-shadow">
                    <CardContent className="p-4 sm:p-6">
                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                          <Link
                            href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                            className="cursor-pointer hover:opacity-80 transition-opacity shrink-0"
                          >
                            <Avatar className="h-12 w-12 sm:h-14 sm:w-14">
                              <AvatarImage
                                src={appointment.provider.avatarUrl || '/placeholder.svg'}
                                alt={appointment.provider.displayName}
                              />
                              <AvatarFallback>
                                {appointment.provider.displayName.charAt(0)}
                              </AvatarFallback>
                            </Avatar>
                          </Link>
                          <div className="flex-1 min-w-0">
                            <Link
                              href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                              className="font-semibold text-foreground hover:text-primary transition-colors cursor-pointer block"
                            >
                              {appointment.provider.displayName}
                            </Link>
                            <p className="text-sm text-muted-foreground truncate">
                              {appointment.specialty}
                            </p>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mt-2">
                              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Calendar className="h-4 w-4 shrink-0" />
                                <span className="truncate">{dateStr}</span>
                              </span>
                              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Clock className="h-4 w-4 shrink-0" />
                                <span className="truncate">{timeStr}</span>
                              </span>
                              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Video className="h-4 w-4 shrink-0" />
                                Video
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
                          <div className="flex items-center gap-2">
                            <Badge
                              className={
                                statusColors[appointment.status as keyof typeof statusColors] ||
                                statusColors.completed
                              }
                            >
                              {appointment.status.charAt(0).toUpperCase() +
                                appointment.status.slice(1)}
                            </Badge>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="shrink-0">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link
                                    href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                                    className="cursor-pointer"
                                  >
                                    <FileText className="mr-2 h-4 w-4" />
                                    View Details
                                  </Link>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            asChild
                            className="w-full sm:w-auto shrink-0"
                          >
                            <Link
                              href={`/dashboard/patient/appointments/${appointment.appointmentId}`}
                            >
                              <FileText className="mr-2 h-4 w-4" />
                              View Summary
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Appointment</DialogTitle>
            <DialogDescription>
              Are you sure you want to cancel this appointment? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="cancel-reason">Reason for cancellation (optional)</Label>
              <Textarea
                id="cancel-reason"
                placeholder="Please let us know why you're canceling..."
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                className="mt-2"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancelDialog(false)}>
              Keep Appointment
            </Button>
            <Button
              onClick={handleCancel}
              disabled={cancellingId !== null}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancellingId ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Cancelling...
                </>
              ) : (
                'Cancel Appointment'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRescheduleDialog} onOpenChange={setShowRescheduleDialog}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto w-[95vw]">
          <DialogHeader>
            <DialogTitle>Reschedule Appointment</DialogTitle>
            <DialogDescription>
              Choose a new date and time for your appointment with{' '}
              {selectedAppointment?.provider.displayName}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {selectedAppointment?.provider.calComUsername &&
            selectedAppointment?.calComEventId &&
            user?.email ? (
              <>
                <style jsx global>{`
                  iframe[title='Reschedule Appointment'] {
                    color-scheme: light !important;
                    background-color: white !important;
                  }
                `}</style>
                <div className="min-h-[600px] w-full" data-theme="light">
                  {(() => {
                    const duration = selectedAppointment.duration || 50
                    let eventType = `${duration}min`

                    if (duration <= 15) eventType = '15min'
                    else if (duration <= 30) eventType = '30min'
                    else if (duration <= 45) eventType = '45min'
                    else if (duration <= 50) eventType = '50min'
                    else if (duration <= 60) eventType = '60min'
                    else eventType = `${duration}min`

                    const rescheduleUrl = `https://cal.com/${selectedAppointment.provider.calComUsername}/${eventType}?theme=light&rescheduleUid=${selectedAppointment.calComEventId}&rescheduledBy=${encodeURIComponent(user.email)}`

                    return (
                      <iframe
                        src={rescheduleUrl}
                        style={{
                          width: '100%',
                          height: '100%',
                          minHeight: '600px',
                          border: 'none',
                          borderRadius: '8px',
                          colorScheme: 'light',
                          backgroundColor: 'white',
                        }}
                        title="Reschedule Appointment"
                        allow="camera; microphone; geolocation"
                        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                      />
                    )
                  })()}
                </div>
              </>
            ) : selectedAppointment?.provider.calComUsername ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground mb-4">
                  Rescheduling link is not available for this appointment.
                </p>
                <p className="text-sm text-muted-foreground">
                  Please contact {selectedAppointment.provider.displayName} directly to reschedule.
                </p>
              </div>
            ) : (
              <div className="text-center py-12">
                <p className="text-muted-foreground">
                  Rescheduling is not available. Please contact the provider directly.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRescheduleDialog(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
