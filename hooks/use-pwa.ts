'use client'

import { useEffect, useState } from 'react'
import {
  registerServiceWorker,
  isOnline as checkIsOnline,
  addNetworkListeners,
  getPWAInstallHandler,
  isStandalone,
} from '@/lib/pwa/pwa-utils'

/**
 * Hook to manage PWA functionality
 * Handles service worker registration, online/offline status, and installation
 */
export function usePWA() {
  const [isOnline, setIsOnline] = useState(true)
  const [isInstalled, setIsInstalled] = useState(false)
  const [isInstallable, setIsInstallable] = useState(false)
  const [isRegistered, setIsRegistered] = useState(false)

  useEffect(() => {
    // Check initial online status
    setIsOnline(checkIsOnline())

    // Check if already installed
    setIsInstalled(isStandalone())

    // Register service worker
    registerServiceWorker()
      .then(registration => {
        if (registration) {
          setIsRegistered(true)
        }
      })
      .catch(error => {
        console.error('Failed to register service worker:', error)
      })

    // Setup online/offline listeners
    const cleanup = addNetworkListeners(
      () => setIsOnline(true),
      () => setIsOnline(false)
    )

    // Setup install prompt listener
    const installHandler = getPWAInstallHandler()
    const handleInstallAvailable = () => {
      setIsInstallable(true)
    }

    installHandler.onInstallAvailable(handleInstallAvailable)

    // Check if install is already available
    if (installHandler.isInstallAvailable()) {
      setIsInstallable(true)
    }

    // Cleanup
    return () => {
      cleanup()
      installHandler.offInstallAvailable(handleInstallAvailable)
    }
  }, [])

  const promptInstall = async (): Promise<boolean> => {
    const installHandler = getPWAInstallHandler()
    const accepted = await installHandler.promptInstall()
    if (accepted) {
      setIsInstallable(false)
      setIsInstalled(true)
    }
    return accepted
  }

  return {
    isOnline,
    isInstalled,
    isInstallable,
    isRegistered,
    promptInstall,
  }
}

/**
 * Hook to track online/offline status
 */
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    setIsOnline(checkIsOnline())

    const cleanup = addNetworkListeners(
      () => setIsOnline(true),
      () => setIsOnline(false)
    )

    return cleanup
  }, [])

  return isOnline
}
