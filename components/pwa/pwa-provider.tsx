'use client'

import { useEffect } from 'react'
import { PWAInstallPrompt } from './install-prompt'
import { IOSInstallInstructions } from './ios-install-instructions'
import { OfflineIndicator } from './offline-indicator'
import { registerServiceWorker } from '@/lib/pwa/pwa-utils'

/**
 * PWA Provider Component
 * Wraps PWA features for the entire application
 */
export function PWAProvider() {
  useEffect(() => {
    // Register service worker immediately on mount
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      registerServiceWorker().catch(error => {
        console.error('Failed to register service worker:', error)
      })
    }
  }, [])

  return (
    <>
      <OfflineIndicator />
      <PWAInstallPrompt />
      <IOSInstallInstructions />
    </>
  )
}
