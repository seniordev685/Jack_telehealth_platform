'use client'

import { useEffect, useCallback } from 'react'
import { useAuth } from '@/lib/auth/context'
import { recordUserActivity, checkAutoAway, updateUserStatus } from '@/lib/firebase/messages'

/**
 * Hook to track user activity and automatically update status
 * Records activity on user interactions and checks for auto-away every minute
 */
export function useUserActivity() {
  const { user } = useAuth()

  // Record activity on various user interactions
  const recordActivity = useCallback(() => {
    if (!user?.uid) return
    recordUserActivity(user.uid).catch(console.error)
  }, [user?.uid])

  useEffect(() => {
    if (!user?.uid) return

    // Initialize status to online on mount
    updateUserStatus(user.uid, 'online').catch(console.error)

    // Record initial activity
    recordActivity()

    // Track mouse movements, clicks, keyboard input, scroll
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click']

    // Add event listeners with throttling (max once per 5 seconds)
    let lastRecorded = 0
    const throttledHandler = () => {
      const now = Date.now()
      if (now - lastRecorded > 5000) {
        lastRecorded = now
        recordActivity()
      }
    }

    events.forEach(event => {
      window.addEventListener(event, throttledHandler, { passive: true })
    })

    // Check for auto-away every minute
    const autoAwayInterval = setInterval(() => {
      checkAutoAway(user.uid).catch(console.error)
    }, 60000) // Check every 60 seconds

    // Also check when page becomes visible (user returns to tab)
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        recordActivity()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    // Set offline on unmount
    return () => {
      events.forEach(event => {
        window.removeEventListener(event, throttledHandler)
      })
      clearInterval(autoAwayInterval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      // Note: We don't set offline here because user might just be navigating between pages
      // Offline should be set explicitly by user or on actual logout
    }
  }, [user?.uid, recordActivity])
}
