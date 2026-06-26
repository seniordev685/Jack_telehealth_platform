'use client'

import { memo, useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Calendar, Video, MessageSquare, Clock } from 'lucide-react'
import { useDashboardData } from '@/lib/contexts/dashboard-data'
import { Loader2 } from 'lucide-react'

const PatientOverviewComponent = () => {
  const { stats, loading } = useDashboardData()

  const statCards = useMemo(
    () => [
      {
        label: 'Upcoming Sessions',
        value: loading ? '...' : stats.upcomingSessions.toString(),
        icon: Calendar,
        color: 'text-primary',
        bgColor: 'bg-primary/10',
      },
      {
        label: 'Total Sessions',
        value: loading ? '...' : stats.totalSessions.toString(),
        icon: Video,
        color: 'text-accent',
        bgColor: 'bg-accent/10',
      },
      {
        label: 'Unread Messages',
        value: loading ? '...' : stats.unreadMessages.toString(),
        icon: MessageSquare,
        color: 'text-chart-4',
        bgColor: 'bg-chart-4/10',
      },
      {
        label: 'Next Session',
        value: loading ? '...' : stats.nextSessionTime || 'None',
        icon: Clock,
        color: 'text-chart-3',
        bgColor: 'bg-chart-3/10',
      },
    ],
    [stats, loading]
  )

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {statCards.map(stat => (
        <Card key={stat.label}>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <p className="text-2xl font-bold text-foreground mt-1">
                  {loading && stat.value === '...' ? (
                    <Loader2 className="h-6 w-6 animate-spin inline" />
                  ) : (
                    stat.value
                  )}
                </p>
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

export const PatientOverview = memo(PatientOverviewComponent)
