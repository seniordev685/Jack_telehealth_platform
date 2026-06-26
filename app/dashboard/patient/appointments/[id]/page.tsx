'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Calendar,
  Clock,
  Video,
  DollarSign,
  X,
  CalendarClock,
  Loader2,
  CreditCard,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import Link from 'next/link'
import { useDashboardData } from '@/lib/contexts/dashboard-data'
import { format, isToday, isTomorrow } from 'date-fns'
import { canJoinAppointment } from '@/lib/appointments/state'
import { useAuth } from '@/lib/auth/context'

interface AppointmentDetail {
  id: string
  appointmentId: string
  provider: {
    displayName: string
    avatarUrl?: string
    specialty?: string
    credentials?: string
    calComUsername?: string
  }
  scheduledAt: Date
  duration: number
  status: string
  copayAmount?: number
  paymentStatus?: string
  paidAt?: string
  providerStripeAccountId?: string
  roomId?: string
  notes?: string
  calComEventId?: string
  providerId?: string
}

const statusColors: Record<string, string> = {
  confirmed: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  booked: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  active: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
  completed: 'bg-muted text-muted-foreground',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
}

export default function AppointmentDetailPage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const appointmentId = params.id as string
  const { user } = useAuth()
  const { upcomingSessions } = useDashboardData()
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [showRescheduleDialog, setShowRescheduleDialog] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const processedReschedulesRef = useRef<Set<string>>(new Set())

  // ?success=true — patient returned from Stripe checkout
  const paySuccessParam = searchParams.get('success') === 'true'
  // ?pay=true — patient just booked, nudge them to pay
  const payNudge = searchParams.get('pay') === 'true'
  const [paymentConfirmed, setPaymentConfirmed] = useState(false)
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pollCountRef = useRef(0)

  useEffect(() => {
    const hideBranding = () => {
      const allLinks = document.querySelectorAll('a')
      allLinks.forEach((link: HTMLAnchorElement) => {
        const text = link.textContent?.toLowerCase() || ''
        const href = link.href?.toLowerCase() || ''

        if (
          href.includes('cal.com') &&
          (text.includes('create') ||
            text.includes('cal.com') ||
            text.includes('try it') ||
            text.includes('free') ||
            text.includes('booking link') ||
            link.target === '_blank')
        ) {
          link.style.cssText =
            'display: none !important; visibility: hidden !important; height: 0 !important;'
          if (link.parentElement) {
            link.parentElement.style.cssText =
              'display: none !important; visibility: hidden !important; height: 0 !important;'
          }
        }
      })

      const allDivs = document.querySelectorAll('div')
      allDivs.forEach((div: HTMLDivElement) => {
        const text = div.textContent?.toLowerCase() || ''
        if (
          (text.includes('create your own') && text.includes('cal.com')) ||
          (text.includes('try it for free') && text.includes('cal.com')) ||
          (text.includes('booking link') && text.includes('cal.com'))
        ) {
          div.style.cssText =
            'display: none !important; visibility: hidden !important; height: 0 !important;'
        }
      })

      const footers = document.querySelectorAll(
        'footer, [role="contentinfo"], div[class*="footer"]'
      )
      footers.forEach((footer: Element) => {
        const text = footer.textContent?.toLowerCase() || ''
        if (text.includes('cal.com')) {
          ;(footer as HTMLElement).style.cssText = 'display: none !important;'
        }
      })
    }

    hideBranding()
    const interval = setInterval(hideBranding, 500)
    const observer = new MutationObserver(hideBranding)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    })
    window.addEventListener('load', hideBranding)

    return () => {
      clearInterval(interval)
      observer.disconnect()
      window.removeEventListener('load', hideBranding)
    }
  }, [])

  const fetchAppointment = useCallback(
    async (silent = false) => {
      if (!user?.uid) {
        if (!silent) setLoading(false)
        return null
      }

      try {
        const response = await fetch(`/api/appointments/${appointmentId}?patientId=${user.uid}`)
        if (response.ok) {
          const data = await response.json()
          const appt: AppointmentDetail = {
            id: String(data.id),
            appointmentId: data.appointmentId,
            provider: data.provider,
            scheduledAt: new Date(data.scheduledAt),
            duration: data.duration,
            status: data.status,
            copayAmount: data.copayAmount,
            paymentStatus: data.paymentStatus,
            roomId: data.roomId,
            calComEventId: data.calComEventId,
            providerId: data.providerId,
          }
          setAppointment(appt)
          return appt
        } else {
          const found = upcomingSessions.find(
            session => session.appointmentId === appointmentId || session.id === appointmentId
          )
          if (found) {
            const appt: AppointmentDetail = {
              id: found.id,
              appointmentId: found.appointmentId,
              provider: found.provider,
              scheduledAt: found.scheduledAt,
              duration: found.duration,
              status: found.status || 'booked',
              copayAmount: 35.0,
              paymentStatus: 'pending',
            }
            setAppointment(appt)
            return appt
          }
        }
      } catch (error) {
        console.error('Error fetching appointment:', error)
        const found = upcomingSessions.find(
          session => session.appointmentId === appointmentId || session.id === appointmentId
        )
        if (found) {
          const appt: AppointmentDetail = {
            id: found.id,
            appointmentId: found.appointmentId,
            provider: found.provider,
            scheduledAt: found.scheduledAt,
            duration: found.duration,
            status: found.status || 'booked',
            copayAmount: 35.0,
            paymentStatus: 'pending',
          }
          setAppointment(appt)
          return appt
        }
      } finally {
        if (!silent) setLoading(false)
      }
      return null
    },
    [appointmentId, user?.uid, upcomingSessions]
  )

  // Initial load
  useEffect(() => {
    fetchAppointment()
  }, [fetchAppointment])

  // Poll for payment confirmation after returning from Stripe checkout
  useEffect(() => {
    if (!paySuccessParam || !user?.uid) return

    const sessionStorageKey = `stripe_session_${appointmentId}`

    const poll = async () => {
      pollCountRef.current += 1

      // Try direct Stripe session verification first (works even without webhooks)
      const storedSessionId = sessionStorage.getItem(sessionStorageKey)
      if (storedSessionId) {
        try {
          const verifyRes = await fetch('/api/payments/verify-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: storedSessionId,
              appointmentId,
              patientId: user.uid,
            }),
          })
          const verifyData = await verifyRes.json()
          if (verifyData.paid) {
            sessionStorage.removeItem(sessionStorageKey)
            setPaymentConfirmed(true)
            await fetchAppointment(true) // refresh local state
            router.replace(`/dashboard/patient/appointments/${appointmentId}`)
            return
          }
        } catch {
          // Fall through to DB poll
        }
      }

      // Fallback: check DB (works when webhook fires)
      const appt = await fetchAppointment(true)
      if (appt?.paymentStatus === 'paid') {
        sessionStorage.removeItem(sessionStorageKey)
        setPaymentConfirmed(true)
        router.replace(`/dashboard/patient/appointments/${appointmentId}`)
        return
      }

      // Retry up to 10 times (~20 seconds)
      if (pollCountRef.current < 10) {
        pollTimerRef.current = setTimeout(poll, 2000)
      } else {
        // Polling exhausted — remove ?success=true so the page shows current real state
        router.replace(`/dashboard/patient/appointments/${appointmentId}`)
      }
    }

    poll()

    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
    }
  }, [paySuccessParam, user?.uid, appointmentId, router, fetchAppointment])

  // Scroll to payment section when ?pay=true
  useEffect(() => {
    if (payNudge && !loading) {
      setTimeout(() => {
        document.getElementById('payment-section')?.scrollIntoView({ behavior: 'smooth' })
      }, 300)
    }
  }, [payNudge, loading])

  const canJoin = useMemo(() => {
    if (!appointment) return false
    return canJoinAppointment({
      id: appointment.id,
      patientId: '',
      providerId: '',
      scheduledAt: appointment.scheduledAt,
      duration: appointment.duration,
      status: appointment.status as 'booked' | 'active' | 'needs_note' | 'completed' | 'cancelled',
      paymentStatus: appointment.paymentStatus,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
  }, [appointment])

  // Whether session is within the joinable time window (ignoring payment)
  const isWithinJoinWindow = useMemo(() => {
    if (!appointment) return false
    const now = new Date()
    const windowStart = new Date(appointment.scheduledAt.getTime() - 15 * 60 * 1000)
    const expiry = new Date(appointment.scheduledAt.getTime() + appointment.duration * 60 * 1000)
    return now >= windowStart && now <= expiry
  }, [appointment])

  const isPaid = appointment?.paymentStatus === 'paid'
  const isUnpaid =
    appointment?.paymentStatus === 'unpaid' || appointment?.paymentStatus === 'pending'

  const handleCancel = async () => {
    if (!appointment) return

    setCancelling(true)
    try {
      const response = await fetch('/api/appointments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appointmentId: appointment.appointmentId,
          reason: cancelReason || 'No reason provided',
          calComEventId: appointment.calComEventId,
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
      router.push('/dashboard/patient/appointments')
      router.refresh()
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error canceling appointment:', err)
      toast.error(err.message || 'Failed to cancel appointment. Please try again.')
    } finally {
      setCancelling(false)
    }
  }

  useEffect(() => {
    if (!showRescheduleDialog || !appointment?.calComEventId) {
      return
    }

    const handleMessage = async (event: MessageEvent) => {
      if (!event.origin.includes('cal.com') && !event.origin.includes('app.cal.com')) {
        return
      }

      const data = event.data

      const isRescheduleComplete =
        data?.type === 'rescheduleBookingSuccessful' ||
        data?.type === 'rescheduleBookingSuccessfulV2' ||
        data?.type === 'BOOKING_RESCHEDULED' ||
        (data?.event && typeof data.event === 'string' && data.event.includes('reschedule'))

      if (isRescheduleComplete) {
        const bookingId =
          data?.bookingId || data?.id || data?.bookingUid || appointment.calComEventId
        const startTime = data?.startTime || data?.start || data?.startTimeUTC
        const endTime = data?.endTime || data?.end || data?.endTimeUTC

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
                appointmentId: appointment.appointmentId,
                startTime: startTime,
                endTime: endTime,
                calComEventId: bookingId,
              }),
            })

            const result = await response.json()

            if (response.ok && result.success) {
              toast.success('Appointment rescheduled successfully!')
              setShowRescheduleDialog(false)
              router.push('/dashboard/patient/appointments')
              router.refresh()
            } else {
              processedReschedulesRef.current.delete(rescheduleKey)
              toast.error(result.error || 'Failed to update appointment')
            }
          } catch (error: unknown) {
            processedReschedulesRef.current.delete(rescheduleKey)
            const err = error instanceof Error ? error : { message: 'Unknown error' }
            console.error('Error updating rescheduled appointment:', err)
          }
        } else {
          toast.success('Rescheduling in progress...')
          setTimeout(() => {
            setShowRescheduleDialog(false)
            router.push('/dashboard/patient/appointments')
            router.refresh()
          }, 2000)
        }
      }
    }

    window.addEventListener('message', handleMessage)

    return () => {
      window.removeEventListener('message', handleMessage)
    }
  }, [showRescheduleDialog, appointment?.calComEventId, appointment?.appointmentId, router])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!appointment) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild>
          <Link href="/dashboard/patient/appointments">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Appointments
          </Link>
        </Button>
        <Card>
          <CardContent className="p-12 text-center">
            <p className="text-lg font-medium text-foreground mb-2">Appointment not found</p>
            <p className="text-muted-foreground mb-4">
              The appointment you're looking for doesn't exist.
            </p>
            <Button asChild>
              <Link href="/dashboard/patient/appointments">View All Appointments</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const dateStr = isToday(appointment.scheduledAt)
    ? 'Today'
    : isTomorrow(appointment.scheduledAt)
      ? 'Tomorrow'
      : format(appointment.scheduledAt, 'EEEE, MMMM d, yyyy')
  const timeStr = format(appointment.scheduledAt, 'h:mm a')

  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild>
        <Link href="/dashboard/patient/appointments">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Appointments
        </Link>
      </Button>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Appointment Header */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16">
                    <AvatarImage
                      src={appointment?.provider?.avatarUrl || '/placeholder.svg'}
                      alt={appointment?.provider?.displayName || 'Provider'}
                    />
                    <AvatarFallback>
                      {appointment?.provider?.displayName?.charAt(0) || 'P'}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="text-2xl">
                      {appointment?.provider?.displayName || 'Provider'}
                    </CardTitle>
                    <CardDescription>
                      {appointment?.provider?.credentials || ''}{' '}
                      {appointment?.provider?.specialty || ''}
                    </CardDescription>
                  </div>
                </div>
                <Badge
                  className={
                    statusColors[appointment.status as keyof typeof statusColors] ||
                    statusColors.pending
                  }
                >
                  {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Appointment Details */}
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
                    <p className="font-medium">{appointment.duration} minutes</p>
                  </div>
                </div>
              </div>

              {/* Payment confirmed banner — shown after returning from Stripe or payment is already paid */}
              {(paymentConfirmed || (paySuccessParam && isPaid)) && (
                <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4 dark:border-green-900/50 dark:bg-green-900/10">
                  <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-green-800 dark:text-green-400">
                      Payment confirmed!
                    </p>
                    <p className="text-sm text-green-700 dark:text-green-500 mt-0.5">
                      Your session is paid and confirmed. You can join the room when the time
                      arrives.
                    </p>
                  </div>
                </div>
              )}

              {/* Polling spinner — waiting for Stripe webhook to update payment status */}
              {paySuccessParam && !isPaid && !paymentConfirmed && (
                <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-900/50 dark:bg-blue-900/10">
                  <Loader2 className="h-5 w-5 text-blue-600 shrink-0 animate-spin" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-blue-800 dark:text-blue-400">
                      Confirming your payment…
                    </p>
                    <p className="text-sm text-blue-700 dark:text-blue-500 mt-0.5">
                      Please wait while we confirm your payment with Stripe.
                    </p>
                  </div>
                </div>
              )}

              {/* Pay nudge banner — shown after booking when ?pay=true */}
              {payNudge && isUnpaid && !paySuccessParam && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-900/10">
                  <CreditCard className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-400">
                      Complete your payment
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-500 mt-0.5">
                      Your appointment is booked. Pay now to secure your session, or pay later
                      before joining.
                    </p>
                  </div>
                </div>
              )}

              {/* Payment required alert — shown when session is approaching and unpaid */}
              {isUnpaid && isWithinJoinWindow && (
                <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-900/10">
                  <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-400">
                      Payment required to join
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-500 mt-0.5">
                      Your session is starting soon. Please complete payment to join the room.
                    </p>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-3 pt-4 border-t">
                {isUnpaid && isWithinJoinWindow ? (
                  // Session starting soon but payment not done — show Pay to Join
                  <Button asChild className="bg-amber-600 hover:bg-amber-700">
                    <a href="#payment-section">
                      <CreditCard className="mr-2 h-4 w-4" />
                      Pay to Join
                    </a>
                  </Button>
                ) : canJoin ? (
                  <Button asChild className="bg-green-600 hover:bg-green-700">
                    <Link
                      href={`/dashboard/patient/care-room?session=${appointment.appointmentId}`}
                    >
                      <Video className="mr-2 h-4 w-4" />
                      Join Session
                    </Link>
                  </Button>
                ) : null}
                {appointment.status !== 'completed' &&
                  appointment.status !== 'cancelled' &&
                  appointment.status !== 'no_show' &&
                  new Date() <
                    new Date(
                      new Date(appointment.scheduledAt).getTime() +
                        (appointment.duration || 50) * 60 * 1000
                    ) && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => {
                          if (!appointment?.provider?.calComUsername) {
                            toast.error(
                              'Rescheduling is not available. Please contact the provider directly.'
                            )
                            return
                          }
                          if (!appointment?.calComEventId) {
                            toast.error(
                              'Rescheduling link is not available for this appointment. Please contact the provider directly.'
                            )
                            return
                          }
                          setShowRescheduleDialog(true)
                        }}
                      >
                        <CalendarClock className="mr-2 h-4 w-4" />
                        Reschedule
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setShowCancelDialog(true)}
                        className="text-destructive"
                      >
                        <X className="mr-2 h-4 w-4" />
                        Cancel Appointment
                      </Button>
                    </>
                  )}
              </div>
            </CardContent>
          </Card>

          {(appointment.copayAmount || isUnpaid) && (
            <Card id="payment-section">
              <CardHeader>
                <CardTitle>Payment Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                      <DollarSign className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Co-pay Amount</p>
                      <p className="text-2xl font-bold">
                        ${(appointment.copayAmount ?? 0).toFixed(2)}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={appointment.paymentStatus === 'paid' ? 'default' : 'outline'}
                    className={
                      appointment.paymentStatus === 'paid'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-amber-100 text-amber-700'
                    }
                  >
                    {appointment.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                  </Badge>
                </div>
                {appointment.paymentStatus !== 'paid' && !paySuccessParam && (
                  <Button
                    className="w-full"
                    size="lg"
                    onClick={async () => {
                      try {
                        if (!user) {
                          toast.error('Please sign in to make a payment')
                          return
                        }

                        // Re-check payment status from server before going to Stripe
                        const latest = await fetchAppointment(true)
                        if (latest?.paymentStatus === 'paid') {
                          setAppointment(latest)
                          toast.success('Your session is already paid!')
                          return
                        }

                        toast.info('Redirecting to secure checkout...')

                        const response = await fetch('/api/stripe/checkout', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                          },
                          body: JSON.stringify({
                            appointmentId: appointment.appointmentId,
                            amount: appointment.copayAmount,
                            providerStripeAccountId: appointment.providerStripeAccountId,
                            patientEmail: user.email,
                            patientId: user.uid,
                          }),
                        })

                        const data = await response.json()

                        if (!response.ok || !data.url) {
                          throw new Error(data.error || 'Failed to create checkout session')
                        }

                        // Store session ID so we can verify directly with Stripe on return
                        // (in case the webhook is delayed or not configured)
                        if (data.sessionId) {
                          sessionStorage.setItem(
                            `stripe_session_${appointment.appointmentId}`,
                            data.sessionId
                          )
                        }

                        window.location.href = data.url
                      } catch (error: unknown) {
                        const err = error instanceof Error ? error : { message: 'Unknown error' }
                        console.error('Payment error:', err)
                        toast.error(err.message || 'Failed to process payment. Please try again.')
                      }
                    }}
                  >
                    <DollarSign className="mr-2 h-5 w-5" />
                    Pay Now - ${(appointment.copayAmount ?? 0).toFixed(2)}
                  </Button>
                )}
                {appointment.paymentStatus === 'paid' && appointment.paidAt && (
                  <div className="text-sm text-muted-foreground">
                    Paid on {format(new Date(appointment.paidAt), "MMM d, yyyy 'at' h:mm a")}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Quick Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Appointment ID</p>
                <p className="font-mono text-sm">{appointment.appointmentId}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <Badge
                  className={
                    statusColors[appointment.status as keyof typeof statusColors] ||
                    statusColors.pending
                  }
                >
                  {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                </Badge>
              </div>
              {appointment.roomId && (
                <div>
                  <p className="text-sm text-muted-foreground">Room ID</p>
                  <p className="font-mono text-sm">{appointment.roomId}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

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
              disabled={cancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelling ? (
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
        <DialogContent
          className="max-w-[90vw] w-[90vw] max-h-[90vh] overflow-y-auto"
          style={{ maxWidth: '90vw', width: '90vw' }}
        >
          <DialogHeader>
            <DialogTitle>Reschedule Appointment</DialogTitle>
            <DialogDescription>
              Choose a new date and time for your appointment with{' '}
              {appointment?.provider?.displayName || 'your provider'}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {appointment?.provider?.calComUsername && appointment?.calComEventId && user?.email ? (
              <>
                <style jsx global>{`
                  .cal-com-branding,
                  [class*='cal-branding'],
                  div:has(> a[href*='cal.com/signup']) {
                    display: none !important;
                  }
                `}</style>
                <div className="min-h-[600px] w-full">
                  {(() => {
                    const duration = appointment?.duration || 50
                    let eventType = `${duration}min`

                    if (duration <= 15) eventType = '15min'
                    else if (duration <= 30) eventType = '30min'
                    else if (duration <= 45) eventType = '45min'
                    else if (duration <= 50) eventType = '50min'
                    else if (duration <= 60) eventType = '60min'
                    else eventType = `${duration}min`

                    const rescheduleUrl = `https://cal.com/${appointment?.provider?.calComUsername}/${eventType}?rescheduleUid=${appointment?.calComEventId}&rescheduledBy=${encodeURIComponent(user.email)}&theme=light&hideBranding=true&embed=true`

                    return (
                      <iframe
                        src={rescheduleUrl}
                        style={{
                          width: '100%',
                          height: '100%',
                          minHeight: '600px',
                          border: 'none',
                          borderRadius: '8px',
                        }}
                        title="Reschedule Appointment"
                        allow="camera; microphone; geolocation"
                        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                        onError={e => {
                          console.error('Iframe load error:', e)
                          toast.error(
                            'Failed to load reschedule page. Please try again or contact support.'
                          )
                        }}
                      />
                    )
                  })()}
                </div>
              </>
            ) : appointment?.provider?.calComUsername ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground mb-4">
                  Rescheduling link is not available for this appointment.
                </p>
                <p className="text-sm text-muted-foreground">
                  Please contact {appointment?.provider?.displayName || 'your provider'} directly to
                  reschedule.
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
