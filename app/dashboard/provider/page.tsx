'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { ProviderOverview } from '@/components/dashboard/provider/provider-overview'
import { TodaySchedule } from '@/components/dashboard/provider/today-schedule'
import { ActionRequired } from '@/components/dashboard/provider/action-required'
import { EarningsCard } from '@/components/dashboard/provider/earnings-card'
import { NoteHygieneTracker } from '@/components/dashboard/provider/note-hygiene-tracker'
import { NextSessionCard } from '@/components/dashboard/next-session-card'
import { RiskFlagsPanel } from '@/components/dashboard/provider/risk-flags-panel'
// import { Loader2 } from 'lucide-react'
import { db } from '@/lib/firebase/config'
import { doc, getDoc } from 'firebase/firestore'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

interface Appointment {
  id: number | string
  appointmentId: string
  scheduledAt: Date | string
  duration?: number
  status: string
  patient?: {
    name?: string
    avatarUrl?: string
  }
}

interface Session {
  id: number | string
  appointmentId: string
  scheduledAt: Date | string
  duration?: number
  status: string
  patient?: {
    name?: string
    displayName?: string
    avatarUrl?: string
  }
}

export default function ProviderDashboardPage() {
  const { user, loading: authLoading } = useAuth()

  const [userName, setUserName] = useState(
    user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Dr. Chen'
  )
  const [nextSession, setNextSession] = useState<{
    id: string
    appointmentId: string
    scheduledAt: Date
    durationMinutes: number
    status: string
    patient: {
      displayName: string
      avatarUrl?: string
    }
  } | null>(null)
  const [nextSessionLoading, setNextSessionLoading] = useState(true)

  useEffect(() => {
    if (!user?.uid || !db) {
      return
    }

    const fetchUserName = async () => {
      try {
        const timeout = 200
        if (!db) return

        const userDoc = await Promise.race([
          getDoc(doc(db, 'users', user.uid)),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Timeout')), timeout)
          ),
        ]).catch(() => null)

        if (userDoc?.exists()) {
          const userData = userDoc.data()
          const name =
            userData.displayName ||
            userData.firstName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Dr. Chen'
          setUserName(name)
        } else {
          setUserName(user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Dr. Chen')
        }
      } catch (_error) {}
    }

    if (!authLoading && user) {
      fetchUserName()
    }
  }, [user, authLoading])

  // Fetch next session
  useEffect(() => {
    if (!user?.uid) {
      setNextSessionLoading(false)
      return
    }

    const fetchNextSession = async () => {
      try {
        // Fetch both dashboard data and sessions to get the next upcoming session
        const [dashboardResponse, sessionsResponse] = await Promise.all([
          fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`),
          fetch(`/api/provider/sessions?providerId=${encodeURIComponent(user.uid)}`),
        ])

        const dashboardData = await dashboardResponse.json()
        const sessionsData = await sessionsResponse.json()

        const now = new Date()
        let nextSessionData = null

        // First, check today's schedule
        if (dashboardData.todaySchedule && dashboardData.todaySchedule.length > 0) {
          const joinableStatuses = new Set(['active', 'in_progress', 'in-progress', 'upcoming'])
          const upcoming = dashboardData.todaySchedule
            .filter((apt: Appointment) => {
              const scheduled = new Date(apt.scheduledAt)
              const duration = apt.duration || 50
              const sessionExpiry = new Date(scheduled.getTime() + duration * 60 * 1000)
              return (
                now <= sessionExpiry &&
                (apt.status === 'booked' ||
                  apt.status === 'scheduled' ||
                  apt.status === 'active' ||
                  apt.status === 'in_progress' ||
                  apt.status === 'in-progress' ||
                  apt.status === 'upcoming')
              )
            })
            .sort((a: Appointment, b: Appointment) => {
              // Joinable/in-progress sessions come first
              const aJoinable = joinableStatuses.has(a.status) ? 0 : 1
              const bJoinable = joinableStatuses.has(b.status) ? 0 : 1
              if (aJoinable !== bJoinable) return aJoinable - bJoinable
              return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
            })

          if (upcoming.length > 0) {
            const session = upcoming[0]
            nextSessionData = {
              id: String(session.id),
              appointmentId: session.appointmentId,
              scheduledAt: new Date(session.scheduledAt),
              durationMinutes: session.duration || 50,
              status: session.status,
              patient: {
                displayName: session.patient?.name || 'Patient',
                avatarUrl: session.patient?.avatarUrl,
              },
            }
          }
        }

        // If no session found in today's schedule, check upcoming sessions from sessions API
        if (!nextSessionData && sessionsData.sessions && sessionsData.sessions.length > 0) {
          const joinableStatuses = new Set(['active', 'in_progress', 'in-progress', 'upcoming'])
          const upcoming = sessionsData.sessions
            .filter((session: Session) => {
              const scheduled = new Date(session.scheduledAt)
              const duration = session.duration || 50
              const sessionExpiry = new Date(scheduled.getTime() + duration * 60 * 1000)
              return (
                now <= sessionExpiry &&
                (session.status === 'booked' ||
                  session.status === 'scheduled' ||
                  session.status === 'active' ||
                  session.status === 'in_progress' ||
                  session.status === 'in-progress' ||
                  session.status === 'upcoming')
              )
            })
            .sort((a: Session, b: Session) => {
              // Joinable/in-progress sessions come first
              const aJoinable = joinableStatuses.has(a.status) ? 0 : 1
              const bJoinable = joinableStatuses.has(b.status) ? 0 : 1
              if (aJoinable !== bJoinable) return aJoinable - bJoinable
              return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
            })

          if (upcoming.length > 0) {
            const session = upcoming[0]
            nextSessionData = {
              id: String(session.id),
              appointmentId: session.appointmentId,
              scheduledAt: new Date(session.scheduledAt),
              durationMinutes: session.duration || 50,
              status: session.status,
              patient: {
                displayName: session.patient?.displayName || session.patient?.name || 'Patient',
                avatarUrl: session.patient?.avatarUrl,
              },
            }
          }
        }

        setNextSession(nextSessionData)
      } catch (error) {
        console.error('Error fetching next session:', error)
        setNextSession(null)
      } finally {
        setNextSessionLoading(false)
      }
    }

    fetchNextSession()
  }, [user])

  const displayName = useMemo(() => userName, [userName])

  if (authLoading) {
    return <LoadingSpinner message="Loading dashboard..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Welcome back, {displayName}</h1>
        <p className="text-muted-foreground">Here&apos;s your practice overview for today.</p>
      </div>

      {/* Next Session Card - Prominent at top */}
      <NextSessionCard
        session={nextSession}
        loading={nextSessionLoading}
        userRole="provider"
        userId={user?.uid}
      />

      {/* Risk flags — shown prominently if any unreviewed flags exist */}
      <RiskFlagsPanel />

      <ProviderOverview />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <TodaySchedule />
          <ActionRequired />
        </div>
        <div className="space-y-6">
          <EarningsCard />
          <NoteHygieneTracker />
        </div>
      </div>
    </div>
  )
}
