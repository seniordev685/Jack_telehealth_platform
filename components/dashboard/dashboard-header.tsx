'use client'

import { useState, useEffect } from 'react'
import type React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Bell,
  Menu,
  Heart,
  Settings,
  LogOut,
  User,
  Calendar,
  FileText,
  MessageSquare,
  AlertCircle,
  Circle,
  LayoutDashboard,
  Activity,
  Search,
  Video,
  CreditCard,
  DollarSign,
} from 'lucide-react'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { UserStatusMenu } from './user-status-menu'
import { useUserActivity } from '@/hooks/use-user-activity'
import { subscribeToUserStatus, type UserStatusData } from '@/lib/firebase/messages'
import { useNotificationsContext } from '@/lib/contexts/notifications-context'
import { formatDistanceToNow } from 'date-fns'

interface DashboardHeaderProps {
  userType: 'patient' | 'provider' | 'admin'
}

export function DashboardHeader({ userType }: DashboardHeaderProps) {
  const { user, signOut } = useAuth()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [userStatus, setUserStatus] = useState<UserStatusData | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  // Real-time notifications — consumed from shared context (single polling instance per layout)
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotificationsContext()

  // Track user activity for auto-away
  useUserActivity()

  // Subscribe to current user's status
  useEffect(() => {
    if (!user?.uid) return

    const unsubscribe = subscribeToUserStatus(user.uid, status => {
      setUserStatus(status)
    })

    return () => {
      unsubscribe()
    }
  }, [user?.uid])

  // Fetch avatar from database
  useEffect(() => {
    if (!user?.uid) {
      setAvatarUrl(null)
      return
    }

    const fetchAvatar = async () => {
      try {
        const apiEndpoint =
          userType === 'provider'
            ? `/api/provider/settings?providerId=${user.uid}`
            : userType === 'patient'
              ? `/api/patient/settings?patientId=${user.uid}`
              : `/api/users/${user.uid}`

        const response = await fetch(apiEndpoint)
        if (response.ok) {
          const data = await response.json()
          if (data.profile?.avatarUrl) {
            setAvatarUrl(data.profile.avatarUrl)
          } else {
            setAvatarUrl(user.photoURL || null)
          }
        } else {
          setAvatarUrl(user.photoURL || null)
        }
      } catch (error) {
        console.error('Error fetching avatar:', error)
        setAvatarUrl(user.photoURL || null)
      }
    }

    fetchAvatar()
  }, [user?.uid, user?.photoURL, userType])

  const handleSignOut = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }

    // Clear localStorage first
    if (typeof window !== 'undefined') {
      localStorage.removeItem('userType')
      localStorage.removeItem('userUid')
      localStorage.removeItem('onboardingCompleted')
    }

    // Sign out from Firebase
    try {
      await signOut()
    } catch (error) {
      console.error('Sign out error:', error)
    }

    // Force a hard redirect to home page (bypasses Next.js router)
    if (typeof window !== 'undefined') {
      window.location.href = '/'
    }
  }

  const handleNotificationClick = async (notificationId: string) => {
    // Mark as read
    await markAsRead(notificationId)

    // Navigate based on notification type
    const notification = notifications.find(n => n.id === notificationId)
    if (notification) {
      if (notification.actionUrl) {
        router.push(notification.actionUrl)
      } else {
        // Default navigation based on type
        if (
          notification.type === 'appointment' ||
          notification.type === 'appointment_reminder' ||
          notification.type === 'appointment_cancelled'
        ) {
          router.push(
            userType === 'provider'
              ? `/dashboard/provider/schedule`
              : `/dashboard/patient/appointments`
          )
        } else if (notification.type === 'note_reminder') {
          router.push(`/dashboard/${userType}/sessions`)
        } else if (notification.type === 'message') {
          router.push(`/dashboard/${userType}/messages`)
        } else if (notification.type === 'payment' || notification.type === 'payment_failed') {
          router.push(`/dashboard/${userType}/billing`)
        }
      }
    }
  }

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'appointment':
      case 'appointment_reminder':
      case 'appointment_cancelled':
        return <Calendar className="h-4 w-4" />
      case 'note_reminder':
        return <FileText className="h-4 w-4" />
      case 'message':
        return <MessageSquare className="h-4 w-4" />
      case 'payment':
      case 'payment_failed':
        return <AlertCircle className="h-4 w-4" />
      default:
        return <AlertCircle className="h-4 w-4" />
    }
  }

  interface FirestoreTimestamp {
    toDate: () => Date
  }
  const formatNotificationTime = (timestamp: Date | FirestoreTimestamp | null | undefined) => {
    if (!timestamp) return 'just now'
    const date = timestamp instanceof Date ? timestamp : timestamp.toDate()
    return formatDistanceToNow(date, { addSuffix: true })
  }

  const getUserInitials = () => {
    if (user?.displayName) {
      const names = user.displayName.split(' ')
      if (names.length >= 2) {
        return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase()
      }
      return user.displayName.substring(0, 2).toUpperCase()
    }
    if (user?.email) {
      return user.email.substring(0, 2).toUpperCase()
    }
    return 'U'
  }

  return (
    <header className="sticky top-0 z-50 flex h-16 items-center gap-4 border-b border-border bg-background px-4 lg:px-6">
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetTrigger asChild className="lg:hidden">
          <Button variant="ghost" size="icon">
            <Menu className="h-5 w-5" />
            <span className="sr-only">Toggle menu</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-64 p-0 gap-0 flex flex-col h-screen">
          {/* Header */}
          <Link
            href="/"
            className="flex h-16 items-center gap-2 px-6 border-b border-border hover:bg-accent/50 transition-colors shrink-0"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary">
              <Heart className="h-5 w-5 text-primary-foreground" />
            </div>
            <span className="text-xl font-semibold text-foreground">Jack Teletherapy</span>
          </Link>

          {/* Navigation - Scrollable */}
          <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1 min-h-0">
            {userType === 'admin' ? (
              <>
                <Link
                  href="/dashboard/admin"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <LayoutDashboard className="h-5 w-5" />
                  Overview
                </Link>
                <Link
                  href="/dashboard/admin/users"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <User className="h-5 w-5" />
                  Users
                </Link>
                <Link
                  href="/dashboard/admin/health"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Activity className="h-5 w-5" />
                  System Health
                </Link>
                <Link
                  href="/dashboard/admin/financials"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <CreditCard className="h-5 w-5" />
                  Financials
                </Link>
                <Link
                  href="/dashboard/admin/settings"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Settings className="h-5 w-5" />
                  Settings
                </Link>
              </>
            ) : userType === 'patient' ? (
              <>
                <Link
                  href="/dashboard/patient"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <LayoutDashboard className="h-5 w-5" />
                  Dashboard
                </Link>
                <Link
                  href="/dashboard/patient/providers"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Search className="h-5 w-5" />
                  Find Providers
                </Link>
                <Link
                  href="/dashboard/patient/appointments"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Calendar className="h-5 w-5" />
                  Appointments
                </Link>
                <Link
                  href="/dashboard/patient/sessions"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Video className="h-5 w-5" />
                  Sessions
                </Link>
                <Link
                  href="/dashboard/patient/care-room"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Heart className="h-5 w-5" />
                  Care Room
                </Link>
                <Link
                  href="/dashboard/patient/messages"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <MessageSquare className="h-5 w-5" />
                  Messages
                </Link>
                <Link
                  href="/dashboard/patient/billing"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <CreditCard className="h-5 w-5" />
                  Billing
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/dashboard/provider"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <LayoutDashboard className="h-5 w-5" />
                  Dashboard
                </Link>
                <Link
                  href="/dashboard/provider/schedule"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Calendar className="h-5 w-5" />
                  Schedule
                </Link>
                <Link
                  href="/dashboard/provider/patients"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <User className="h-5 w-5" />
                  Patients
                </Link>
                <Link
                  href="/dashboard/provider/messages"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <MessageSquare className="h-5 w-5" />
                  Messages
                </Link>
                <Link
                  href="/dashboard/provider/sessions"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Video className="h-5 w-5" />
                  Sessions
                </Link>
                <Link
                  href="/dashboard/provider/notes"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <FileText className="h-5 w-5" />
                  Notes
                </Link>
                <Link
                  href="/dashboard/provider/earnings"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <DollarSign className="h-5 w-5" />
                  Earnings
                </Link>
                <Link
                  href="/dashboard/provider/notifications"
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Bell className="h-5 w-5" />
                  Notifications
                </Link>
              </>
            )}
          </nav>

          {/* Footer - Fixed at bottom */}
          <div className="px-4 py-4 border-t border-border space-y-1 shrink-0 mt-auto">
            <Link
              href={`/dashboard/${userType}/settings`}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-accent"
              onClick={() => setMobileMenuOpen(false)}
            >
              <Settings className="h-5 w-5" />
              Settings
            </Link>
            <button
              onClick={e => {
                handleSignOut(e)
                setMobileMenuOpen(false)
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
            >
              <LogOut className="h-5 w-5" />
              Sign Out
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex-1" />

      <div className="flex items-center gap-3">
        {/* Notifications Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <Badge className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs bg-primary text-primary-foreground">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Badge>
              )}
              <span className="sr-only">Notifications</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Notifications</span>
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={async e => {
                    e.stopPropagation()
                    await markAllAsRead()
                  }}
                >
                  Mark all read
                </Button>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <ScrollArea className="h-[300px]">
              {notifications.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  No notifications
                </div>
              ) : (
                <div className="p-1">
                  {notifications.map(notification => (
                    <DropdownMenuItem
                      key={notification.id}
                      className="flex flex-col items-start p-3 cursor-pointer"
                      onClick={() => handleNotificationClick(notification.id)}
                    >
                      <div className="flex items-start gap-3 w-full">
                        <div
                          className={`mt-0.5 ${!notification.isRead ? 'text-primary' : 'text-muted-foreground'}`}
                        >
                          {getNotificationIcon(notification.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p
                              className={`text-sm font-medium ${!notification.isRead ? 'text-foreground' : 'text-muted-foreground'}`}
                            >
                              {notification.title}
                            </p>
                            {!notification.isRead && (
                              <div className="h-2 w-2 rounded-full bg-primary" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                            {notification.message}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatNotificationTime(notification.createdAt)}
                          </p>
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </div>
              )}
            </ScrollArea>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link
                href={`/dashboard/${userType}/notifications`}
                className="w-full text-center justify-center"
              >
                View all notifications
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="relative h-9 w-9 rounded-full">
              <Avatar className="h-9 w-9">
                <AvatarImage
                  src={avatarUrl || user?.photoURL || ''}
                  alt={user?.displayName || 'User'}
                />
                <AvatarFallback>{getUserInitials()}</AvatarFallback>
              </Avatar>
              {userStatus && (
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background flex items-center justify-center">
                  {userStatus.status === 'online' && (
                    <Circle className="h-2 w-2 text-green-500 fill-green-500" />
                  )}
                  {userStatus.status === 'away' && (
                    <Circle className="h-2 w-2 text-yellow-500 fill-yellow-500" />
                  )}
                  {userStatus.status === 'do_not_disturb' && (
                    <Circle className="h-2 w-2 text-red-500 fill-red-500" />
                  )}
                  {userStatus.status === 'offline' && <Circle className="h-2 w-2 text-gray-400" />}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 overflow-visible">
            <DropdownMenuLabel>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium">{user?.displayName || 'User'}</p>
                <p className="text-xs text-muted-foreground">{user?.email || ''}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <UserStatusMenu />
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={`/dashboard/${userType}/settings`}>
                <User className="mr-2 h-4 w-4" />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/dashboard/${userType}/settings`}>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={e => {
                e.preventDefault()
                handleSignOut()
              }}
              className="text-destructive focus:text-destructive cursor-pointer"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
