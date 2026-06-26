'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { X, Share, Plus, Download } from 'lucide-react'
import { isStandalone, isIOS } from '@/lib/pwa/pwa-utils'

/**
 * iOS Install Instructions Component
 * Shows instructions for installing PWA on iOS since iOS doesn't support beforeinstallprompt
 */
export function IOSInstallInstructions() {
  const [showInstructions, setShowInstructions] = useState(false)
  const [iosDevice, setIOSDevice] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    // Check if running on iOS
    const ios = isIOS()
    setIOSDevice(ios)

    // Check if already installed
    if (isStandalone()) {
      return
    }

    // Check if user has dismissed before
    const hasDismissed = localStorage.getItem('ios-pwa-install-dismissed')
    if (hasDismissed) {
      setDismissed(true)
      return
    }

    // Show instructions after a delay on iOS
    if (ios) {
      const timer = setTimeout(() => {
        setShowInstructions(true)
      }, 3000) // Show after 3 seconds

      return () => clearTimeout(timer)
    }
  }, [])

  const handleDismiss = () => {
    setShowInstructions(false)
    setDismissed(true)
    localStorage.setItem('ios-pwa-install-dismissed', 'true')
  }

  if (!showInstructions || !iosDevice || dismissed || isStandalone()) {
    return null
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm animate-in slide-in-from-bottom-5">
      <Card className="shadow-lg border-primary/20">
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
          <CardDescription>Add this app to your home screen for quick access</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-start gap-3 text-sm">
              <div className="flex-shrink-0 mt-0.5">
                <Share className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">Step 1: Tap the Share button</p>
                <p className="text-muted-foreground text-xs">
                  Look for the share icon <Share className="h-3 w-3 inline mx-0.5" /> at the bottom
                  of your browser
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <div className="flex-shrink-0 mt-0.5">
                <Plus className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">Step 2: Tap "Add to Home Screen"</p>
                <p className="text-muted-foreground text-xs">
                  Scroll down and select "Add to Home Screen" from the menu
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <div className="flex-shrink-0 mt-0.5">
                <Download className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">Step 3: Confirm installation</p>
                <p className="text-muted-foreground text-xs">
                  Tap "Add" to install the app on your home screen
                </p>
              </div>
            </div>
          </div>
          <div className="pt-2 border-t">
            <Button onClick={handleDismiss} variant="outline" size="sm" className="w-full">
              Got it
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
