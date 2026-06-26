'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Activity, Users, FileText, CreditCard, AlertCircle, Loader2 } from 'lucide-react'

const ACTIVITY_PAGE_SIZE_OPTIONS = ['5', '10', '25']

interface AdminOverviewActivityItem {
  log_id: string
  action_type: string
  resource_type: string
  created_at: string
}

interface AdminOverviewStats {
  patients: {
    total: number
  }
  providers: {
    total: number
  }
  appointments: {
    completed: number
    cancelledOrNoShow: number
  }
  financials: {
    platformFeeRevenue: number
  }
  operations?: {
    signupsLast30Days?: number
    providersMissingStripe?: number
  }
  paymentFlows?: {
    failedCharges?: number
  }
  healthSummary?: {
    apiStatus?: string
    livekitStatus?: string
    stripeStatus?: string
    activeAlerts?: number
  }
  recentActivity?: AdminOverviewActivityItem[]
  recentActivityPagination?: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export default function AdminDashboardPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState<AdminOverviewStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [activityPage, setActivityPage] = useState(1)
  const [activityPageSize, setActivityPageSize] = useState(5)

  useEffect(() => {
    if (!user) return

    const fetchStats = async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams({
          activityPage: String(activityPage),
          activityPageSize: String(activityPageSize),
        })
        const res = await adminFetch(`/api/admin/stats?${params.toString()}`, user)
        if (res.ok) {
          const data = await res.json()
          setStats(data)
        }
      } catch (error) {
        console.error('Failed to fetch stats:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [user, activityPage, activityPageSize])

  if (loading && !stats) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading dashboard stats...</p>
        </div>
      </div>
    )
  }

  if (!stats) {
    return (
      <div className="rounded-lg border bg-card p-8 text-center shadow-sm">
        <h3 className="text-lg font-medium text-destructive">Failed to load statistics</h3>
        <p className="mt-2 text-sm text-muted-foreground">Please try refreshing the page.</p>
      </div>
    )
  }

  const recentActivityPagination = stats.recentActivityPagination || {
    page: 1,
    pageSize: activityPageSize,
    total: 0,
    totalPages: 1,
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Platform Overview</h1>
        <p className="text-muted-foreground">
          Monitor key metrics and system health for The Fortress.
        </p>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Refreshing overview...
        </div>
      )}

      <div className="relative overflow-hidden rounded-lg">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing platform metrics...
            </div>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Patients Stat */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Patients</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.patients.total}</div>
              <p className="text-xs text-muted-foreground">All registered patient accounts</p>
            </CardContent>
          </Card>

          {/* Providers Stat */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Providers</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.providers.total}</div>
              <p className="text-xs text-muted-foreground">All registered provider accounts</p>
            </CardContent>
          </Card>

          {/* Appointments Stat */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Sessions</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.appointments.completed}</div>
              <p className="text-xs text-muted-foreground">Completed all-time</p>
            </CardContent>
          </Card>

          {/* Financial Stat */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Platform Revenue</CardTitle>
              <CreditCard className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                $
                {stats.financials.platformFeeRevenue.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                })}
              </div>
              <p className="text-xs text-muted-foreground">Estimated lifetime earnings</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-lg">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing operational signals...
            </div>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Sign-ups (30d)</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.operations?.signupsLast30Days ?? 0}</div>
              <p className="text-xs text-muted-foreground">New users in last 30 days</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Providers Missing Stripe</CardTitle>
              <CreditCard className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">
                {stats.operations?.providersMissingStripe ?? 0}
              </div>
              <p className="text-xs text-muted-foreground">Needs Stripe Connect onboarding</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Failed Charges</CardTitle>
              <CreditCard className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {stats.paymentFlows?.failedCharges ?? 0}
              </div>
              <p className="text-xs text-muted-foreground">Requires admin intervention</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Cancelled / No-show</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">
                {stats.appointments?.cancelledOrNoShow ?? 0}
              </div>
              <p className="text-xs text-muted-foreground">Sessions not completed</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-lg">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing health and activity...
            </div>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {/* Quick Actions or More Detailed Info can go here */}
          <Card className="col-span-1">
            <CardHeader>
              <CardTitle>System Health</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">API Status</span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      stats.healthSummary?.apiStatus === 'healthy'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    {stats.healthSummary?.apiStatus === 'healthy' ? 'Operational' : 'Degraded'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">LiveKit Video</span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      stats.healthSummary?.livekitStatus === 'healthy'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    {stats.healthSummary?.livekitStatus === 'healthy' ? 'Operational' : 'Degraded'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Stripe Payments</span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      stats.healthSummary?.stripeStatus === 'healthy'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    {stats.healthSummary?.stripeStatus === 'healthy' ? 'Operational' : 'Degraded'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Active Alerts</span>
                  <span className="text-sm font-semibold">
                    {stats.healthSummary?.activeAlerts ?? 0}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="col-span-1">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle>Recent Activity</CardTitle>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Rows</span>
                  <Select
                    value={String(activityPageSize)}
                    disabled={loading}
                    onValueChange={value => {
                      setActivityPageSize(Number(value))
                      setActivityPage(1)
                    }}
                  >
                    <SelectTrigger size="sm" className="w-20">
                      <SelectValue placeholder="5" />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTIVITY_PAGE_SIZE_OPTIONS.map(option => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {stats.recentActivity?.length ? (
                <div className="space-y-4">
                  {stats.recentActivity.map(activity => (
                    <div key={activity.log_id} className="border-b pb-3 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium capitalize">
                          {activity.action_type.toLowerCase()}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {new Date(activity.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Resource: {activity.resource_type}
                      </p>
                    </div>
                  ))}
                  <div className="flex flex-col gap-3 border-t pt-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      Activity page {recentActivityPagination.page} of{' '}
                      {recentActivityPagination.totalPages} ({recentActivityPagination.total} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={loading || recentActivityPagination.page <= 1}
                        onClick={() => setActivityPage(current => Math.max(current - 1, 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          loading ||
                          recentActivityPagination.page >= recentActivityPagination.totalPages
                        }
                        onClick={() =>
                          setActivityPage(current =>
                            Math.min(current + 1, recentActivityPagination.totalPages)
                          )
                        }
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <AlertCircle className="h-4 w-4" />
                  No recent admin activity yet.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
