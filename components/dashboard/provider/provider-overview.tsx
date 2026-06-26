'use client'

import { useState, useEffect, useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Calendar, Video, FileText, DollarSign } from 'lucide-react'
import { useAuth } from '@/lib/auth/context'

export function ProviderOverview() {
  const { user } = useAuth()
  const [stats, setStats] = useState({
    todaySessions: 0,
    completedToday: 0,
    weekSessions: 0,
    pendingNotes: 0,
    pendingPayout: 0,
    nextPayoutDate: '',
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    const fetchStats = async () => {
      try {
        const response = await fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`)
        const data = await response.json()

        if (data._error) {
          console.error('Provider dashboard API returned error:', data._error)
          setLoading(false)
          return
        }

        if (data.stats) {
          setStats(data.stats)
        }
      } catch (error) {
        console.error('Error fetching provider dashboard stats:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [user])

  const statsData = useMemo(
    () => [
      {
        label: "Today's Sessions",
        value: stats.todaySessions.toString(),
        subtext: `${stats.completedToday} completed`,
        icon: Calendar,
        color: 'text-primary',
        bgColor: 'bg-primary/10',
      },
      {
        label: 'This Week',
        value: stats.weekSessions.toString(),
        subtext: 'sessions booked',
        icon: Video,
        color: 'text-accent',
        bgColor: 'bg-accent/10',
      },
      {
        label: 'Pending Notes',
        value: stats.pendingNotes.toString(),
        subtext: 'need completion',
        icon: FileText,
        color: 'text-chart-4',
        bgColor: 'bg-chart-4/10',
      },
      {
        label: 'Pending Payout',
        value: `$${stats.pendingPayout.toLocaleString()}`,
        subtext: `next: ${stats.nextPayoutDate}`,
        icon: DollarSign,
        color: 'text-chart-3',
        bgColor: 'bg-chart-3/10',
      },
    ],
    [stats]
  )

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map(i => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="animate-pulse">
                <div className="h-4 bg-muted rounded w-24 mb-2"></div>
                <div className="h-8 bg-muted rounded w-16 mb-2"></div>
                <div className="h-3 bg-muted rounded w-32"></div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {statsData.map(stat => (
        <Card key={stat.label}>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <p className="text-2xl font-bold text-foreground mt-1">{stat.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{stat.subtext}</p>
              </div>
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-full ${stat.bgColor}`}
              >
                <stat.icon className={`h-6 w-6 ${stat.color}`} />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
