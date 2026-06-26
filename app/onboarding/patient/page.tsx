'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

export const runtime = 'edge'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2, CheckCircle2, AlertCircle, ArrowRight, Brain } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { formatPhone } from '@/lib/utils'

export default function PatientOnboardingPage() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [step, setStep] = useState(1)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [aiConsent, setAiConsent] = useState(false)
  const [checkingOnboarding, setCheckingOnboarding] = useState(true)
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    displayName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    primaryInsurance: '',
    insuranceMemberId: '',
    insuranceTier: 'basic',
    emergencyContactName: '',
    emergencyContactPhone: '',
  })

  useEffect(() => {
    if (user?.email) {
      setFormData(prev => {
        if (prev.email) return prev
        return { ...prev, email: user.email || '' }
      })
    }
  }, [user?.email])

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
              router.push('/dashboard/patient')
            }
            return
          }
        }
      } catch (err) {
        console.warn('Could not check onboarding status:', err)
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

  const handleSubmit = async () => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/patient/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email,
          userType: 'patient',
          firstName: formData.firstName,
          lastName: formData.lastName,
          displayName: formData.displayName || `${formData.firstName} ${formData.lastName}`,
          phone: formData.phone,
          dateOfBirth: formData.dateOfBirth || null,
          primaryInsurance: formData.primaryInsurance || null,
          insuranceMemberId: formData.insuranceMemberId || null,
          insuranceTier: formData.insuranceTier || 'basic',
          emergencyContactName: formData.emergencyContactName || null,
          emergencyContactPhone: formData.emergencyContactPhone || null,
          aiConsent,
          aiConsentAt: aiConsent ? new Date().toISOString() : null,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || errorData.details || 'Failed to complete onboarding')
      }

      localStorage.setItem('onboardingCompleted', 'true')
      localStorage.setItem('userType', 'patient')
      localStorage.setItem('userUid', user.uid)

      router.push('/dashboard/patient')
    } catch (err: unknown) {
      const error = err instanceof Error ? err : { message: 'Unknown error' }
      console.error('Onboarding error:', error)
      setError(error.message || 'Failed to complete onboarding. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleNext = async () => {
    if (step === 2 && formData.phone) {
      setIsLoading(true)
      setPhoneError(null)
      try {
        const res = await fetch(
          `/api/check-phone?phone=${encodeURIComponent(formData.phone)}&excludeUid=${user?.uid || ''}`
        )
        const data = await res.json()
        if (!data.available) {
          setPhoneError('This phone number is already registered. Please use a different number.')
          setIsLoading(false)
          return
        }
      } catch {
        // non-blocking — allow proceeding if check fails
      } finally {
        setIsLoading(false)
      }
    }
    setStep(step + 1)
  }

  const canProceed = () => {
    if (step === 1) {
      return formData.firstName && formData.lastName && formData.email
    }
    if (step === 2) {
      return formData.phone && formData.dateOfBirth
    }
    if (step === 4) {
      return aiConsent
    }
    return true
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-foreground mb-2">
            Patient Onboarding
          </CardTitle>
          <CardDescription>Let's set up your profile to get started</CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-6">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name *</Label>
                  <Input
                    id="firstName"
                    value={formData.firstName}
                    onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                    placeholder="John"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name *</Label>
                  <Input
                    id="lastName"
                    value={formData.lastName}
                    onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                    placeholder="Doe"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="displayName">Display Name</Label>
                <Input
                  id="displayName"
                  value={formData.displayName}
                  onChange={e => setFormData({ ...formData, displayName: e.target.value })}
                  placeholder={
                    formData.firstName && formData.lastName
                      ? `${formData.firstName} ${formData.lastName}`
                      : "How you'd like to be called"
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  placeholder="john@example.com"
                  disabled
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number *</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={e => {
                    setPhoneError(null)
                    setFormData({ ...formData, phone: formatPhone(e.target.value) })
                  }}
                  placeholder="(555) 123-4567"
                  className={phoneError ? 'border-destructive' : ''}
                />
                {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="dateOfBirth">Date of Birth *</Label>
                <Input
                  id="dateOfBirth"
                  type="date"
                  value={formData.dateOfBirth}
                  onChange={e => setFormData({ ...formData, dateOfBirth: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="primaryInsurance">Primary Insurance</Label>
                <Select
                  value={formData.primaryInsurance}
                  onValueChange={value => setFormData({ ...formData, primaryInsurance: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select insurance provider" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aetna">Aetna</SelectItem>
                    <SelectItem value="bcbs">Blue Cross Blue Shield</SelectItem>
                    <SelectItem value="cigna">Cigna</SelectItem>
                    <SelectItem value="united">United Healthcare</SelectItem>
                    <SelectItem value="humana">Humana</SelectItem>
                    <SelectItem value="none">None / Self-pay</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {formData.primaryInsurance && formData.primaryInsurance !== 'none' && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="insuranceMemberId">Insurance Member ID</Label>
                    <Input
                      id="insuranceMemberId"
                      value={formData.insuranceMemberId}
                      onChange={e =>
                        setFormData({ ...formData, insuranceMemberId: e.target.value })
                      }
                      placeholder="Member ID"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="insuranceTier">Insurance Tier</Label>
                    <Select
                      value={formData.insuranceTier}
                      onValueChange={value => setFormData({ ...formData, insuranceTier: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="basic">Basic</SelectItem>
                        <SelectItem value="standard">Standard</SelectItem>
                        <SelectItem value="premium">Premium</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="emergencyContactName">Emergency Contact Name</Label>
                <Input
                  id="emergencyContactName"
                  value={formData.emergencyContactName}
                  onChange={e => setFormData({ ...formData, emergencyContactName: e.target.value })}
                  placeholder="Contact name"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="emergencyContactPhone">Emergency Contact Phone</Label>
                <Input
                  id="emergencyContactPhone"
                  type="tel"
                  value={formData.emergencyContactPhone}
                  onChange={e =>
                    setFormData({ ...formData, emergencyContactPhone: formatPhone(e.target.value) })
                  }
                  placeholder="(555) 123-4567"
                />
              </div>

              <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription>
                  You can update this information later in your profile settings.
                </AlertDescription>
              </Alert>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Brain className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">AI-Assisted Session Features</h3>
                  <p className="text-sm text-muted-foreground">
                    Review and consent to AI features used during your sessions
                  </p>
                </div>
              </div>

              <div className="rounded-lg border bg-muted/30 p-4 space-y-3 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">What our AI does during sessions:</p>
                <ul className="space-y-2 ml-1">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                    <span>
                      <strong>Session transcription</strong> — your session audio is transcribed to
                      text to support clinical documentation
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                    <span>
                      <strong>Note generation</strong> — the transcript is used to draft clinical
                      notes for your therapist to review and finalize
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                    <span>
                      <strong>Session summaries</strong> — a plain-language summary of your session
                      is generated for your records
                    </span>
                  </li>
                </ul>
                <p className="text-xs">
                  AI features are powered by Google Gemini. All data is processed in compliance with
                  HIPAA. Your therapist always reviews and approves AI-generated content before it
                  becomes part of your record.
                </p>
              </div>

              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-sm">
                  You can withdraw this consent at any time from your account settings. Withdrawing
                  consent disables AI-assisted features for future sessions but does not affect
                  existing records.
                </AlertDescription>
              </Alert>

              <div className="flex items-start gap-3 rounded-lg border p-4">
                <Checkbox
                  id="aiConsent"
                  checked={aiConsent}
                  onCheckedChange={checked => setAiConsent(checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="aiConsent" className="cursor-pointer leading-relaxed">
                  I consent to AI-assisted session features, including transcription, note
                  generation, and session summaries, as described above. I understand my therapist
                  reviews all AI-generated content.
                </Label>
              </div>

              {!aiConsent && (
                <p className="text-xs text-destructive">
                  You must consent to AI-assisted features to complete onboarding.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-between mt-6">
            <Button
              variant="outline"
              onClick={() => setStep(step > 1 ? step - 1 : 1)}
              disabled={step === 1 || isLoading}
            >
              Previous
            </Button>

            {step < 4 ? (
              <Button onClick={handleNext} disabled={!canProceed() || isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Next
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={isLoading || !canProceed()}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Completing...
                  </>
                ) : (
                  <>
                    Complete Onboarding
                    <CheckCircle2 className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            )}
          </div>

          <div className="mt-6">
            <div className="flex justify-center space-x-2">
              {[1, 2, 3, 4].map(s => (
                <div
                  key={s}
                  className={`h-2 w-2 rounded-full ${s <= step ? 'bg-primary' : 'bg-muted'}`}
                />
              ))}
            </div>
            <p className="text-center text-sm text-muted-foreground mt-2">Step {step} of 4</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
