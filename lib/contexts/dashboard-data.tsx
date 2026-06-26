'use client'

import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react'
import { useAuth } from '@/lib/auth/context'

interface DashboardData {
  stats: {
    upcomingSessions: number
    totalSessions: number
    unreadMessages: number
    nextSessionTime: string | null
  }
  upcomingSessions: Array<{
    id: string
    appointmentId: string
    provider: {
      displayName: string
      avatarUrl?: string
    }
    scheduledAt: Date
    duration: number
    status: string
    paymentStatus?: string
    endedAt?: string | null
  }>
  recentMessages: Array<{
    id: string
    from: string
    avatar?: string
    preview: string
    time: string
    unread: boolean
  }>
  billing: {
    nextPayment: {
      amount: number
      dueDate: string
    } | null
    recentTransactions: Array<{
      id: string
      description: string
      amount: number
      date: string
    }>
  }
  loading: boolean
  refresh: () => void
}

// Empty initial data - will be replaced with real data from database
const getEmptyData = (): Omit<DashboardData, 'refresh'> => ({
  stats: {
    upcomingSessions: 0,
    totalSessions: 0,
    unreadMessages: 0,
    nextSessionTime: null,
  },
  upcomingSessions: [],
  recentMessages: [],
  billing: {
    nextPayment: null,
    recentTransactions: [],
  },
  loading: true,
})

const DashboardDataContext = createContext<DashboardData>({
  ...getEmptyData(),
  refresh: () => {},
})

export function useDashboardData() {
  return useContext(DashboardDataContext)
}

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // Start with empty data and loading state - will be replaced with real data from database
  const [data, setData] = useState<Omit<DashboardData, 'refresh'>>(() => getEmptyData())

  const loadDashboardData = useCallback(async () => {
    if (!user?.uid) {
      // If no user, set empty data
      setData(getEmptyData())
      return
    }

    // Set loading state
    setData(prev => ({ ...prev, loading: true }))

    try {
      const res = await fetch(`/api/dashboard/patient?uid=${encodeURIComponent(user.uid)}`, {
        credentials: 'include',
      })

      if (!res.ok) {
        console.error('Failed to fetch dashboard data:', res.status, res.statusText)
        setData(prev => ({ ...prev, loading: false }))
        return
      }

      const json = await res.json()

      // Check if there was an error in the response
      if (json._error) {
        // Log as warning instead of error to prevent error overlay
        console.warn('Dashboard API returned error:', json._error)
        // Still use the data if available, even if there was an error
      }

      const normalizedUpcoming = Array.isArray(json.upcomingSessions)
        ? json.upcomingSessions.map(
            (session: { id: string; scheduledAt: string | Date; [key: string]: unknown }) => ({
              ...session,
              // Ensure scheduledAt is always a Date instance for consumers
              scheduledAt: new Date(session.scheduledAt),
            })
          )
        : []

      // Always use data from API, even if empty
      setData({
        stats: json.stats || {
          upcomingSessions: 0,
          totalSessions: 0,
          unreadMessages: 0,
          nextSessionTime: null,
        },
        upcomingSessions: normalizedUpcoming,
        recentMessages: json.recentMessages || [],
        billing: json.billing || {
          nextPayment: null,
          recentTransactions: [],
        },
        loading: false,
      })
    } catch (error) {
      console.error('Error fetching dashboard data:', error)
      // On error, set empty data with loading false
      setData({
        ...getEmptyData(),
        loading: false,
      })
    }
  }, [user?.uid])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  const contextValue: DashboardData = {
    ...data,
    refresh: loadDashboardData,
  }

  return (
    <DashboardDataContext.Provider value={contextValue}>{children}</DashboardDataContext.Provider>
  )
}
