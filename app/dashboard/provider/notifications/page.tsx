'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Bell,
  Calendar,
  FileText,
  DollarSign,
  MessageSquare,
  AlertCircle,
  CheckCircle,
  Clock,
  Trash2,
  CheckCheck,
} from 'lucide-react'
import { format } from 'date-fns'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

interface Notification {
  id: string
  type: string
  title: string
  message: string
  time: string
  timestamp: Date
  read: boolean
  urgent?: boolean
  icon: typeof Bell
}

const typeColors: Record<string, string> = {
  appointment: 'bg-blue-100 text-blue-700',
  note: 'bg-amber-100 text-amber-700',
  payment: 'bg-green-100 text-green-700',
  message: 'bg-purple-100 text-purple-700',
  system: 'bg-gray-100 text-gray-700',
}

const iconMap: Record<string, typeof Bell> = {
  appointment: Calendar,
  note: FileText,
  payment: DollarSign,
  message: MessageSquare,
  system: AlertCircle,
}

interface NotificationSettings {
  email: boolean
  sms: boolean
  appointmentReminders: boolean
  noteReminders: boolean
  paymentNotifications: boolean
  marketingUpdates: boolean
}

export default function NotificationsPage() {
  const { user } = useAuth()
  const [notificationList, setNotificationList] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('all')
  const [settings, setSettings] = useState<NotificationSettings>({
    email: true,
    sms: false,
    appointmentReminders: true,
    noteReminders: true,
    paymentNotifications: true,
    marketingUpdates: false,
  })
  const [savingSettings, setSavingSettings] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    const fetchNotifications = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const notificationsResponse = await fetch(
          `/api/provider/notifications?providerId=${user.uid}`
        )
        if (!notificationsResponse.ok) {
          throw new Error('Failed to fetch notifications')
        }

        const notificationsData = await notificationsResponse.json()
        interface NotificationData {
          id: string
          type: string
          title: string
          message: string
          read: boolean
          createdAt: string | Date
          time?: string
          timestamp?: string | Date
          urgent?: boolean
          actionUrl?: string
        }
        const notifications: Notification[] = notificationsData.notifications.map(
          (n: NotificationData) => ({
            id: n.id,
            type: n.type,
            title: n.title,
            message: n.message,
            time: n.time || format(new Date(n.createdAt), 'h:mm a'),
            timestamp: n.timestamp ? new Date(n.timestamp) : new Date(n.createdAt),
            read: n.read,
            urgent: n.urgent || false,
            icon: iconMap[n.type] || AlertCircle,
          })
        )

        setNotificationList(notifications)

        try {
          const settingsResponse = await fetch(
            `/api/provider/notification-settings?providerId=${user.uid}`
          )
          if (settingsResponse.ok) {
            const settingsData = await settingsResponse.json()
            if (settingsData.settings) {
              setSettings(settingsData.settings)
            }
          }
        } catch (error) {
          console.warn('Could not fetch notification settings:', error)
        }
      } catch (error) {
        console.error('Error fetching notifications:', error)
        const errorMessage = error instanceof Error ? error.message : 'Failed to load notifications'
        setError(errorMessage)
        toast.error(errorMessage)
      } finally {
        setLoading(false)
      }
    }

    fetchNotifications()
  }, [user])

  const filteredNotifications = useMemo(() => {
    if (activeTab === 'all') return notificationList
    if (activeTab === 'unread') return notificationList.filter(n => !n.read)
    return notificationList
  }, [notificationList, activeTab])

  const unreadCount = notificationList.filter(n => !n.read).length

  const markAsRead = async (notificationId: string) => {
    if (!user?.uid) return

    setNotificationList(prev => prev.map(n => (n.id === notificationId ? { ...n, read: true } : n)))

    try {
      const response = await fetch(`/api/provider/notifications?providerId=${user.uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId }),
      })

      if (!response.ok) {
        throw new Error('Failed to mark notification as read')
      }
    } catch (error) {
      console.error('Error marking notification as read:', error)

      setNotificationList(prev =>
        prev.map(n => (n.id === notificationId ? { ...n, read: false } : n))
      )
      toast.error('Failed to mark notification as read')
    }
  }

  const markAllAsRead = async () => {
    if (!user?.uid) return

    setNotificationList(prev => prev.map(n => ({ ...n, read: true })))

    try {
      const response = await fetch(`/api/provider/notifications?providerId=${user.uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      })

      if (!response.ok) {
        throw new Error('Failed to mark all notifications as read')
      }

      setSuccess('All notifications marked as read')
      toast.success('All notifications marked as read')
    } catch (error) {
      console.error('Error marking all as read:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to mark all as read'
      setError(errorMessage)
      toast.error(errorMessage)
    }
  }

  const deleteNotification = async (notificationId: string) => {
    if (!user?.uid) return

    const notificationToDelete = notificationList.find(n => n.id === notificationId)
    setNotificationList(prev => prev.filter(n => n.id !== notificationId))

    try {
      const response = await fetch(
        `/api/provider/notifications?providerId=${user.uid}&notificationId=${notificationId}`,
        {
          method: 'DELETE',
        }
      )

      if (!response.ok) {
        throw new Error('Failed to delete notification')
      }
    } catch (error) {
      console.error('Error deleting notification:', error)

      if (notificationToDelete) {
        setNotificationList(prev =>
          [...prev, notificationToDelete].sort(
            (a, b) => b.timestamp.getTime() - a.timestamp.getTime()
          )
        )
      }
      const errorMessage = error instanceof Error ? error.message : 'Failed to delete notification'
      setError(errorMessage)
      toast.error(errorMessage)
    }
  }

  const handleSaveSettings = async () => {
    if (!user?.uid) return

    setSavingSettings(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/provider/notification-settings?providerId=${user.uid}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save notification settings')
      }

      setSuccess('Notification settings saved!')
      toast.success('Notification settings saved!')
    } catch (error) {
      console.error('Error saving settings:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to save settings'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSavingSettings(false)
    }
  }

  if (loading) {
    return <LoadingSpinner message="Loading notifications..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Notifications</h1>
          <p className="text-muted-foreground">Stay updated with your practice activities.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={markAllAsRead} disabled={unreadCount === 0}>
            <CheckCheck className="mr-2 h-4 w-4" />
            Mark All Read
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <CheckCircle className="h-4 w-4" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <Bell className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{unreadCount}</p>
                <p className="text-sm text-muted-foreground">Unread</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                <Calendar className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {notificationList.filter(n => n.type === 'appointment').length}
                </p>
                <p className="text-sm text-muted-foreground">Appointments</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <FileText className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {notificationList.filter(n => n.type === 'note').length}
                </p>
                <p className="text-sm text-muted-foreground">Note Reminders</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <DollarSign className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {notificationList.filter(n => n.type === 'payment').length}
                </p>
                <p className="text-sm text-muted-foreground">Payments</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread" className="relative">
            Unread
            {unreadCount > 0 && (
              <span className="ml-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                {unreadCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <Card>
            <CardHeader>
              <CardTitle>All Notifications</CardTitle>
              <CardDescription>Your recent notifications and alerts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredNotifications.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Bell className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No notifications</p>
                </div>
              ) : (
                filteredNotifications.map(notification => {
                  const Icon = notification.icon
                  return (
                    <div
                      key={notification.id}
                      className={`flex items-start gap-4 rounded-lg border p-4 transition-colors hover:bg-muted/50 ${
                        !notification.read ? 'bg-primary/5 border-primary/20' : ''
                      }`}
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${typeColors[notification.type]}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p
                            className={`font-medium ${!notification.read ? 'text-foreground' : 'text-muted-foreground'}`}
                          >
                            {notification.title}
                          </p>
                          {!notification.read && (
                            <span className="flex h-2 w-2 rounded-full bg-primary" />
                          )}
                          {notification.urgent && (
                            <Badge variant="destructive" className="text-xs">
                              Urgent
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          {notification.message}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {notification.time}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {!notification.read && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => markAsRead(notification.id)}
                          >
                            <CheckCircle className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteNotification(notification.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="unread">
          <Card>
            <CardHeader>
              <CardTitle>Unread Notifications</CardTitle>
              <CardDescription>Notifications you haven&apos;t seen yet</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredNotifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
                    <CheckCircle className="h-8 w-8 text-muted-foreground" />
                  </div>
                  <p className="mt-4 text-lg font-medium">All caught up!</p>
                  <p className="text-sm text-muted-foreground">You have no unread notifications</p>
                </div>
              ) : (
                filteredNotifications.map(notification => {
                  const Icon = notification.icon
                  return (
                    <div
                      key={notification.id}
                      className="flex items-start gap-4 rounded-lg border bg-primary/5 border-primary/20 p-4 transition-colors hover:bg-muted/50"
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${typeColors[notification.type]}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium">{notification.title}</p>
                          <span className="flex h-2 w-2 rounded-full bg-primary" />
                          {notification.urgent && (
                            <Badge variant="destructive" className="text-xs">
                              Urgent
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          {notification.message}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {notification.time}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => markAsRead(notification.id)}
                      >
                        <CheckCircle className="h-4 w-4" />
                      </Button>
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings">
          <Card>
            <CardHeader>
              <CardTitle>Notification Settings</CardTitle>
              <CardDescription>Configure how you receive notifications</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Email Notifications</Label>
                  <p className="text-sm text-muted-foreground">Receive notifications via email</p>
                </div>
                <Switch
                  checked={settings.email}
                  onCheckedChange={checked => setSettings({ ...settings, email: checked })}
                />
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>SMS Notifications</Label>
                  <p className="text-sm text-muted-foreground">Receive urgent alerts via text</p>
                </div>
                <Switch
                  checked={settings.sms}
                  onCheckedChange={checked => setSettings({ ...settings, sms: checked })}
                />
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Appointment Reminders</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about upcoming sessions
                  </p>
                </div>
                <Switch
                  checked={settings.appointmentReminders}
                  onCheckedChange={checked =>
                    setSettings({ ...settings, appointmentReminders: checked })
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Note Reminders</Label>
                  <p className="text-sm text-muted-foreground">
                    Remind me to complete session notes
                  </p>
                </div>
                <Switch
                  checked={settings.noteReminders}
                  onCheckedChange={checked => setSettings({ ...settings, noteReminders: checked })}
                />
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Payment Notifications</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about payments and payouts
                  </p>
                </div>
                <Switch
                  checked={settings.paymentNotifications}
                  onCheckedChange={checked =>
                    setSettings({ ...settings, paymentNotifications: checked })
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Marketing Updates</Label>
                  <p className="text-sm text-muted-foreground">Receive tips and platform updates</p>
                </div>
                <Switch
                  checked={settings.marketingUpdates}
                  onCheckedChange={checked =>
                    setSettings({ ...settings, marketingUpdates: checked })
                  }
                />
              </div>
              <div className="pt-4 border-t">
                <Button onClick={handleSaveSettings} disabled={savingSettings}>
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
