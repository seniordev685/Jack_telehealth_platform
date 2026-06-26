'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { formatDistanceToNow } from 'date-fns'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Bell,
  Calendar,
  DollarSign,
  MessageSquare,
  AlertCircle,
  CheckCircle,
  Clock,
  Trash2,
  CheckCheck,
} from 'lucide-react'
// import { format, formatDistanceToNow } from 'date-fns'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { useNotificationsContext } from '@/lib/contexts/notifications-context'
import { deleteNotification } from '@/lib/firebase/notifications'

interface NotificationSettings {
  email: boolean
  sms: boolean
  newAppointments: boolean
  cancellations: boolean
  payments: boolean
}

const typeColors: Record<string, string> = {
  appointment: 'bg-blue-100 text-blue-700',
  appointment_reminder: 'bg-blue-100 text-blue-700',
  appointment_cancelled: 'bg-red-100 text-red-700',
  payment: 'bg-green-100 text-green-700',
  payment_failed: 'bg-red-100 text-red-700',
  message: 'bg-purple-100 text-purple-700',
  system: 'bg-gray-100 text-gray-700',
}

interface FirestoreTimestamp {
  toDate: () => Date
}

function isFirestoreTimestamp(
  value: Date | FirestoreTimestamp | unknown
): value is FirestoreTimestamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as FirestoreTimestamp).toDate === 'function'
  )
}

function toDate(timestamp: Date | FirestoreTimestamp | unknown): Date {
  if (timestamp instanceof Date) return timestamp
  if (isFirestoreTimestamp(timestamp)) return timestamp.toDate()
  return new Date()
}

const iconMap: Record<string, typeof Bell> = {
  appointment: Calendar,
  appointment_reminder: Calendar,
  appointment_cancelled: Calendar,
  payment: DollarSign,
  payment_failed: DollarSign,
  message: MessageSquare,
  system: AlertCircle,
}

export default function PatientNotificationsPage() {
  const { user } = useAuth()
  const {
    notifications: firestoreNotifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
  } = useNotificationsContext()
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('all')
  const [settings, setSettings] = useState<NotificationSettings>({
    email: true,
    sms: false,
    newAppointments: true,
    cancellations: true,
    payments: true,
  })
  const [savingSettings, setSavingSettings] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const notificationList = useMemo(() => {
    return firestoreNotifications.map(n => ({
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      time: formatDistanceToNow(toDate(n.createdAt), { addSuffix: true }),
      timestamp: toDate(n.createdAt),
      read: n.isRead,
      urgent: false,
      icon: iconMap[n.type] || AlertCircle,
      actionUrl: n.actionUrl,
    }))
  }, [firestoreNotifications])

  useEffect(() => {
    if (user?.uid) {
      setLoading(false)
    }
  }, [user?.uid])

  const filteredNotifications = useMemo(() => {
    if (activeTab === 'all') return notificationList
    if (activeTab === 'unread') return notificationList.filter(n => !n.read)
    return notificationList.filter(n => n.type === activeTab)
  }, [notificationList, activeTab])

  const handleMarkAsRead = async (notificationId: string) => {
    await markAsRead(notificationId)
  }

  const handleMarkAllAsRead = async () => {
    await markAllAsRead()
    setSuccess('All notifications marked as read')
    toast.success('All notifications marked as read')
    setTimeout(() => setSuccess(null), 3000)
  }

  const handleDelete = async (notificationId: string) => {
    if (!user?.uid) return

    try {
      await deleteNotification(notificationId, user.uid)
      toast.success('Notification deleted')
    } catch (error) {
      console.error('Error deleting notification:', error)
      toast.error('Failed to delete notification')
    }
  }

  const handleSaveSettings = async () => {
    if (!user?.uid) return

    setSavingSettings(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch('/api/patient/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notifications: settings,
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to save notification settings')
      }

      setSuccess('Notification settings saved successfully')
      toast.success('Settings saved')
      setTimeout(() => setSuccess(null), 3000)
    } catch (error) {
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
          <p className="text-muted-foreground">Stay updated with your appointments and messages.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleMarkAllAsRead} disabled={unreadCount === 0}>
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
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{notificationList.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Unread</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{unreadCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Appointments</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {notificationList.filter(n => n.type.includes('appointment')).length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Messages</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {notificationList.filter(n => n.type === 'message').length}
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread">Unread ({unreadCount})</TabsTrigger>
          <TabsTrigger value="appointment">Appointments</TabsTrigger>
          <TabsTrigger value="message">Messages</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="space-y-4">
          {filteredNotifications.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Bell className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No notifications found</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredNotifications.map(notification => {
                const Icon = notification.icon
                return (
                  <Card
                    key={notification.id}
                    className={!notification.read ? 'border-primary' : ''}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start gap-4">
                        <div
                          className={`p-2 rounded-lg ${typeColors[notification.type] || 'bg-gray-100'}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <h3
                                  className={`font-medium ${!notification.read ? 'text-foreground' : 'text-muted-foreground'}`}
                                >
                                  {notification.title}
                                </h3>
                                {!notification.read && (
                                  <Badge variant="default" className="h-2 w-2 p-0 rounded-full" />
                                )}
                              </div>
                              <p className="text-sm text-muted-foreground mt-1">
                                {notification.message}
                              </p>
                              <div className="flex items-center gap-4 mt-2">
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {notification.time}
                                </span>
                                {notification.actionUrl && (
                                  <a
                                    href={notification.actionUrl}
                                    className="text-xs text-primary hover:underline"
                                  >
                                    View details
                                  </a>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {!notification.read && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleMarkAsRead(notification.id)}
                                >
                                  Mark read
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDelete(notification.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
          <CardDescription>Choose how you want to receive notifications</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Email Notifications</Label>
              <p className="text-sm text-muted-foreground">Receive notifications via email</p>
            </div>
            <Switch
              checked={settings.email}
              onCheckedChange={checked => setSettings(prev => ({ ...prev, email: checked }))}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>SMS Notifications</Label>
              <p className="text-sm text-muted-foreground">Receive notifications via SMS</p>
            </div>
            <Switch
              checked={settings.sms}
              onCheckedChange={checked => setSettings(prev => ({ ...prev, sms: checked }))}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>New Appointments</Label>
              <p className="text-sm text-muted-foreground">Notify when appointments are booked</p>
            </div>
            <Switch
              checked={settings.newAppointments}
              onCheckedChange={checked =>
                setSettings(prev => ({ ...prev, newAppointments: checked }))
              }
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Appointment Cancellations</Label>
              <p className="text-sm text-muted-foreground">
                Notify when appointments are cancelled
              </p>
            </div>
            <Switch
              checked={settings.cancellations}
              onCheckedChange={checked =>
                setSettings(prev => ({ ...prev, cancellations: checked }))
              }
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Payment Notifications</Label>
              <p className="text-sm text-muted-foreground">Notify about payment updates</p>
            </div>
            <Switch
              checked={settings.payments}
              onCheckedChange={checked => setSettings(prev => ({ ...prev, payments: checked }))}
            />
          </div>
          <Button onClick={handleSaveSettings} disabled={savingSettings} className="w-full">
            {savingSettings ? 'Saving...' : 'Save Preferences'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
