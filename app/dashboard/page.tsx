'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'

export default function DashboardRedirectPage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  useEffect(() => {
    const resolveDashboard = async () => {
      if (loading) return

      if (!user) {
        router.replace('/signin')
        return
      }

      try {
        const adminResponse = await adminFetch('/api/admin/auth/check', user)
        if (adminResponse.ok) {
          router.replace('/dashboard/admin')
          return
        }
      } catch (error) {
        console.warn('Admin dashboard resolution failed:', error)
      }

      try {
        const userResponse = await fetch(`/api/users/${user.uid}`)
        if (userResponse.ok) {
          const userData = await userResponse.json()
          const type = userData.userType || userData.user_type
          const onboardingCompleted = userData.onboardingCompleted || userData.onboarding_completed

          if (userData.isActive === false || userData.is_active === false) {
            import('@/lib/firebase/config').then(({ auth }) => {
              if (auth) {
                import('firebase/auth').then(({ signOut }) => signOut(auth))
              }
            })
            router.replace('/signin?reason=deactivated')
            return
          }

          if (type === 'provider') {
            router.replace(onboardingCompleted ? '/dashboard/provider' : '/onboarding/provider')
            return
          }

          if (type === 'patient') {
            router.replace(onboardingCompleted ? '/dashboard/patient' : '/onboarding/patient')
            return
          }
        }
      } catch (error) {
        console.warn('User dashboard resolution failed:', error)
      }

      const storedType = typeof window !== 'undefined' ? localStorage.getItem('userType') : null
      if (storedType === 'admin') {
        router.replace('/dashboard/admin')
      } else if (storedType === 'provider') {
        router.replace('/dashboard/provider')
      } else {
        router.replace('/dashboard/patient')
      }
    }

    resolveDashboard()
  }, [loading, router, user])

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
        <p className="text-sm text-muted-foreground">Opening your dashboard...</p>
      </div>
    </div>
  )
}
