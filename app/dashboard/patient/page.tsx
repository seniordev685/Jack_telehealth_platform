'use client'

import { useMemo, useEffect } from 'react'
import { PatientOverview } from '@/components/dashboard/patient/patient-overview'
import { UpcomingSessions } from '@/components/dashboard/patient/upcoming-sessions'
import { QuickActions } from '@/components/dashboard/patient/quick-actions'
import { RecentMessages } from '@/components/dashboard/patient/recent-messages'
import { BillingOverview } from '@/components/dashboard/patient/billing-overview'
import { NextSessionCard } from '@/components/dashboard/next-session-card'
import { useAuth } from '@/lib/auth/context'
import { useDashboardData } from '@/lib/contexts/dashboard-data'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

export default function PatientDashboardPage() {
  const { user, loading: authLoading } = useAuth()
  const { upcomingSessions, loading, refresh } = useDashboardData()

  // Refresh dashboard data when page becomes visible or user returns to it
  useEffect(() => {
    // Refresh immediately when component mounts
    refresh()

    // Also refresh when page becomes visible (e.g., after user returns from session)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [refresh])

  const displayName = user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'There'

  const nextSession = useMemo(() => {
    if (!upcomingSessions || upcomingSessions.length === 0) return null

    // Filter out expired sessions - find the next session that hasn't ended yet
    const now = new Date()
    const upcomingOnly = upcomingSessions.filter(session => {
      const scheduledAt =
        session.scheduledAt instanceof Date ? session.scheduledAt : new Date(session.scheduledAt)
      const duration = session.duration || 50
      const sessionExpiry = new Date(scheduledAt.getTime() + duration * 60 * 1000)
      // Only include sessions that haven't expired yet and are joinable
      return (
        now < sessionExpiry &&
        (session.status === 'booked' ||
          session.status === 'active' ||
          session.status === 'in-progress' ||
          session.status === 'in_progress')
      )
    })

    // If no upcoming sessions, return null (NextSessionCard won't render)
    if (upcomingOnly.length === 0) return null

    // Get the earliest upcoming session
    const session = upcomingOnly[0]
    return {
      id: session.id,
      appointmentId: session.appointmentId,
      scheduledAt:
        session.scheduledAt instanceof Date ? session.scheduledAt : new Date(session.scheduledAt),
      durationMinutes: session.duration || 50,
      status: session.status,
      paymentStatus: session.paymentStatus,
      endedAt: session.endedAt,
      provider: {
        displayName: session.provider?.displayName || 'Provider',
        avatarUrl: session.provider?.avatarUrl,
      },
    }
  }, [upcomingSessions])

  if (authLoading) {
    return <LoadingSpinner message="Loading dashboard..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Welcome back, {displayName}</h1>
        <p className="text-muted-foreground">
          Here&apos;s what&apos;s happening with your care journey.
        </p>
      </div>

      {/* Next Session Card - Prominent at top */}
      <NextSessionCard
        session={nextSession}
        loading={loading}
        userRole="patient"
        userId={user?.uid}
      />

      <PatientOverview />

      <div className="flex flex-col lg:grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6 order-2 lg:order-1 w-full">
          <UpcomingSessions />
          <RecentMessages />
        </div>
        <div className="space-y-6 order-1 lg:order-2 w-full">
          <QuickActions />
          <BillingOverview />
        </div>
      </div>
    </div>
  )
}
