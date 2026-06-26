'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Server,
  Video,
  CreditCard,
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Bell,
} from 'lucide-react'

interface ActiveSession {
  id: number
  appointment_id: string
  provider_first: string
  provider_last: string
  patient_first: string
  patient_last: string
}

interface ActivityItem {
  log_id: string
  action_type: string
  resource_type: string
  created_at: string
}

interface AlertItem {
  code: string
  message: string
  severity: 'medium' | 'high'
}

interface AdminHealthData {
  systemMetrics: {
    api: { status: string; latency: number; uptime: string; errorsLastHour: number }
    livekit: {
      status: string
      droppedCallsRate: string
      activeRooms: number
      errorsLastHour: number
    }
    stripe: { status: string; failedCaptureRate: string; errorsLastHour: number }
  }
  activeSessions: ActiveSession[]
  recentActivity: ActivityItem[]
  recentActivityPagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  alerting?: {
    webhookConfigured: boolean
    activeAlerts: AlertItem[]
    alertTriggered: boolean
    alertDispatchError?: string | null
  }
  timestamp: string
}

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

const PAGE_SIZE_OPTIONS = ['10', '25', '50']

export default function AdminHealthPage() {
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const [data, setData] = useState<AdminHealthData | null>(null)
  const [loading, setLoading] = useState(true)
  const [activityPage, setActivityPage] = useState(
    parsePositiveInt(searchParams.get('activityPage'), 1)
  )
  const [activityPageSize, setActivityPageSize] = useState(
    parsePositiveInt(searchParams.get('activityPageSize'), 10)
  )
  const [dispatchingAlert, setDispatchingAlert] = useState(false)

  const replaceHealthUrl = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search)
    Object.entries(updates).forEach(([key, value]) => {
      if (!value) {
        params.delete(key)
      } else {
        params.set(key, value)
      }
    })

    const nextQuery = params.toString()
    const currentQuery = window.location.search.replace(/^\?/, '')
    if (nextQuery !== currentQuery) {
      const nextUrl = nextQuery
        ? `${window.location.pathname}?${nextQuery}`
        : window.location.pathname
      window.history.replaceState(null, '', nextUrl)
    }
  }

  useEffect(() => {
    if (!user) return

    const fetchHealth = async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams({
          activityPage: String(activityPage),
          activityPageSize: String(activityPageSize),
        })
        const res = await adminFetch(`/api/admin/health?${params.toString()}`, user)
        if (res.ok) {
          const json = await res.json()
          setData(json)
        }
      } catch (error) {
        console.error('Failed to fetch system health:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchHealth()

    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchHealth, 30000)
    return () => clearInterval(interval)
  }, [user, activityPage, activityPageSize])

  const handleDispatchAlert = async () => {
    if (!user) return
    setDispatchingAlert(true)
    try {
      const res = await adminFetch('/api/admin/health/alerts', user, { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Dispatch failed')
      if (json.alerting?.alertTriggered) {
        setData(prev => (prev ? { ...prev, alerting: json.alerting } : prev))
        toast.success('Alert dispatched successfully to webhook.')
      } else if (json.alerting?.alertDispatchError) {
        toast.error(`Dispatch error: ${json.alerting.alertDispatchError}`)
      } else {
        toast.info('No active alerts to dispatch, or cooldown is active.')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to dispatch alert'
      toast.error(message)
    } finally {
      setDispatchingAlert(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading system health metrics...</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="rounded-lg border bg-card p-8 text-center shadow-sm">
        <h3 className="text-lg font-medium text-destructive">Failed to load system health</h3>
      </div>
    )
  }

  const {
    systemMetrics,
    activeSessions,
    recentActivity,
    recentActivityPagination,
    alerting,
    timestamp,
  } = data
  const activeAlerts = alerting?.activeAlerts ?? []

  const StatusIcon = ({ status }: { status: string }) => {
    if (status === 'healthy') return <CheckCircle2 className="h-5 w-5 text-green-500" />
    if (status === 'degraded') return <AlertCircle className="h-5 w-5 text-yellow-500" />
    return <AlertCircle className="h-5 w-5 text-red-500" />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">System Health</h1>
          <p className="text-muted-foreground">Live infrastructure metrics and automated alerts.</p>
        </div>
        <div className="flex items-center gap-2">
          {loading && (
            <div className="mr-2 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing...
            </div>
          )}
          <span className="text-xs text-muted-foreground">Rows</span>
          <Select
            value={String(activityPageSize)}
            disabled={loading}
            onValueChange={value => {
              setActivityPageSize(Number(value))
              setActivityPage(1)
              replaceHealthUrl({
                activityPageSize: value,
                activityPage: '1',
              })
            }}
          >
            <SelectTrigger size="sm" className="w-20">
              <SelectValue placeholder="10" />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map(option => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
            <span className="w-2 h-2 rounded-full bg-green-500 mr-2 animate-pulse" />
            Live Updates
          </Badge>
          <span className="text-xs text-muted-foreground">
            Updated: {new Date(timestamp).toLocaleTimeString()}
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {/* Core API */}
        <Card
          className={`border-t-4 ${systemMetrics.api.status === 'healthy' ? 'border-t-green-500' : systemMetrics.api.status === 'degraded' ? 'border-t-yellow-500' : 'border-t-red-500'}`}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-lg font-medium">API Route Health</CardTitle>
            </div>
            <StatusIcon status={systemMetrics.api.status} />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Latency</span>
              <span className="font-medium">{systemMetrics.api.latency}ms</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Uptime</span>
              <span className="font-medium">{systemMetrics.api.uptime}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Errors (1hr)</span>
              <span className="font-medium">{systemMetrics.api.errorsLastHour}</span>
            </div>
          </CardContent>
        </Card>

        {/* LiveKit */}
        <Card
          className={`border-t-4 ${systemMetrics.livekit.status === 'healthy' ? 'border-t-green-500' : systemMetrics.livekit.status === 'degraded' ? 'border-t-yellow-500' : 'border-t-red-500'}`}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <Video className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-lg font-medium">LiveKit Video</CardTitle>
            </div>
            <StatusIcon status={systemMetrics.livekit.status} />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Active Rooms</span>
              <span className="font-medium">{systemMetrics.livekit.activeRooms}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Drop / Failure Rate</span>
              <span className="font-medium">{systemMetrics.livekit.droppedCallsRate}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Errors (1hr)</span>
              <span className="font-medium">{systemMetrics.livekit.errorsLastHour}</span>
            </div>
          </CardContent>
        </Card>

        {/* Stripe */}
        <Card
          className={`border-t-4 ${systemMetrics.stripe.status === 'healthy' ? 'border-t-green-500' : systemMetrics.stripe.status === 'degraded' ? 'border-t-yellow-500' : 'border-t-red-500'}`}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-lg font-medium">Stripe Payments</CardTitle>
            </div>
            <StatusIcon status={systemMetrics.stripe.status} />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Capture Failures</span>
              <span className="font-medium">{systemMetrics.stripe.failedCaptureRate}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Errors (1hr)</span>
              <span className="font-medium">{systemMetrics.stripe.errorsLastHour}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="relative overflow-hidden">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing alerting status...
            </div>
          </div>
        )}
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Automated Alerting Status</CardTitle>
          <Button
            size="sm"
            variant="outline"
            disabled={dispatchingAlert || loading || !alerting?.webhookConfigured}
            onClick={handleDispatchAlert}
          >
            {dispatchingAlert ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Bell className="mr-2 h-4 w-4" />
            )}
            Dispatch Alert Now
          </Button>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge
              variant="outline"
              className={
                alerting?.webhookConfigured
                  ? 'bg-green-50 text-green-700 border-green-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }
            >
              {alerting?.webhookConfigured ? 'Webhook Configured' : 'Webhook Not Configured'}
            </Badge>
            {alerting?.alertTriggered && (
              <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">
                Alert Triggered
              </Badge>
            )}
          </div>

          {activeAlerts.length > 0 ? (
            <div className="space-y-2">
              {activeAlerts.map(alert => (
                <div
                  key={alert.code}
                  className="rounded-md border border-red-200 bg-red-50 p-3 text-sm"
                >
                  <div className="font-semibold text-red-800">{alert.code}</div>
                  <div className="text-red-700">{alert.message}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active threshold alerts right now.</p>
          )}

          {alerting?.alertDispatchError && (
            <p className="mt-3 text-sm text-destructive">
              Alert dispatch error: {alerting.alertDispatchError}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Active Sessions */}
        <Card className="col-span-1 relative overflow-hidden">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Refreshing sessions...
              </div>
            </div>
          )}
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              Currently Active Therapy Sessions
            </CardTitle>
          </CardHeader>
          <CardContent>
            {activeSessions && activeSessions.length > 0 ? (
              <div className="space-y-4">
                {activeSessions.map(session => (
                  <div key={session.id} className="flex flex-col gap-1 border-b pb-3 last:border-0">
                    <div className="flex justify-between">
                      <span className="font-medium text-sm">
                        Session ID: {session.appointment_id}
                      </span>
                      <Badge
                        variant="outline"
                        className="text-green-600 bg-green-50 border-green-200"
                      >
                        Active
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground flex justify-between">
                      <span>
                        Provider: {session.provider_first} {session.provider_last}
                      </span>
                      <span>
                        Patient: {session.patient_first} {session.patient_last}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Activity className="h-8 w-8 text-muted-foreground mx-auto mb-3 opacity-20" />
                <p className="text-sm text-muted-foreground">No active sessions at the moment.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Audit Log / Alerts */}
        <Card className="col-span-1 relative overflow-hidden">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Refreshing audit log...
              </div>
            </div>
          )}
          <CardHeader>
            <CardTitle>Recent System Events (Audit Log)</CardTitle>
          </CardHeader>
          <CardContent>
            {recentActivity && recentActivity.length > 0 ? (
              <div className="space-y-4">
                {recentActivity.map(activity => (
                  <div
                    key={activity.log_id}
                    className="flex flex-col gap-1 border-b pb-3 last:border-0"
                  >
                    <div className="flex justify-between">
                      <span className="font-medium text-sm capitalize">
                        {activity.action_type.toLowerCase()}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(activity.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Resource:{' '}
                      <span className="uppercase text-foreground font-medium">
                        {activity.resource_type}
                      </span>
                    </div>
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
                      onClick={() => {
                        const nextPage = Math.max(recentActivityPagination.page - 1, 1)
                        setActivityPage(nextPage)
                        replaceHealthUrl({ activityPage: String(nextPage) })
                      }}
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
                      onClick={() => {
                        const nextPage = Math.min(
                          recentActivityPagination.page + 1,
                          recentActivityPagination.totalPages
                        )
                        setActivityPage(nextPage)
                        replaceHealthUrl({ activityPage: String(nextPage) })
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <p className="text-sm text-muted-foreground">No recent audit activity found.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
