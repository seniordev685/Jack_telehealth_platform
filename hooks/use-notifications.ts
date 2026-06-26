/**
 * React hook for managing notifications via the PostgreSQL-backed API.
 * Polls /api/provider/notifications every 30 seconds for real-time feel.
 * (Replaces the Firestore-only approach which couldn't receive server-side writes.)
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth/context'

export interface FirestoreNotification {
  id: string
  userId: string
  type: string
  title: string
  message: string
  isRead: boolean
  readAt?: Date
  actionUrl?: string
  metadata?: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

const POLL_INTERVAL_MS = 30_000

export function useNotifications(limit: number = 50) {
  const { user } = useAuth()
  const [notifications, setNotifications] = useState<FirestoreNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const seenIdsRef = useRef<Set<string>>(new Set())
  const isFirstFetchRef = useRef(true)

  const fetchNotifications = useCallback(async () => {
    if (!user?.uid) return

    try {
      const userType = (user as { userType?: string }).userType ?? 'provider'
      const endpoint =
        userType === 'provider'
          ? `/api/provider/notifications?providerId=${user.uid}&limit=${limit}`
          : `/api/provider/notifications?providerId=${user.uid}&limit=${limit}`

      const res = await fetch(endpoint)
      if (!res.ok) return

      const data = await res.json()

      // The provider notifications API returns { notifications: [...], stats: {...} }
      const raw: Array<{
        id: string
        type: string
        title: string
        message: string
        read: boolean
        actionUrl?: string
        timestamp: string
      }> = data.notifications ?? []

      const mapped: FirestoreNotification[] = raw.map(n => ({
        id: n.id,
        userId: user.uid,
        type: n.type,
        title: n.title,
        message: n.message,
        isRead: n.read,
        actionUrl: n.actionUrl,
        metadata: {},
        createdAt: new Date(n.timestamp),
        updatedAt: new Date(n.timestamp),
      }))

      setNotifications(mapped)
      setUnreadCount(mapped.filter(n => !n.isRead).length)

      // Toast new unread notifications (skip on initial load to avoid spamming)
      if (isFirstFetchRef.current) {
        mapped.forEach(n => seenIdsRef.current.add(n.id))
        isFirstFetchRef.current = false
      } else {
        // Don't show session_started toasts when the patient is already inside
        // the care room — they're already connected and the LiveKit participant
        // event ("Provider joined") covers this case.  The notification still
        // appears in the bell drawer for later reference.
        const isInCareRoom =
          typeof window !== 'undefined' && window.location.pathname.includes('/care-room')

        mapped
          .filter(n => !n.isRead && !seenIdsRef.current.has(n.id))
          .forEach(n => {
            seenIdsRef.current.add(n.id)
            if (n.type === 'session_started' && isInCareRoom) return
            toast(n.title, { description: n.message })
          })
      }
    } catch (error) {
      console.error('Error fetching notifications:', error)
    } finally {
      setLoading(false)
    }
  }, [user?.uid, limit])

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    fetchNotifications()

    intervalRef.current = setInterval(fetchNotifications, POLL_INTERVAL_MS)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [user?.uid, fetchNotifications])

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!user?.uid) return

      // Optimistic update
      setNotifications(prev =>
        prev.map(n => (n.id === notificationId ? { ...n, isRead: true } : n))
      )
      setUnreadCount(prev => Math.max(0, prev - 1))

      try {
        await fetch(`/api/provider/notifications?providerId=${user.uid}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId }),
        })
      } catch (error) {
        console.error('Error marking notification as read:', error)
        // Revert
        setNotifications(prev =>
          prev.map(n => (n.id === notificationId ? { ...n, isRead: false } : n))
        )
        setUnreadCount(prev => prev + 1)
      }
    },
    [user?.uid]
  )

  const markAllAsRead = useCallback(async () => {
    if (!user?.uid) return

    // Optimistic update
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
    setUnreadCount(0)

    try {
      await fetch(`/api/provider/notifications?providerId=${user.uid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      })
    } catch (error) {
      console.error('Error marking all notifications as read:', error)
    }
  }, [user?.uid])

  return {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    refetch: fetchNotifications,
  }
}
