'use client'

import { useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { Loader2 } from 'lucide-react'

function OnboardingContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const type = searchParams.get('type')

  useEffect(() => {
    // Wait for auth to load
    if (authLoading) return

    // If not authenticated, redirect to sign in
    if (!user) {
      router.push('/signin')
      return
    }

    // If type is provided, route to appropriate onboarding
    if (type === 'patient') {
      router.push('/onboarding/patient')
    } else if (type === 'provider') {
      router.push('/onboarding/provider')
    } else {
      // No type specified, default to patient
      router.push('/onboarding/patient')
    }
  }, [user, authLoading, type, router])

  // Show loading while redirecting
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
        <p className="text-muted-foreground">Loading onboarding...</p>
      </div>
    </div>
  )
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">Loading...</p>
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  )
}

export const runtime = 'edge'
