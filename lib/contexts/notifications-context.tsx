'use client'

/**
 * NotificationsContext — single polling instance for the whole dashboard.
 *
 * Mount <NotificationsProvider> once in each dashboard layout.
 * Every component that needs notifications calls useNotificationsContext()
 * instead of useNotifications() directly, so there is only ONE polling
 * interval alive at a time regardless of how many components subscribe.
 */

import React, { createContext, useContext } from 'react'
import { useNotifications } from '@/hooks/use-notifications'
import type { FirestoreNotification } from '@/hooks/use-notifications'

interface NotificationsContextValue {
  notifications: FirestoreNotification[]
  unreadCount: number
  loading: boolean
  markAsRead: (id: string) => Promise<void>
  markAllAsRead: () => Promise<void>
  refetch: () => Promise<void>
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null)

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  // Fetch enough for both the header dropdown (shows 20) and the full page (shows all)
  const value = useNotifications(100)

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
}

export function useNotificationsContext(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext)
  if (!ctx) {
    throw new Error('useNotificationsContext must be used inside <NotificationsProvider>')
  }
  return ctx
}
