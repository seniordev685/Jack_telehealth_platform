'use client'

import type React from 'react'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { PatientSidebar } from '@/components/dashboard/patient/patient-sidebar'
import { DashboardHeader } from '@/components/dashboard/dashboard-header'
import { DashboardDataProvider } from '@/lib/contexts/dashboard-data'
import { NotificationsProvider } from '@/lib/contexts/notifications-context'

export default function PatientDashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const _pathname = usePathname()
  const [userType, setUserType] = useState<'patient' | 'provider' | null>(null)
  const [checkingUserType, setCheckingUserType] = useState(true)

  // Don't hide sidebar on any patient pages - always show navigation
  const isVideoCallPage = false

  useEffect(() => {
    const checkUserType = async () => {
      // Wait for auth to finish loading before checking
      if (loading) {
        return
      }

      if (!user) {
        router.push('/signin')
        return
      }

      try {
        const response = await fetch(`/api/users/${user.uid}`)
        if (response.ok) {
          const userData = await response.json()
          const type = userData.userType || userData.user_type
          const onboardingCompleted = userData.onboardingCompleted || userData.onboarding_completed

          if (userData.isActive === false || userData.is_active === false) {
            import('@/lib/firebase/config').then(({ auth }) => {
              if (auth) {
                import('firebase/auth').then(({ signOut }) => signOut(auth))
              }
            })
            router.push('/signin?reason=deactivated')
            return
          }

          if (type === 'provider') {
            router.push('/dashboard/provider')
            return
          } else if (type === 'patient') {
            if (!onboardingCompleted) {
              router.push('/onboarding/patient')
              return
            }
            setUserType('patient')
            setCheckingUserType(false)
          } else {
            router.push('/signin')
          }
        } else {
          if (typeof window !== 'undefined') {
            const storedType = localStorage.getItem('userType')
            const storedUid = localStorage.getItem('userUid')
            const onboardingCompleted = localStorage.getItem('onboardingCompleted')

            if (storedType === 'patient' && storedUid === user.uid) {
              if (onboardingCompleted !== 'true') {
                router.push('/onboarding/patient')
                return
              }
              setUserType('patient')
              setCheckingUserType(false)
            } else if (storedType === 'provider' && storedUid === user.uid) {
              router.push('/dashboard/provider')
              return
            } else {
              router.push('/signin')
            }
          }
        }
      } catch (_error) {
        router.push('/signin')
      }
    }

    checkUserType()
  }, [user, loading, router])

  if (loading || checkingUserType) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (!user || userType !== 'patient') {
    return null
  }

  return (
    <DashboardDataProvider>
      <NotificationsProvider>
        <div className={`min-h-screen bg-secondary/30 ${isVideoCallPage ? 'overflow-hidden' : ''}`}>
          <div className={isVideoCallPage ? 'hidden' : ''}>
            <PatientSidebar />
          </div>
          <div className={isVideoCallPage ? '' : 'lg:pl-64'}>
            <div className={isVideoCallPage ? 'hidden' : ''}>
              <DashboardHeader userType="patient" />
            </div>
            <main className={isVideoCallPage ? '' : 'p-4 lg:p-6'}>{children}</main>
          </div>
        </div>
      </NotificationsProvider>
    </DashboardDataProvider>
  )
}
