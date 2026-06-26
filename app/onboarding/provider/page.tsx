'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Loader2,
  Search,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  HelpCircle,
  ExternalLink,
  ChevronDown,
  Brain,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatPhone } from '@/lib/utils'

const insurancePanels = [
  { name: 'Aetna', id: 'aetna', enabled: false },
  { name: 'Blue Cross Blue Shield', id: 'bcbs', enabled: false },
  { name: 'Cigna', id: 'cigna', enabled: false },
  { name: 'United Healthcare', id: 'united', enabled: false },
  { name: 'Humana', id: 'humana', enabled: false },
]

// interface CalComVerificationResponse {
//   success: boolean
//   checks: {
//     hasUsername: boolean
//     hasApiKey: boolean
//     apiKeyValid: boolean
//     userFound: boolean
//     hasEventTypes: boolean
//     hasSchedule: boolean
//     hasConnectedCalendars: boolean | 'unknown'
//   }
//   counts: {
//     eventTypes: number
//     schedules: number
//     connectedCalendars: number | null
//   }
//   schedule: {
//     id: number | null
//     isDefault: boolean | null
//   }
//   message?: string
//   error?: string
//   details?: string
// }

export default function ProviderOnboardingPage() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [step, setStep] = useState(1)
  const [isLoading, setIsLoading] = useState(false)
  const [savingIdentity, setSavingIdentity] = useState(false)
  const [aiConsent, setAiConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [npiSearching, setNpiSearching] = useState(false)
  const [checkingOnboarding, setCheckingOnboarding] = useState(true)
  const [npiVerified, setNpiVerified] = useState(false) // Track if identity (names + credentials) came from NPI lookup
  const [calendarSyncStatus, setCalendarSyncStatus] = useState<
    'unchecked' | 'checking' | 'synced' | 'error'
  >('unchecked')
  const [calendarSyncError, setCalendarSyncError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    npi: '',
    firstName: '',
    lastName: '',
    credentials: '',
    email: '',
    phone: '',
    bio: '',
    specialties: [] as string[],
    baseRate: '',
    practiceName: '',
    sessionLength: '50',
    eventDurations: [50],
    calComUsername: '',
    calComApiKey: '',
    insurancePanels: insurancePanels,
  })

  const [verifyingCalCom, setVerifyingCalCom] = useState(false)
  const [calComVerifyError, setCalComVerifyError] = useState<string | null>(null)
  const [creatingEventTypes, setCreatingEventTypes] = useState(false)
  const isCalComConnected = formData.calComApiKey === 'oauth_connected' || !!formData.calComUsername

  useEffect(() => {
    const loadUserData = async () => {
      if (!user?.uid) return

      // First, immediately set the email from Firebase user if available
      if (user?.email) {
        setFormData(prev => ({
          ...prev,
          email: user.email || '',
        }))
      }

      // Then try to load additional data from database
      try {
        const response = await fetch(`/api/users/${user.uid}`)
        if (response.ok) {
          const userData = await response.json()
          setFormData(prev => ({
            ...prev,
            email: userData.email || user?.email || prev.email,
            firstName: userData.firstName || prev.firstName,
            lastName: userData.lastName || prev.lastName,
            phone: userData.phone || prev.phone,
          }))
        }
      } catch (_error) {
        console.warn('Could not load user data from database:', _error)
        // Email is already set from Firebase user above
      }
    }

    loadUserData()
  }, [user])

  useEffect(() => {
    let isMounted = true
    let redirectTimer: NodeJS.Timeout | null = null

    const checkOnboardingStatus = async () => {
      // Wait for auth to finish loading
      if (authLoading) {
        return
      }

      // If auth finished loading and no user, wait a bit then redirect
      // This prevents race conditions where redirect happens too fast
      if (!user) {
        redirectTimer = setTimeout(() => {
          if (isMounted) {
            router.push('/signin')
          }
        }, 1000)
        return
      }

      // Check if onboarding is already completed
      try {
        const userDoc = await fetch(`/api/users/${user.uid}`)
        if (userDoc.ok) {
          const userData = await userDoc.json()

          if (userData.isActive === false || userData.is_active === false) {
            import('@/lib/firebase/config').then(({ auth }) => {
              if (auth) {
                import('firebase/auth').then(({ signOut }) => signOut(auth))
              }
            })
            if (isMounted) router.push('/signin?reason=deactivated')
            return
          }

          const isCompleted = userData?.onboardingCompleted || userData?.onboarding_completed
          if (isCompleted) {
            if (typeof window !== 'undefined') {
              localStorage.setItem('onboardingCompleted', 'true')
            }
            if (isMounted) {
              router.push('/dashboard/provider')
            }
            return
          }
        }
      } catch (_err) {
        console.warn('Could not check onboarding status:', _err)
      }

      // All checks passed, show the onboarding form
      if (isMounted) {
        setCheckingOnboarding(false)
      }
    }

    checkOnboardingStatus()

    // Cleanup function
    return () => {
      isMounted = false
      if (redirectTimer) {
        clearTimeout(redirectTimer)
      }
    }
  }, [user, authLoading, router])

  // Handle Cal.com OAuth callback
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    const calcomSuccess = urlParams.get('calcom_success')
    const calcomUsername = urlParams.get('calcom_username')
    const calcomError = urlParams.get('calcom_error')
    const stepParam = urlParams.get('step')

    if (stepParam) {
      const parsedStep = Number(stepParam)
      if ([1, 2, 3, 4].includes(parsedStep)) {
        setStep(parsedStep)
      }
    }

    if (calcomSuccess === 'true') {
      // OAuth successful
      setFormData(prev => ({
        ...prev,
        calComApiKey: 'oauth_connected',
        calComUsername: calcomUsername || prev.calComUsername,
      }))
      setCalComVerifyError(null)
      toast.success('Cal.com connected successfully!')
      setStep(2)

      // Clean up URL
      window.history.replaceState({}, '', '/onboarding/provider')
    } else if (calcomError) {
      // OAuth error
      setCalComVerifyError(decodeURIComponent(calcomError))
      toast.error(`Cal.com connection failed: ${decodeURIComponent(calcomError)}`)
      setStep(2)

      // Clean up URL
      window.history.replaceState({}, '', '/onboarding/provider')
    }
  }, [])

  if (authLoading || checkingOnboarding) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  const handleNPILookup = async () => {
    if (!formData.npi || formData.npi.length !== 10) {
      setError('NPI must be exactly 10 digits')
      return
    }

    setNpiSearching(true)
    setError(null)

    try {
      const response = await fetch(`/api/nppes/lookup?npi=${formData.npi}`)
      const data = await response.json()

      if (response.ok) {
        // Verify required identity fields are present in NPI response (credential is optional in NPPES)
        if (!data.firstName || !data.lastName) {
          setError(
            'NPI lookup succeeded but missing required information (name). Please verify your NPI number.'
          )
          return
        }

        // Set form data from NPI API response
        setFormData(prev => ({
          ...prev,
          firstName: data.firstName,
          lastName: data.lastName,
          credentials: data.credential,
          phone: data.phone || prev.phone,
        }))

        // Mark identity as NPI-verified (names and credentials locked for security)
        setNpiVerified(true)
        toast.success(
          'NPI verified successfully! Your identity information has been locked for security.'
        )
      } else {
        setError(data.error || 'NPI not found. Please verify your 10-digit NPI number is correct.')
      }
    } catch (_err) {
      setError('Failed to lookup NPI. Please check your internet connection and try again.')
    } finally {
      setNpiSearching(false)
    }
  }

  const handleConnectCalCom = async () => {
    setVerifyingCalCom(true)
    setCalComVerifyError(null)

    try {
      // Get Firebase auth token
      const token = await user?.getIdToken()
      if (!token) {
        throw new Error('You must be logged in to connect Cal.com')
      }

      // Call OAuth initiation endpoint
      const response = await fetch('/api/auth/calcom/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to initiate Cal.com connection')
      }

      // Redirect to Cal.com OAuth consent page
      window.location.href = data.authUrl
    } catch (_err) {
      const errorMessage = _err instanceof Error ? _err.message : 'Failed to connect Cal.com'
      setCalComVerifyError(errorMessage)
      toast.error(errorMessage)
      setVerifyingCalCom(false)
    }
  }

  const handleIdentitySave = async () => {
    if (!user?.uid) {
      setError('User not authenticated')
      return
    }

    if (!formData.npi || formData.npi.length !== 10) {
      setError('Valid 10-digit NPI number is required')
      return
    }

    if (!npiVerified) {
      setError('You must verify your identity using the NPI lookup before proceeding')
      return
    }

    if (!formData.firstName || !formData.lastName) {
      setError('First name and last name are required')
      return
    }

    if (!formData.phone.trim()) {
      setError('Phone number is required')
      return
    }

    // Check phone uniqueness before saving
    try {
      const phoneCheck = await fetch(
        `/api/check-phone?phone=${encodeURIComponent(formData.phone)}&excludeUid=${user.uid}`
      )
      const phoneData = await phoneCheck.json()
      if (!phoneData.available) {
        setPhoneError('This phone number is already registered. Please use a different number.')
        return
      }
    } catch {
      // non-blocking — allow proceeding if check fails
    }
    setPhoneError(null)

    setSavingIdentity(true)
    setError(null)

    try {
      const response = await fetch('/api/provider/onboarding/identity', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: user.uid,
          email: formData.email || user.email,
          firstName: formData.firstName,
          lastName: formData.lastName,
          displayName: `${formData.firstName} ${formData.lastName}`,
          phone: formData.phone,
          npi: formData.npi,
          credentials: formData.credentials,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to save identity details')
      }

      toast.success('Identity saved. Continue to connect Cal.com.')
      setStep(2)
    } catch (_err) {
      const errorMessage = _err instanceof Error ? _err.message : 'Failed to save identity details'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSavingIdentity(false)
    }
  }

  const createCalComEventTypes = async (durations: number[]) => {
    if (!user?.uid || durations.length === 0 || !isCalComConnected) return

    setCreatingEventTypes(true)
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      const response = await fetch('/api/provider/cal-com/event-types', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          providerId: user.uid,
          durations,
          timeZone,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create Cal.com event types')
      }

      const createdCount = data.createdCount ?? 0
      const existingCount = data.existingCount ?? 0
      const failedCount = data.failedCount ?? 0
      if (failedCount > 0 || data.success === false) {
        toast.warning(
          `Event types created with issues (${createdCount} created, ${existingCount} existing, ${failedCount} failed).`
        )
      } else {
        toast.success(`Event types ready (${createdCount} created, ${existingCount} existing).`)
      }
      return data
    } catch (_err) {
      const errorMessage = _err instanceof Error ? _err.message : 'Event type setup failed'
      toast.warning(errorMessage)
      return null
    } finally {
      setCreatingEventTypes(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    if (!user?.uid) {
      setError('User not authenticated')
      setIsLoading(false)
      return
    }

    try {
      const defaultDuration = parseInt(formData.sessionLength, 10) || 50
      const selectedDurations =
        formData.eventDurations.length > 0 ? formData.eventDurations : [defaultDuration]

      if (selectedDurations.length === 0) {
        throw new Error('Select at least one session length for event types')
      }

      const response = await fetch('/api/provider/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: user.uid,
          email: formData.email || user.email,
          firstName: formData.firstName,
          lastName: formData.lastName,
          displayName: `${formData.firstName} ${formData.lastName}`,
          phone: formData.phone,
          npi: formData.npi,
          credentials: formData.credentials,
          bio: formData.bio,
          baseRate: parseFloat(formData.baseRate) || 0,
          practiceName: formData.practiceName,
          sessionLength: parseInt(formData.sessionLength) || 50,
          calComUsername: formData.calComUsername,
          calComApiKey: formData.calComApiKey,
          specialties: formData.specialties,
          insurancePanels: formData.insurancePanels.filter(p => p.enabled),
          aiConsent,
          aiConsentAt: aiConsent ? new Date().toISOString() : null,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to save provider profile')
      }

      // Create Cal.com event types (based on selected durations)
      if (isCalComConnected) {
        await createCalComEventTypes(selectedDurations)
      }

      // Configure Cal.com to use Jack Teletherapy meeting links (OAuth + API key)
      const hasOAuthConnection = formData.calComApiKey === 'oauth_connected'
      const hasLegacyApiKey = !!formData.calComApiKey && formData.calComApiKey !== 'oauth_connected'
      const shouldConfigureCalCom = hasOAuthConnection || hasLegacyApiKey
      if (shouldConfigureCalCom) {
        try {
          console.log('Configuring Cal.com integration...')
          const calComResponse = await fetch('/api/provider/configure-cal-com', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              providerId: user.uid,
              calComUsername: formData.calComUsername,
              calComApiKey: hasLegacyApiKey ? formData.calComApiKey : undefined,
            }),
          })

          const calComData = await calComResponse.json()

          if (calComResponse.ok && calComData.success) {
            console.log(`✅ Cal.com configured: ${calComData.message}`)
            toast.success('Cal.com integration configured successfully!')
          } else {
            console.warn('Cal.com configuration failed:', calComData.error)
            // Don't fail onboarding if Cal.com config fails
          }
        } catch (_calComError) {
          console.error('Error configuring Cal.com:', _calComError)
          // Don't fail onboarding if Cal.com config fails
        }
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('userType', 'provider')
        localStorage.setItem('userUid', user.uid)
        localStorage.setItem('onboardingCompleted', 'true')
      }

      toast.success('Provider profile created successfully!')

      router.push('/dashboard/provider')
    } catch (_err) {
      const errorMessage =
        _err instanceof Error ? _err.message : 'Failed to complete onboarding. Please try again.'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  const toggleInsurance = (id: string) => {
    setFormData({
      ...formData,
      insurancePanels: formData.insurancePanels.map(panel =>
        panel.id === id ? { ...panel, enabled: !panel.enabled } : panel
      ),
    })
  }

  const sessionDurationOptions = [15, 30, 45, 50, 60, 90]

  const availableSpecialties = [
    'Anxiety',
    'Depression',
    'Trauma & PTSD',
    'Relationship Issues',
    'Grief & Loss',
    'LGBTQ+ Issues',
    'Work Stress',
    'Family Therapy',
    'Addiction',
    'Eating Disorders',
    'OCD',
    'Bipolar Disorder',
    'Personality Disorders',
    'Self-Esteem',
  ]

  const toggleSpecialty = (specialty: string) => {
    setFormData({
      ...formData,
      specialties: formData.specialties.includes(specialty)
        ? formData.specialties.filter(s => s !== specialty)
        : [...formData.specialties, specialty],
    })
  }

  const toggleEventDuration = (duration: number) => {
    setFormData(prev => {
      const hasDuration = prev.eventDurations.includes(duration)
      const nextDurations = hasDuration
        ? prev.eventDurations.filter(d => d !== duration)
        : [...prev.eventDurations, duration].sort((a, b) => a - b)

      const currentDefault = parseInt(prev.sessionLength, 10)
      const nextDefault = nextDurations.includes(currentDefault)
        ? prev.sessionLength
        : nextDurations.length > 0
          ? String(nextDurations[0])
          : prev.sessionLength

      return {
        ...prev,
        eventDurations: nextDurations,
        sessionLength: nextDefault,
      }
    })
  }

  const handleVerifyCalendarSync = async () => {
    if (!user?.uid) return

    setCalendarSyncStatus('checking')
    setCalendarSyncError(null)

    try {
      // Call API to check connected calendars
      const response = await fetch(`/api/provider/verify-calendar-sync?providerId=${user.uid}`, {
        method: 'GET',
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to verify calendar sync')
      }

      if (data.hasConnectedCalendars && data.calendars && data.calendars.length > 0) {
        setCalendarSyncStatus('synced')
        toast.success(`Calendar sync verified! ${data.calendars.length} calendar(s) connected.`)
      } else {
        setCalendarSyncStatus('error')
        setCalendarSyncError(
          'No calendars connected. Please connect your calendar in Cal.com settings.'
        )
        toast.warning('No calendars connected to Cal.com')
      }
    } catch (_error: unknown) {
      const err = _error as { message?: string } | null
      console.error('Error verifying calendar sync:', _error)
      setCalendarSyncStatus('error')
      setCalendarSyncError(err?.message || 'Failed to verify calendar sync')
      toast.error(err?.message || 'Failed to verify calendar sync')
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-4xl">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold text-foreground mb-2">Provider Onboarding</h1>
          <p className="text-muted-foreground">Complete your profile to start accepting patients</p>
        </div>

        <div className="mb-8 flex items-center justify-center gap-4">
          {[1, 2, 3, 4].map(s => (
            <div key={s} className="flex items-center gap-2">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  step >= s
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-muted text-muted-foreground'
                }`}
              >
                {step > s ? <CheckCircle2 className="h-5 w-5" /> : s}
              </div>
              {s < 4 && (
                <div
                  className={`h-1 w-16 ${step > s ? 'bg-primary' : 'bg-muted'}`}
                  style={{ minWidth: '4rem' }}
                />
              )}
            </div>
          ))}
        </div>

        {error && (
          <Alert variant="destructive" className="mb-6">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit}>
          {step === 1 && (
            <Card>
              <CardHeader>
                <CardTitle>Step 1: Identity Verification</CardTitle>
                <CardDescription>
                  Enter your 10-digit NPI number and click Lookup to verify your identity. Your name
                  and credentials will be automatically populated from the NPI registry for
                  security.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="npi">NPI Number (10 digits) *</Label>
                  <div className="flex gap-2">
                    <Input
                      id="npi"
                      placeholder="1234567890"
                      maxLength={10}
                      value={formData.npi}
                      onChange={e =>
                        setFormData({ ...formData, npi: e.target.value.replace(/\D/g, '') })
                      }
                      disabled={npiSearching}
                      required
                    />
                    <Button
                      type="button"
                      onClick={handleNPILookup}
                      disabled={npiSearching || formData.npi.length !== 10}
                    >
                      {npiSearching ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Searching...
                        </>
                      ) : (
                        <>
                          <Search className="mr-2 h-4 w-4" />
                          Lookup
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your NPI (National Provider Identifier) is a unique 10-digit number assigned to
                    healthcare providers.
                  </p>
                </div>

                {!npiVerified && (
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      <strong>NPI Lookup Required:</strong> Your name and credentials must be
                      verified from the official NPI registry. Click the "Lookup" button above to
                      proceed.
                    </AlertDescription>
                  </Alert>
                )}

                {npiVerified && (
                  <Alert className="border-green-200 bg-green-50">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <AlertDescription className="text-green-800">
                      <strong>Identity Verified:</strong> Your information has been verified from
                      the NPI registry and locked for security.
                    </AlertDescription>
                  </Alert>
                )}

                <Separator />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="firstName">
                      First Name *
                      {npiVerified && (
                        <span className="ml-2 text-xs font-normal text-green-600">
                          ✓ NPI Verified
                        </span>
                      )}
                    </Label>
                    <Input
                      id="firstName"
                      required
                      value={formData.firstName}
                      placeholder={npiVerified ? '' : 'Use NPI lookup to populate'}
                      disabled
                      className="bg-muted cursor-not-allowed"
                    />
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                        />
                      </svg>
                      {npiVerified
                        ? 'Verified from NPI registry'
                        : 'Will be populated from NPI lookup'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lastName">
                      Last Name *
                      {npiVerified && (
                        <span className="ml-2 text-xs font-normal text-green-600">
                          ✓ NPI Verified
                        </span>
                      )}
                    </Label>
                    <Input
                      id="lastName"
                      required
                      value={formData.lastName}
                      placeholder={npiVerified ? '' : 'Use NPI lookup to populate'}
                      disabled
                      className="bg-muted cursor-not-allowed"
                    />
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                        />
                      </svg>
                      {npiVerified
                        ? 'Verified from NPI registry'
                        : 'Will be populated from NPI lookup'}
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="credentials">
                      Credentials
                      {npiVerified && (
                        <span className="ml-2 text-xs font-normal text-green-600">
                          ✓ NPI Verified
                        </span>
                      )}
                    </Label>
                    <Select value={formData.credentials} disabled required>
                      <SelectTrigger className="bg-muted cursor-not-allowed">
                        <SelectValue
                          placeholder={npiVerified ? undefined : 'Use NPI lookup to populate'}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MD">MD</SelectItem>
                        <SelectItem value="PhD">PhD</SelectItem>
                        <SelectItem value="PsyD">PsyD</SelectItem>
                        <SelectItem value="LCSW">LCSW</SelectItem>
                        <SelectItem value="LMFT">LMFT</SelectItem>
                        <SelectItem value="LPC">LPC</SelectItem>
                        <SelectItem value="NP">NP</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                        />
                      </svg>
                      {npiVerified
                        ? 'Verified from NPI registry'
                        : 'Will be populated from NPI lookup'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number *</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="(555) 123-4567"
                      required
                      value={formData.phone}
                      onChange={e => {
                        setPhoneError(null)
                        setFormData({ ...formData, phone: formatPhone(e.target.value) })
                      }}
                      className={phoneError ? 'border-destructive' : ''}
                    />
                    {phoneError ? (
                      <p className="text-xs text-destructive">{phoneError}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Can be manually entered or auto-filled from NPI lookup
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" value={formData.email} disabled />
                  <p className="text-xs text-muted-foreground">
                    This is the email you used to sign up.
                  </p>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleIdentitySave}
                    disabled={
                      savingIdentity ||
                      !npiVerified ||
                      !formData.firstName ||
                      !formData.lastName ||
                      !formData.npi ||
                      formData.npi.length !== 10 ||
                      !formData.phone.trim()
                    }
                  >
                    {savingIdentity ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        Next Step
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 2 && (
            <Card>
              <CardHeader>
                <CardTitle>Step 2: Cal.com Connection</CardTitle>
                <CardDescription>Link your Cal.com account to manage scheduling</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold">Calendar Integration</h3>
                      <Badge variant="outline" className="text-xs">
                        Required
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Connect your Cal.com account to manage appointment scheduling. We will create
                      your event types next.
                    </p>

                    <div className="rounded-lg border bg-linear-to-br from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 p-6 space-y-4">
                      <div className="flex items-start gap-4">
                        <div className="shrink-0 w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                          <CheckCircle2 className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div className="flex-1 space-y-3">
                          <div>
                            <h4 className="font-semibold text-lg">Connect Cal.com</h4>
                            <p className="text-sm text-muted-foreground mt-1">
                              {isCalComConnected
                                ? formData.calComUsername
                                  ? `Connected as @${formData.calComUsername}`
                                  : 'Connected to Cal.com'
                                : 'One-click connection to manage your scheduling'}
                            </p>
                          </div>

                          {isCalComConnected ? (
                            <div className="space-y-3">
                              <Alert className="bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-800">
                                <CheckCircle2 className="h-4 w-4 text-green-600" />
                                <AlertDescription className="text-sm">
                                  <strong>Cal.com connected!</strong> Your scheduling is ready to
                                  configure.
                                </AlertDescription>
                              </Alert>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setFormData({ ...formData, calComUsername: '', calComApiKey: '' })
                                }}
                              >
                                Disconnect
                              </Button>
                            </div>
                          ) : (
                            <>
                              <Button
                                type="button"
                                size="lg"
                                className="w-full sm:w-auto"
                                onClick={handleConnectCalCom}
                                disabled={verifyingCalCom}
                              >
                                {verifyingCalCom ? (
                                  <>
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                    Connecting...
                                  </>
                                ) : (
                                  <>
                                    <ExternalLink className="mr-2 h-5 w-5" />
                                    Connect with Cal.com
                                  </>
                                )}
                              </Button>

                              <Collapsible className="border rounded-lg p-4 bg-background">
                                <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium hover:text-primary transition-colors w-full justify-between group">
                                  <div className="flex items-center gap-2">
                                    <HelpCircle className="h-4 w-4" />
                                    <span>What happens when I connect?</span>
                                  </div>
                                  <ChevronDown className="h-4 w-4 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                                </CollapsibleTrigger>
                                <CollapsibleContent className="mt-4 space-y-3 text-sm">
                                  <p>When you click "Connect with Cal.com", you'll:</p>
                                  <ol className="list-decimal list-inside space-y-2 ml-2 text-muted-foreground">
                                    <li>
                                      Sign in to your existing Cal.com account (or create one if you
                                      don't have one)
                                    </li>
                                    <li>
                                      Grant Jack Teletherapy permission to manage your availability
                                    </li>
                                    <li>We will create your Jack Teletherapy event types</li>
                                    <li>
                                      Patients will be able to book appointments through our
                                      platform
                                    </li>
                                  </ol>
                                  <Alert>
                                    <AlertCircle className="h-4 w-4" />
                                    <AlertDescription className="text-xs">
                                      <strong>Don't have a Cal.com account?</strong> No worries!
                                      You'll be able to create one during the connection process -
                                      it only takes a minute.
                                    </AlertDescription>
                                  </Alert>
                                </CollapsibleContent>
                              </Collapsible>

                              {calComVerifyError && (
                                <Alert variant="destructive">
                                  <AlertCircle className="h-4 w-4" />
                                  <AlertDescription>{calComVerifyError}</AlertDescription>
                                </Alert>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between">
                  <Button type="button" variant="outline" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button type="button" onClick={() => setStep(3)} disabled={!isCalComConnected}>
                    Next Step
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 3 && (
            <Card>
              <CardHeader>
                <CardTitle>Step 3: Practice Setup & Event Types</CardTitle>
                <CardDescription>
                  Finalize your profile and create your Cal.com event types
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Specialties *</Label>
                  <p className="text-xs text-muted-foreground mb-3">Select all that apply</p>
                  <div className="flex flex-wrap gap-2">
                    {availableSpecialties.map(specialty => (
                      <Badge
                        key={specialty}
                        variant={formData.specialties.includes(specialty) ? 'default' : 'outline'}
                        className="cursor-pointer"
                        onClick={() => toggleSpecialty(specialty)}
                      >
                        {specialty}
                      </Badge>
                    ))}
                  </div>
                  {formData.specialties.length === 0 && (
                    <p className="text-xs text-destructive mt-1">
                      Please select at least one specialty
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bio">Professional Bio *</Label>
                  <Textarea
                    id="bio"
                    placeholder="Tell patients about your background, approach, and what makes you unique..."
                    rows={6}
                    required
                    value={formData.bio}
                    onChange={e => setFormData({ ...formData, bio: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    This will be visible to patients on your profile page.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="practiceName">Practice Name</Label>
                    <Input
                      id="practiceName"
                      placeholder="Dr. Smith Therapy Services"
                      value={formData.practiceName}
                      onChange={e => setFormData({ ...formData, practiceName: e.target.value })}
                    />
                    <p className="text-xs text-muted-foreground">
                      Optional - Your practice or clinic name
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sessionLength">Default Session Length (minutes)</Label>
                    <Select
                      value={formData.sessionLength}
                      onValueChange={value => setFormData({ ...formData, sessionLength: value })}
                    >
                      <SelectTrigger id="sessionLength">
                        <SelectValue placeholder="Select duration" />
                      </SelectTrigger>
                      <SelectContent>
                        {sessionDurationOptions.map(duration => (
                          <SelectItem key={duration} value={String(duration)}>
                            {duration} minutes
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Standard session duration</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="baseRate">Base Rate per Session (USD) *</Label>
                  <Input
                    id="baseRate"
                    type="number"
                    placeholder="200"
                    min="0"
                    step="1"
                    required
                    value={formData.baseRate}
                    onChange={e => setFormData({ ...formData, baseRate: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    This is your base rate. Patient co-pays will be calculated based on their
                    insurance.
                  </p>
                </div>

                <Separator />

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">Event Types</h3>
                    <Badge variant="outline" className="text-xs">
                      Required
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Select the session lengths you want to offer. We will create matching event
                    types in Cal.com.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {sessionDurationOptions.map(duration => (
                      <label
                        key={duration}
                        className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer"
                      >
                        <Checkbox
                          checked={formData.eventDurations.includes(duration)}
                          onCheckedChange={() => toggleEventDuration(duration)}
                        />
                        <div>
                          <p className="font-medium">{duration} minutes</p>
                          <p className="text-xs text-muted-foreground">{duration} Minute Session</p>
                        </div>
                      </label>
                    ))}
                  </div>
                  {formData.eventDurations.length === 0 && (
                    <p className="text-xs text-destructive">
                      Select at least one session length to create event types.
                    </p>
                  )}
                  {creatingEventTypes && (
                    <p className="text-xs text-muted-foreground flex items-center gap-2">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Preparing event types...
                    </p>
                  )}
                </div>

                <div className="rounded-lg border p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">Personal Calendar Sync</h3>
                    <Badge variant="outline" className="text-xs">
                      Recommended
                    </Badge>
                    {calendarSyncStatus === 'synced' && (
                      <div className="flex items-center gap-1">
                        <div className="h-2 w-2 rounded-full bg-green-500" />
                        <span className="text-xs text-green-600">Synced</span>
                      </div>
                    )}
                    {calendarSyncStatus === 'error' && (
                      <div className="flex items-center gap-1">
                        <div className="h-2 w-2 rounded-full bg-red-500" />
                        <span className="text-xs text-red-600">Error</span>
                      </div>
                    )}
                    {calendarSyncStatus === 'unchecked' && (
                      <div className="flex items-center gap-1">
                        <div className="h-2 w-2 rounded-full bg-gray-400" />
                        <span className="text-xs text-gray-600">Not Verified</span>
                      </div>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Connect Google, Outlook, or iCal so Cal.com can block personal conflicts.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        window.open(
                          'https://app.cal.com/settings/my-account/calendars',
                          '_blank',
                          'noopener,noreferrer'
                        )
                      }
                    >
                      <ExternalLink className="mr-2 h-4 w-4" />
                      Open Cal.com Calendar Settings
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleVerifyCalendarSync}
                      disabled={calendarSyncStatus === 'checking' || !user?.uid}
                    >
                      {calendarSyncStatus === 'checking' ? 'Verifying...' : 'Verify Calendar Sync'}
                    </Button>
                  </div>
                  {calendarSyncError && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription className="text-xs">{calendarSyncError}</AlertDescription>
                    </Alert>
                  )}
                  {calendarSyncStatus === 'synced' && (
                    <Alert className="border-green-200 bg-green-50 text-green-800">
                      <CheckCircle2 className="h-4 w-4 text-green-600" />
                      <AlertDescription className="text-xs">
                        Calendar sync verified! Your personal calendars are connected and will
                        prevent double-booking.
                      </AlertDescription>
                    </Alert>
                  )}
                  {calendarSyncStatus === 'unchecked' && (
                    <Alert>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription className="text-xs">
                        Enable <strong>Check for conflicts</strong> on your connected calendars to
                        prevent double-booking.
                      </AlertDescription>
                    </Alert>
                  )}
                </div>

                <Separator />

                <div className="space-y-4">
                  {formData.insurancePanels.map(panel => (
                    <div
                      key={panel.id}
                      className="flex items-center justify-between rounded-lg border p-4"
                    >
                      <div className="flex items-center gap-4">
                        <Switch
                          checked={panel.enabled}
                          onCheckedChange={() => toggleInsurance(panel.id)}
                        />
                        <div>
                          <p className="font-medium">{panel.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {panel.enabled ? (
                              <span className="flex items-center gap-1 text-green-600">
                                <CheckCircle2 className="h-3 w-3" /> Accepting
                              </span>
                            ) : (
                              'Not accepting'
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    You can update your insurance panels anytime in your settings. Patients will see
                    which plans you accept when searching for providers.
                  </AlertDescription>
                </Alert>

                <div className="flex justify-between">
                  <Button type="button" variant="outline" onClick={() => setStep(2)}>
                    Back
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setStep(4)}
                    disabled={
                      formData.specialties.length === 0 ||
                      !formData.bio ||
                      !formData.baseRate ||
                      formData.eventDurations.length === 0
                    }
                  >
                    Next Step
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 4 && (
            <Card>
              <CardHeader>
                <CardTitle>Step 4: AI Consent</CardTitle>
                <CardDescription>
                  Review and consent to AI-assisted features used during sessions
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Brain className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">AI-Assisted Session Features</h3>
                    <p className="text-sm text-muted-foreground">
                      These AI tools are designed to reduce your documentation burden
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/30 p-4 space-y-3 text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">What our AI does during sessions:</p>
                  <ul className="space-y-2 ml-1">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>
                        <strong>Session transcription</strong> — session audio is transcribed to
                        support clinical documentation
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>
                        <strong>Draft SOAP & AP notes</strong> — AI generates a draft clinical note
                        from the transcript for your review and approval
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>
                        <strong>Session summaries</strong> — a clinical summary and a patient-facing
                        summary are generated after each session
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>
                        <strong>Risk assessment</strong> — session content is analyzed for clinical
                        risk indicators and flagged for your review
                      </span>
                    </li>
                  </ul>
                  <p className="text-xs">
                    AI features are powered by Google Gemini and processed under HIPAA-compliant
                    data handling. You always review and approve AI-generated content before it
                    becomes part of the patient record.
                  </p>
                </div>

                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    You can toggle AI features on or off per session from your session settings.
                    This consent applies to your account defaults and can be updated in your profile
                    settings at any time.
                  </AlertDescription>
                </Alert>

                <div className="flex items-start gap-3 rounded-lg border p-4">
                  <Checkbox
                    id="aiConsent"
                    checked={aiConsent}
                    onCheckedChange={checked => setAiConsent(checked === true)}
                    className="mt-0.5"
                  />
                  <label htmlFor="aiConsent" className="cursor-pointer text-sm leading-relaxed">
                    I consent to AI-assisted session features, including transcription, draft note
                    generation, session summaries, and risk assessment, as described above. I
                    understand I must review and approve all AI-generated clinical content before it
                    enters the patient record.
                  </label>
                </div>

                {!aiConsent && (
                  <p className="text-xs text-destructive">
                    You must consent to AI-assisted features to complete setup.
                  </p>
                )}

                <div className="flex justify-between">
                  <Button type="button" variant="outline" onClick={() => setStep(3)}>
                    Back
                  </Button>
                  <Button type="submit" disabled={isLoading || !aiConsent}>
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Completing...
                      </>
                    ) : (
                      <>
                        Complete Setup
                        <CheckCircle2 className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </form>
      </div>
    </div>
  )
}
