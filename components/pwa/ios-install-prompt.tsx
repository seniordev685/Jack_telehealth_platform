'use client'

import { useState, useEffect } from 'react'
import { X, Share, Plus, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export function IOSInstallPrompt() {
  const [showPrompt, setShowPrompt] = useState(false)
  const [isIOS, setIsIOS] = useState(false)
  const [isInStandaloneMode, setIsInStandaloneMode] = useState(false)

  useEffect(() => {
    // Check if device is iOS
    const checkIsIOS = () => {
      const userAgent = window.navigator.userAgent.toLowerCase()
      return /iphone|ipad|ipod/.test(userAgent)
    }

    // Check if already installed (running in standalone mode)
    const checkIsInStandaloneMode = () => {
      interface NavigatorWithStandalone extends Navigator {
        standalone?: boolean
      }
      return (
        ('standalone' in window.navigator &&
          (window.navigator as NavigatorWithStandalone).standalone) ||
        window.matchMedia('(display-mode: standalone)').matches
      )
    }

    const isiOS = checkIsIOS()
    const isStandalone = checkIsInStandaloneMode()

    setIsIOS(isiOS)
    setIsInStandaloneMode(isStandalone)

    // Show prompt if on iOS, in Safari, and not installed
    if (isiOS && !isStandalone) {
      // Check if user has dismissed the prompt before
      const dismissed = localStorage.getItem('ios-install-prompt-dismissed')
      const dismissedTime = dismissed ? parseInt(dismissed) : 0
      const oneWeek = 7 * 24 * 60 * 60 * 1000

      // Show prompt if never dismissed or if it's been more than a week
      if (!dismissed || Date.now() - dismissedTime > oneWeek) {
        // Delay showing prompt by 3 seconds for better UX
        setTimeout(() => {
          setShowPrompt(true)
        }, 3000)
      }
    }
  }, [])

  const handleDismiss = () => {
    setShowPrompt(false)
    // Remember dismissal
    localStorage.setItem('ios-install-prompt-dismissed', Date.now().toString())
  }

  const handleInstall = () => {
    // Can't programmatically trigger iOS install, just close the prompt
    // User will follow the instructions shown
    setShowPrompt(false)
    localStorage.setItem('ios-install-prompt-dismissed', Date.now().toString())
  }

  if (!showPrompt || !isIOS || isInStandaloneMode) {
    return null
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 pointer-events-none">
      <div className="absolute inset-0 bg-black/50 pointer-events-auto" onClick={handleDismiss} />

      <Card className="relative w-full max-w-md pointer-events-auto animate-in slide-in-from-bottom duration-300 sm:animate-in sm:zoom-in-95">
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 h-8 w-8"
          onClick={handleDismiss}
        >
          <X className="h-4 w-4" />
        </Button>

        <CardContent className="p-6 pt-8">
          <div className="flex items-start gap-4 mb-4">
            <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center flex-shrink-0">
              <Download className="w-8 h-8 text-primary-foreground" />
            </div>
            <div>
              <h3 className="font-bold text-lg mb-1">Install Jack Teletherapy</h3>
              <p className="text-sm text-muted-foreground">
                Add this app to your home screen for quick and easy access
              </p>
            </div>
          </div>

          <div className="space-y-3 mb-6 bg-secondary/50 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0 text-xs font-bold">
                1
              </div>
              <div className="flex-1">
                <p className="text-sm">
                  Tap the <Share className="inline h-4 w-4 mx-1" /> <strong>Share</strong> button at
                  the bottom of Safari
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0 text-xs font-bold">
                2
              </div>
              <div className="flex-1">
                <p className="text-sm">
                  Scroll down and tap <Plus className="inline h-4 w-4 mx-1" />{' '}
                  <strong>"Add to Home Screen"</strong>
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0 text-xs font-bold">
                3
              </div>
              <div className="flex-1">
                <p className="text-sm">
                  Tap <strong>"Add"</strong> in the top right corner
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="text-xs text-muted-foreground">
              <strong>Benefits:</strong>
              <ul className="list-disc list-inside mt-1 space-y-1">
                <li>Works offline</li>
                <li>Faster load times</li>
                <li>Full-screen experience</li>
                <li>Push notifications</li>
              </ul>
            </div>
          </div>

          <div className="flex gap-2 mt-6">
            <Button variant="outline" className="flex-1" onClick={handleDismiss}>
              Not now
            </Button>
            <Button className="flex-1" onClick={handleInstall}>
              Got it!
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
