'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Star,
  Video,
  Calendar,
  DollarSign,
  CheckCircle,
  ArrowLeft,
  Loader2,
  Phone,
  MessageSquare,
} from 'lucide-react'
import { calculateShadowClaim, formatCopay } from '@/lib/insurance/shadow-claim'
import Link from 'next/link'
import { getProviderById, mockProviders as allProviders } from '@/lib/providers/data'
import Cal from '@calcom/embed-react'
import { useAuth } from '@/lib/auth/context'
import { toast } from 'sonner'

interface ProviderData {
  id: string | number
  name?: string
  credentials?: string
  specialty?: string
  specialties?: string[]
  avatar?: string
  rating?: number
  reviews?: number
  nextAvailable?: string
  baseRate?: number
  identities?: string[]
  identityBadges?: string[]
  insurances?: string[]
  bio?: string
  calComUsername?: string
  introductionVideoUrl?: string
  sessionPreferences?: {
    videoSessions?: boolean
    voiceSessions?: boolean
    textSessions?: boolean
    sessionRecording?: boolean
  }
  [key: string]: unknown
}
const mockProviders: Record<string, ProviderData> = {}
allProviders.forEach(provider => {
  mockProviders[provider.id.toString()] = provider as ProviderData
})

function getInitials(name: string): string {
  if (!name || name.trim().length === 0) return '?'

  const parts = name.trim().split(/\s+/)

  if (parts.length === 1) {
    return parts[0].substring(0, 2).toUpperCase()
  } else {
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
  }
}

// Helper functions for video URL handling
function getYouTubeEmbedUrl(url: string): string | null {
  const patterns = [
    /(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]+)/,
    /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]+)/,
    /(?:https?:\/\/)?(?:www\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]+)/,
  ]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) {
      return `https://www.youtube.com/embed/${match[1]}`
    }
  }

  return null
}

function getVimeoEmbedUrl(url: string): string | null {
  const patterns = [
    /(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d+)/,
    /(?:https?:\/\/)?player\.vimeo\.com\/video\/(\d+)/,
  ]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) {
      return `https://player.vimeo.com/video/${match[1]}`
    }
  }

  return null
}

function getEmbedUrl(url: string): string | null {
  return getYouTubeEmbedUrl(url) || getVimeoEmbedUrl(url)
}

function isDirectVideoFile(url: string): boolean {
  const videoExtensions = ['.mp4', '.webm', '.ogg', '.mov', '.avi']
  const lowercaseUrl = url.toLowerCase()
  return (
    videoExtensions.some(ext => lowercaseUrl.includes(ext)) ||
    lowercaseUrl.includes('firebasestorage.googleapis.com') ||
    lowercaseUrl.includes('storage.googleapis.com')
  )
}

export default function ProviderProfilePage() {
  const params = useParams()
  const providerId = params.id as string
  const [provider, setProvider] = useState<ProviderData | undefined>(mockProviders[providerId])
  const [loading, setLoading] = useState(!provider)
  const [navigating, setNavigating] = useState(false)
  const { user } = useAuth()
  const router = useRouter()
  interface CalApi {
    [key: string]: unknown
  }
  interface CalInstance {
    [key: string]: unknown
  }
  const _calApiRef = useRef<CalApi | null>(null)
  const _calRef = useRef<CalInstance | null>(null)
  const processedBookingsRef = useRef<Set<string>>(new Set())

  const [patientInsurance, setPatientInsurance] = useState('aetna')
  const [patientTier, setPatientTier] = useState<'basic' | 'standard' | 'premium'>('basic')

  useEffect(() => {
    if (!user?.uid) return
    fetch(`/api/patient/settings?patientId=${encodeURIComponent(user.uid)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.profile) {
          if (data.profile.primaryInsurance) setPatientInsurance(data.profile.primaryInsurance)
          if (data.profile.insuranceTier) setPatientTier(data.profile.insuranceTier)
        }
      })
      .catch(() => {})
  }, [user?.uid])

  const matchingInsurance = provider
    ? provider.insurances?.find(
        ins =>
          ins.toLowerCase() === patientInsurance.toLowerCase() ||
          ins.toLowerCase().includes(patientInsurance.toLowerCase())
      ) ||
      provider.insurances?.[0] ||
      patientInsurance
    : patientInsurance
  const copay =
    provider && provider.baseRate
      ? calculateShadowClaim(matchingInsurance.toLowerCase(), provider.baseRate, patientTier)
      : 0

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
            'display: none !important; visibility: hidden !important; height: 0 !important; position: absolute !important; left: -9999px !important;'
        }
      })

      try {
        const calElements = document.querySelectorAll(
          '[data-cal-namespace], [class*="cal"], [id*="cal"]'
        )
        calElements.forEach((el: Element) => {
          const htmlEl = el as HTMLElement
          const text = htmlEl.textContent?.toLowerCase() || ''
          if (
            text.includes('create your own') ||
            text.includes('try it for free') ||
            (text.includes('cal.com') && text.length < 100)
          ) {
            htmlEl.style.cssText = 'display: none !important;'
          }
        })
      } catch (_e) {}

      const footers = document.querySelectorAll(
        'footer, [role="contentinfo"], div[class*="footer"], div[class*="banner"]'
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

    const observer = new MutationObserver(() => {
      hideBranding()
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })

    window.addEventListener('load', hideBranding)

    return () => {
      clearInterval(interval)
      observer.disconnect()
      window.removeEventListener('load', hideBranding)
    }
  }, [])

  useEffect(() => {
    const fetchProvider = async () => {
      if (providerId) {
        setLoading(true)
        let retryCount = 0
        const maxRetries = 2

        const attemptFetch = async (): Promise<void> => {
          try {
            const fetchedProvider = await getProviderById(providerId)
            console.log('[Patient Provider Profile] Fetched provider data:', fetchedProvider)
            console.log(
              '[Patient Provider Profile] Cal.com username:',
              fetchedProvider?.calComUsername
            )

            // If we have a Cal.com connection but the username looks wrong, try to refresh it
            if (fetchedProvider?.calComUsername && fetchedProvider.calComUsername.includes('-')) {
              console.log(
                '[Patient Provider Profile] Username looks like an auto-generated one, attempting refresh...'
              )
              try {
                const refreshResponse = await fetch('/api/provider/refresh-calcom-username', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ providerId }),
                })

                const refreshData = await refreshResponse.json()

                if (refreshResponse.ok) {
                  console.log('[Patient Provider Profile] Refreshed username:', refreshData)
                  // Refetch provider data with updated username
                  const updatedProvider = await getProviderById(providerId)
                  if (updatedProvider) {
                    setProvider(updatedProvider as ProviderData)
                    setLoading(false)
                    return
                  }
                } else if (refreshData.needsReconnect) {
                  console.warn('[Patient Provider Profile] Provider needs to reconnect Cal.com')
                  // Just use the existing provider data, the Cal.com embed will show an error
                }
              } catch (refreshError) {
                console.warn('[Patient Provider Profile] Failed to refresh username:', refreshError)
              }
            }

            if (fetchedProvider) {
              setProvider(fetchedProvider as ProviderData)
              setLoading(false)
            } else if (retryCount < maxRetries) {
              retryCount++
              setTimeout(() => {
                attemptFetch()
              }, 2000)
            } else {
              setLoading(false)
            }
          } catch (error) {
            console.error('Error fetching provider:', error)
            if (retryCount < maxRetries) {
              retryCount++
              setTimeout(() => {
                attemptFetch()
              }, 2000)
            } else {
              setLoading(false)
            }
          }
        }

        attemptFetch()
      }
    }

    fetchProvider()
  }, [providerId])

  // Note: This useEffect is intentionally removed to prevent duplicate notifications
  // We're using the window message listener instead (below) which is more reliable

  useEffect(() => {
    if (!provider?.calComUsername || !user?.email || !provider?.id) {
      return
    }

    // Set up global Cal event listener using Cal's API with namespace
    const setupCalListener = () => {
      interface CalEventDetail {
        data?: {
          uid?: string
          id?: string
          [key: string]: unknown
        }
        [key: string]: unknown
      }
      interface CalEvent {
        detail?: CalEventDetail
        [key: string]: unknown
      }
      type CalCallback = (e: CalEvent) => Promise<void>
      interface CalOptions {
        action: string
        callback: CalCallback
      }
      interface CalNamespace {
        (action: string, options: CalOptions): void
      }
      type WindowWithCal = {
        Cal?: {
          ns?: Record<string, CalNamespace>;
          (action: string, options: CalOptions): void
        }
      }
      if (typeof window !== 'undefined' && (window as unknown as WindowWithCal).Cal) {
        const Cal = (window as unknown as WindowWithCal).Cal!
        const namespace = provider.calComUsername

        try {
          // Check if namespace exists
          if (namespace && Cal.ns && Cal.ns[namespace]) {
            Cal.ns[namespace]('on', {
              action: 'bookingSuccessful',
              callback: async (e: {
                detail?: {
                  data?: { uid?: string; id?: string; [key: string]: unknown }
                  [key: string]: unknown
                }
                [key: string]: unknown
              }) => {
                const detail = (e?.detail || {}) as {
                  data?: {
                    uid?: string
                    id?: string
                    bookingUid?: string
                    startTime?: string
                    start?: string
                    endTime?: string
                    end?: string
                    [key: string]: unknown
                  }
                  bookingId?: string
                  id?: string
                  uid?: string
                  startTime?: string
                  start?: string
                  endTime?: string
                  end?: string
                  booking?: {
                    id?: string
                    uid?: string
                    startTime?: string
                    start?: string
                    endTime?: string
                    end?: string
                    [key: string]: unknown
                  }
                  [key: string]: unknown
                }

                // Cal.com sends data in detail.data for namespace events
                const bookingId =
                  detail?.data?.uid ||
                  detail?.data?.id ||
                  detail?.data?.bookingUid ||
                  detail?.bookingId ||
                  detail?.id ||
                  detail?.uid ||
                  detail?.booking?.id ||
                  detail?.booking?.uid
                const startTime =
                  detail?.data?.startTime ||
                  detail?.data?.start ||
                  detail?.startTime ||
                  detail?.start ||
                  detail?.booking?.startTime ||
                  detail?.booking?.start
                const endTime =
                  detail?.data?.endTime ||
                  detail?.data?.end ||
                  detail?.endTime ||
                  detail?.end ||
                  detail?.booking?.endTime ||
                  detail?.booking?.end

                if (bookingId && startTime) {
                  const bookingKey = `${bookingId}-${startTime}`
                  if (processedBookingsRef.current.has(bookingKey)) {
                    return
                  }

                  processedBookingsRef.current.add(bookingKey)

                  try {
                    const actualProviderId = provider.id || providerId

                    const response = await fetch('/api/appointments/create-from-cal', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        providerId: actualProviderId,
                        calComEventId: bookingId,
                        startTime: startTime,
                        endTime: endTime,
                        durationMinutes:
                          endTime && startTime
                            ? Math.round(
                                (new Date(endTime).getTime() - new Date(startTime).getTime()) /
                                  (1000 * 60)
                              )
                            : 50,
                        patientEmail: user.email,
                      }),
                    })

                    const result = await response.json()

                    if (response.ok && result.success) {
                      const apptId = result.appointmentId
                      if (result.requiresCard) {
                        toast.success(
                          'Appointment booked! Please add a payment method to complete setup.'
                        )
                        router.push('/dashboard/patient/billing')
                      } else {
                        toast.success(
                          'Appointment confirmed! Your card on file will be charged after your session.'
                        )
                        router.push(
                          apptId
                            ? `/dashboard/patient/appointments/${apptId}`
                            : '/dashboard/patient/appointments'
                        )
                      }
                    } else {
                      console.error('Failed to create appointment:', result)
                      processedBookingsRef.current.delete(bookingKey)
                      toast.error(
                        result.message ||
                          result.error ||
                          'Failed to save appointment. Please contact support.'
                      )
                    }
                  } catch (error: unknown) {
                    const err = error instanceof Error ? error : { message: 'Unknown error' }
                    console.error('Error creating appointment:', err)
                    processedBookingsRef.current.delete(bookingKey)
                    toast.error('Failed to save appointment. Please contact support.')
                  }
                }
              },
            })
          } else {
            // Fallback: try without namespace
            Cal('on', {
              action: 'bookingSuccessful',
              callback: async (e: {
                detail?: {
                  data?: { uid?: string; id?: string; [key: string]: unknown }
                  [key: string]: unknown
                }
                [key: string]: unknown
              }) => {
                const detail = (e?.detail || {}) as {
                  data?: {
                    uid?: string
                    id?: string
                    bookingUid?: string
                    startTime?: string
                    start?: string
                    endTime?: string
                    end?: string
                    [key: string]: unknown
                  }
                  bookingId?: string
                  id?: string
                  uid?: string
                  startTime?: string
                  start?: string
                  endTime?: string
                  end?: string
                  booking?: {
                    id?: string
                    uid?: string
                    startTime?: string
                    start?: string
                    endTime?: string
                    end?: string
                    [key: string]: unknown
                  }
                  [key: string]: unknown
                }

                // Cal.com sends data in detail.data for global events
                const bookingId =
                  detail?.data?.uid ||
                  detail?.data?.id ||
                  detail?.data?.bookingUid ||
                  detail?.bookingId ||
                  detail?.id ||
                  detail?.uid ||
                  detail?.booking?.id ||
                  detail?.booking?.uid
                const startTime =
                  detail?.data?.startTime ||
                  detail?.data?.start ||
                  detail?.startTime ||
                  detail?.start ||
                  detail?.booking?.startTime ||
                  detail?.booking?.start
                const endTime =
                  detail?.data?.endTime ||
                  detail?.data?.end ||
                  detail?.endTime ||
                  detail?.end ||
                  detail?.booking?.endTime ||
                  detail?.booking?.end

                if (bookingId && startTime) {
                  const bookingKey = `${bookingId}-${startTime}`
                  if (processedBookingsRef.current.has(bookingKey)) {
                    return
                  }

                  processedBookingsRef.current.add(bookingKey)

                  try {
                    const actualProviderId = provider.id || providerId

                    const response = await fetch('/api/appointments/create-from-cal', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        providerId: actualProviderId,
                        calComEventId: bookingId,
                        startTime: startTime,
                        endTime: endTime,
                        durationMinutes:
                          endTime && startTime
                            ? Math.round(
                                (new Date(endTime).getTime() - new Date(startTime).getTime()) /
                                  (1000 * 60)
                              )
                            : 50,
                        patientEmail: user.email,
                      }),
                    })

                    const result = await response.json()

                    if (response.ok && result.success) {
                      const apptId = result.appointmentId
                      if (result.requiresCard) {
                        toast.success(
                          'Appointment booked! Please add a payment method to complete setup.'
                        )
                        router.push('/dashboard/patient/billing')
                      } else {
                        toast.success(
                          'Appointment confirmed! Your card on file will be charged after your session.'
                        )
                        router.push(
                          apptId
                            ? `/dashboard/patient/appointments/${apptId}`
                            : '/dashboard/patient/appointments'
                        )
                      }
                    } else {
                      console.error('Failed to create appointment:', result)
                      processedBookingsRef.current.delete(bookingKey)
                      toast.error(
                        result.message ||
                          result.error ||
                          'Failed to save appointment. Please contact support.'
                      )
                    }
                  } catch (error: unknown) {
                    const err = error instanceof Error ? error : { message: 'Unknown error' }
                    console.error('Error creating appointment:', err)
                    processedBookingsRef.current.delete(bookingKey)
                    toast.error('Failed to save appointment. Please contact support.')
                  }
                }
              },
            })
          }
        } catch (error) {
          console.error('[Cal.com] Error setting up Cal listener:', error)
        }
      }
    }

    // Try to set up listener immediately
    setupCalListener()

    // Also try after a delay in case Cal is loading
    const timer = setTimeout(setupCalListener, 1000)

    const handleMessage = async (event: MessageEvent) => {
      if (!event.origin.includes('cal.com') && !event.origin.includes('app.cal.com')) {
        return
      }

      const data = event.data

      const isBookingEvent =
        data?.type === 'cal:bookingConfirmed' ||
        data?.type === 'bookingSuccessful' ||
        data?.type === 'bookingSuccessfulV2' ||
        data?.type === 'BOOKING_CREATED' ||
        data?.bookingId ||
        data?.id ||
        data?.bookingUid ||
        (data?.event && typeof data.event === 'string' && data.event.includes('booking'))

      if (isBookingEvent) {
        // Cal.com sends data in data.data for bookingSuccessfulV2
        const bookingId =
          data?.data?.uid ||
          data?.data?.id ||
          data?.data?.bookingUid ||
          data?.bookingId ||
          data?.id ||
          data?.bookingUid ||
          data?.uid ||
          data?.booking?.id ||
          data?.booking?.uid ||
          data?.detail?.booking?.id ||
          data?.detail?.bookingId
        const startTime =
          data?.data?.startTime ||
          data?.data?.start ||
          data?.startTime ||
          data?.start ||
          data?.startTimeUTC ||
          data?.booking?.startTime ||
          data?.booking?.start ||
          data?.detail?.booking?.startTime ||
          data?.detail?.startTime
        const endTime =
          data?.data?.endTime ||
          data?.data?.end ||
          data?.endTime ||
          data?.end ||
          data?.endTimeUTC ||
          data?.booking?.endTime ||
          data?.booking?.end ||
          data?.detail?.booking?.endTime ||
          data?.detail?.endTime

        if (bookingId && startTime) {
          const bookingKey = `${bookingId}-${startTime}`
          if (processedBookingsRef.current.has(bookingKey)) {
            return
          }

          processedBookingsRef.current.add(bookingKey)

          try {
            const actualProviderId = provider.id || providerId

            const response = await fetch('/api/appointments/create-from-cal', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                providerId: actualProviderId,
                calComEventId: bookingId,
                startTime: startTime,
                endTime: endTime,
                durationMinutes:
                  endTime && startTime
                    ? Math.round(
                        (new Date(endTime).getTime() - new Date(startTime).getTime()) / (1000 * 60)
                      )
                    : 50,
                patientEmail: user.email,
              }),
            })

            const result = await response.json()

            if (response.ok && result.success) {
              const apptId = result.appointmentId
              if (result.requiresCard) {
                toast.success('Appointment booked! Please add a payment method to complete setup.')
                router.push('/dashboard/patient/billing')
              } else {
                toast.success(
                  'Appointment confirmed! Your card on file will be charged after your session.'
                )
                router.push(
                  apptId
                    ? `/dashboard/patient/appointments/${apptId}`
                    : '/dashboard/patient/appointments'
                )
              }
            } else {
              console.error('Failed to create appointment:', result)
              processedBookingsRef.current.delete(bookingKey)
              toast.error(
                result.message ||
                  result.error ||
                  'Failed to save appointment. Please contact support.'
              )
            }
          } catch (error: unknown) {
            const err = error instanceof Error ? error : { message: 'Unknown error' }
            console.error('Error creating appointment:', err)
            processedBookingsRef.current.delete(bookingKey)
            toast.error('Failed to save appointment. Please contact support.')
          }
        }
      }
    }

    window.addEventListener('message', handleMessage)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('message', handleMessage)
    }
  }, [provider?.calComUsername, provider?.id, providerId, user?.email])

  if (loading) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild disabled={navigating} onClick={() => setNavigating(true)}>
          <Link href="/dashboard/patient/providers">
            {navigating ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ArrowLeft className="mr-2 h-4 w-4" />
            )}
            Back to Providers
          </Link>
        </Button>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
            <p className="text-muted-foreground">Loading provider...</p>
          </div>
        </div>
      </div>
    )
  }

  if (!provider) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" asChild disabled={navigating} onClick={() => setNavigating(true)}>
          <Link href="/dashboard/patient/providers">
            {navigating ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ArrowLeft className="mr-2 h-4 w-4" />
            )}
            Back to Providers
          </Link>
        </Button>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <p className="text-lg font-medium text-foreground mb-2">Provider not found</p>
            <p className="text-muted-foreground mb-4">
              The provider you're looking for doesn't exist or has been removed.
            </p>
            <Button asChild disabled={navigating} onClick={() => setNavigating(true)}>
              <Link href="/dashboard/patient/providers">
                {navigating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Browse All Providers
              </Link>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild disabled={navigating} onClick={() => setNavigating(true)}>
        <Link href="/dashboard/patient/providers">
          {navigating ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <ArrowLeft className="mr-2 h-4 w-4" />
          )}
          Back to Providers
        </Link>
      </Button>

      <Card>
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-6">
            <Avatar className="h-20 w-20 sm:h-24 sm:w-24 mx-auto sm:mx-0 shrink-0">
              <AvatarImage src={provider.avatar || ''} alt={provider.name} />
              <AvatarFallback>{getInitials(provider.name || 'Provider')}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row items-start justify-between gap-2 sm:gap-4">
                <div className="flex-1 min-w-0">
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground break-words">
                    {provider.name}
                  </h1>
                  <p className="text-base sm:text-lg text-muted-foreground mt-1">
                    {provider.credentials}
                  </p>
                  <p className="text-sm sm:text-base text-muted-foreground mt-2">
                    {provider.specialty}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Star className="h-4 w-4 sm:h-5 sm:w-5 fill-chart-4 text-chart-4" />
                  <span className="text-lg sm:text-xl font-semibold text-foreground">
                    {provider.rating}
                  </span>
                  <span className="text-sm sm:text-base text-muted-foreground whitespace-nowrap">
                    ({provider.reviews} reviews)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 mt-4">
                {(provider.identities || []).map((identity: string) => (
                  <Badge key={identity} variant="secondary" className="text-sm">
                    {identity}
                  </Badge>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 mt-4 sm:mt-6">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5 text-primary shrink-0" />
                  <div>
                    <p className="text-sm text-muted-foreground">Your Cost</p>
                    <p className="text-lg sm:text-xl font-bold text-foreground">
                      {formatCopay(copay)}
                    </p>
                    <p className="text-xs text-muted-foreground">Co-pay (estimated)</p>
                  </div>
                </div>
                <Separator orientation="vertical" className="hidden sm:block h-12" />
                <Separator className="sm:hidden w-full" />
                <div className="w-full sm:w-auto">
                  <p className="text-sm text-muted-foreground">Accepts Insurance</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(provider.insurances || []).map((insurance: string) => (
                      <Badge key={insurance} variant="outline" className="text-xs">
                        {insurance}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>

              {provider.sessionPreferences && (
                <div className="mt-6 pt-6 border-t">
                  <p className="text-sm font-medium text-muted-foreground mb-3">
                    Available Session Types
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {provider.sessionPreferences.videoSessions && (
                      <Badge variant="secondary" className="gap-1">
                        <Video className="h-3 w-3" />
                        Video Sessions
                      </Badge>
                    )}
                    {provider.sessionPreferences.voiceSessions && (
                      <Badge variant="secondary" className="gap-1">
                        <Phone className="h-3 w-3" />
                        Voice-Only Sessions
                      </Badge>
                    )}
                    {provider.sessionPreferences.textSessions && (
                      <Badge variant="secondary" className="gap-1">
                        <MessageSquare className="h-3 w-3" />
                        Text-Based Sessions
                      </Badge>
                    )}
                    {!provider.sessionPreferences.videoSessions &&
                      !provider.sessionPreferences.voiceSessions &&
                      !provider.sessionPreferences.textSessions && (
                        <Badge variant="outline" className="text-xs">
                          No session types available
                        </Badge>
                      )}
                  </div>
                  {provider.sessionPreferences.sessionRecording && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Sessions may be recorded with your consent
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col lg:grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6 order-2 lg:order-1">
          <Card>
            <CardHeader>
              <CardTitle>About {provider.name?.split(' ')[1] || 'Provider'}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground leading-relaxed">{provider.bio}</p>
            </CardContent>
          </Card>

          {provider.introductionVideoUrl && (
            <Card>
              <CardHeader>
                <CardTitle>Introduction Video</CardTitle>
                <CardDescription>Get to know your provider</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="aspect-video rounded-lg overflow-hidden bg-black">
                  {isDirectVideoFile(provider.introductionVideoUrl) ? (
                    <video
                      src={provider.introductionVideoUrl}
                      controls
                      className="w-full h-full object-contain"
                      preload="metadata"
                    >
                      Your browser does not support the video tag.
                    </video>
                  ) : (
                    <iframe
                      src={
                        getEmbedUrl(provider.introductionVideoUrl) || provider.introductionVideoUrl
                      }
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      title="Introduction Video"
                    />
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Book an Appointment</CardTitle>
              <CardDescription>Select an available time slot</CardDescription>
            </CardHeader>
            <CardContent>
              {provider.calComUsername ? (
                <>
                  <style jsx global>{`
                    [data-cal-namespace] a[href*='cal.com'][target='_blank'],
                    [data-cal-namespace] div[class*='branding'],
                    [data-cal-namespace] .cal-branding,
                    iframe[src*='cal.com'] + div,
                    div:has(> a[href*='cal.com/signup']),
                    a[href*='cal.com/signup'],
                    div:has(> a[href='https://cal.com']) {
                      display: none !important;
                    }
                    [data-cal-namespace],
                    [data-cal-namespace] * {
                      color-scheme: light !important;
                    }
                    [data-cal-namespace] {
                      background-color: white !important;
                    }
                  `}</style>
                  <div
                    className="relative min-h-[600px] w-full cal-embed-container"
                    data-theme="light"
                    data-cal-namespace={provider.calComUsername}
                  >
                    <Cal
                      namespace={provider.calComUsername}
                      calLink={provider.calComUsername}
                      config={{
                        layout: 'month_view',
                        theme: 'light',
                        styles: {
                          branding: { brandColor: '#10b981' },
                        } as unknown as Record<string, string>,
                      }}
                      style={{
                        width: '100%',
                        minHeight: '600px',
                        colorScheme: 'light',
                      }}
                    />
                  </div>
                </>
              ) : (
                <div className="aspect-video bg-muted rounded-lg flex items-center justify-center">
                  <div className="text-center">
                    <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">
                      Calendar not available for this provider
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 order-1 lg:order-2">
          <Card>
            <CardHeader>
              <CardTitle>Quick Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Credentials</p>
                <p className="font-medium">{provider.credentials}</p>
              </div>
              <Separator />
              <div>
                <p className="text-sm text-muted-foreground">Specialties</p>
                <p className="font-medium">{provider.specialty}</p>
              </div>
              <Separator />
              <div>
                <p className="text-sm text-muted-foreground">Session Rate</p>
                <p className="font-medium">${provider.baseRate}/session</p>
              </div>
              <Separator />
              <div>
                <p className="text-sm text-muted-foreground mb-2">Your Estimated Co-pay</p>
                <p className="text-2xl font-bold text-primary">{formatCopay(copay)}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Based on your {patientInsurance.toUpperCase()} insurance
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Identity Badges</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {(provider.identities || []).map((identity: string) => (
                  <Badge key={identity} variant="secondary">
                    <CheckCircle className="h-3 w-3 mr-1" />
                    {identity}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
