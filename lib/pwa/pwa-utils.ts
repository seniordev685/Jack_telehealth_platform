/**
 * PWA Utilities for Jack Teletherapy
 * Handles service worker registration, installation prompts, and offline detection
 */

// Check if the app is running in standalone mode (installed as PWA)
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false

  interface NavigatorWithStandalone extends Navigator {
    standalone?: boolean
  }

  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as NavigatorWithStandalone).standalone === true ||
    document.referrer.includes('android-app://')
  )
}

// Check if running on iOS
export function isIOS(): boolean {
  if (typeof window === 'undefined') return false

  const userAgent = window.navigator.userAgent.toLowerCase()
  const isIOSDevice = /iphone|ipad|ipod/.test(userAgent)
  const isIOSSafari = /safari/.test(userAgent) && !/chrome|crios|fxios/.test(userAgent)
  const isIOSChrome = /crios/.test(userAgent)

  return isIOSDevice && (isIOSSafari || isIOSChrome)
}

// Check if service workers are supported
export function isServiceWorkerSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator
}

// Register the service worker
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported()) {
    console.log('Service workers are not supported in this browser')
    return null
  }

  // Check if service worker is already registered
  const existingRegistration = await navigator.serviceWorker.getRegistration()
  if (existingRegistration) {
    console.log('Service Worker already registered:', existingRegistration.scope)
    // Check for updates
    existingRegistration.update()
    return existingRegistration
  }

  try {
    const registration = await navigator.serviceWorker.register('/service-worker.js', {
      scope: '/',
      updateViaCache: 'none', // Always check for updates
    })

    console.log('Service Worker registered successfully:', registration.scope)

    // Listen for updates
    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing
      if (newWorker) {
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            console.log('New service worker available')
          }
        })
      }
    })

    // Check for updates periodically
    setInterval(
      () => {
        registration.update()
      },
      60 * 60 * 1000
    ) // Check every hour

    return registration
  } catch (error) {
    console.error('Service Worker registration failed:', error)
    return null
  }
}

// Unregister the service worker (useful for debugging)
export async function unregisterServiceWorker(): Promise<boolean> {
  if (!isServiceWorkerSupported()) {
    return false
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (registration) {
      const success = await registration.unregister()
      console.log('Service Worker unregistered:', success)
      return success
    }
    return false
  } catch (error) {
    console.error('Service Worker unregistration failed:', error)
    return false
  }
}

// Check if the app is online
export function isOnline(): boolean {
  if (typeof window === 'undefined') return true
  return navigator.onLine
}

// Add online/offline event listeners
export function addNetworkListeners(onOnline: () => void, onOffline: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)

  // Return cleanup function
  return () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
  }
}

// Request notification permission
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied'
  }

  if (Notification.permission === 'granted') {
    return 'granted'
  }

  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission()
    return permission
  }

  return Notification.permission
}

// Show a notification
export async function showNotification(
  title: string,
  options?: NotificationOptions
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return
  }

  const permission = await requestNotificationPermission()

  if (permission === 'granted') {
    const registration = await navigator.serviceWorker.getRegistration()
    if (registration) {
      await registration.showNotification(title, {
        icon: '/icon-192x192.png',
        badge: '/icon-96x96.png',
        ...options,
      })
    }
  }
}

// Install prompt interface
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
  prompt(): Promise<void>
}

// PWA Install prompt handler
export class PWAInstallHandler {
  private deferredPrompt: BeforeInstallPromptEvent | null = null
  private installCallbacks: Array<() => void> = []

  constructor() {
    if (typeof window !== 'undefined') {
      this.init()
    }
  }

  private init() {
    window.addEventListener('beforeinstallprompt', (e: Event) => {
      // Prevent the mini-infobar from appearing on mobile
      e.preventDefault()
      // Store the event so it can be triggered later
      this.deferredPrompt = e as BeforeInstallPromptEvent
      console.log('PWA install prompt is available')

      // Notify callbacks that install is available
      this.installCallbacks.forEach(callback => callback())
    })

    window.addEventListener('appinstalled', () => {
      console.log('PWA was installed successfully')
      this.deferredPrompt = null
    })
  }

  public isInstallAvailable(): boolean {
    return this.deferredPrompt !== null
  }

  public async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) {
      console.log('Install prompt is not available')
      return false
    }

    // Show the install prompt
    await this.deferredPrompt.prompt()

    // Wait for the user to respond to the prompt
    const { outcome } = await this.deferredPrompt.userChoice
    console.log(`User response to install prompt: ${outcome}`)

    // Clear the deferredPrompt
    this.deferredPrompt = null

    return outcome === 'accepted'
  }

  public onInstallAvailable(callback: () => void) {
    this.installCallbacks.push(callback)
  }

  public offInstallAvailable(callback: () => void) {
    this.installCallbacks = this.installCallbacks.filter(cb => cb !== callback)
  }
}

// Singleton instance
let installHandler: PWAInstallHandler | null = null

export function getPWAInstallHandler(): PWAInstallHandler {
  if (typeof window === 'undefined') {
    // Return a dummy handler on the server
    return {
      isInstallAvailable: () => false,
      promptInstall: async () => false,
      onInstallAvailable: () => {},
      offInstallAvailable: () => {},
    } as unknown as PWAInstallHandler
  }

  if (!installHandler) {
    installHandler = new PWAInstallHandler()
  }

  return installHandler
}
