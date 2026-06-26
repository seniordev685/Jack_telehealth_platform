'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Download, X } from 'lucide-react'
import { usePWA } from '@/hooks/use-pwa'
import { isIOS } from '@/lib/pwa/pwa-utils'

/**
 * PWA Install Prompt Component
 * Displays a prompt to install the app when available
 * Note: This only works on Android/Chrome. iOS users will see IOSInstallInstructions instead.
 */
export function PWAInstallPrompt() {
  const { isInstallable, isInstalled, promptInstall } = usePWA()
  const [showPrompt, setShowPrompt] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    // Don't show on iOS - iOS users will see IOSInstallInstructions instead
    if (isIOS()) {
      return
    }

    // Check if user has dismissed the prompt before
    const hasDissmissed = localStorage.getItem('pwa-install-dismissed')
    if (hasDissmissed) {
      setDismissed(true)
      return
    }

    // Show prompt after a delay if installable and not installed
    if (isInstallable && !isInstalled && !dismissed) {
      const timer = setTimeout(() => {
        setShowPrompt(true)
      }, 5000) // Show after 5 seconds

      return () => clearTimeout(timer)
    }
  }, [isInstallable, isInstalled, dismissed])

  const handleInstall = async () => {
    const accepted = await promptInstall()
    if (accepted) {
      setShowPrompt(false)
    }
  }

  const handleDismiss = () => {
    setShowPrompt(false)
    setDismissed(true)
    localStorage.setItem('pwa-install-dismissed', 'true')
  }

  // Don't show on iOS or if conditions aren't met
  if (isIOS() || !showPrompt || !isInstallable || isInstalled) {
    return null
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm animate-in slide-in-from-bottom-5">
      <Card className="shadow-lg">
        <CardHeader className="relative pb-3">
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-2 h-6 w-6"
            onClick={handleDismiss}
          >
            <X className="h-4 w-4" />
          </Button>
          <CardTitle className="text-lg">Install Jack Teletherapy</CardTitle>
          <CardDescription>
            Add this app to your home screen for quick and easy access
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <div className="flex-shrink-0">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <p className="font-medium text-foreground">Benefits:</p>
              <ul className="list-disc list-inside space-y-1 text-xs">
                <li>Works offline</li>
                <li>Faster load times</li>
                <li>Full-screen experience</li>
                <li>Push notifications</li>
              </ul>
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleInstall} size="sm" className="flex-1">
              <Download className="mr-2 h-4 w-4" />
              Install
            </Button>
            <Button onClick={handleDismiss} variant="outline" size="sm">
              Not now
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
