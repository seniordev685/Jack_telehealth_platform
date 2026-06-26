'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Loader2 } from 'lucide-react'

interface WaitingRoomProps {
  userName: string
  providerName?: string
}

export function WaitingRoom({ userName, providerName }: WaitingRoomProps) {
  const [dots, setDots] = useState('')

  // Animate dots
  useEffect(() => {
    const interval = setInterval(() => {
      setDots(prev => {
        if (prev === '...') return ''
        return prev + '.'
      })
    }, 500)

    return () => clearInterval(interval)
  }, [])

  // Get user initials
  const getUserInitials = (name: string) => {
    const parts = name.trim().split(/\s+/)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    }
    return name.substring(0, 1).toUpperCase()
  }

  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-8rem)] bg-background">
      <div className="w-full max-w-2xl p-6">
        <Card>
          <CardContent className="p-12">
            <div className="text-center space-y-8">
              {/* Avatar */}
              <div className="flex justify-center">
                <div className="w-32 h-32 rounded-full bg-blue-600 flex items-center justify-center">
                  <span className="text-5xl font-semibold text-white">
                    {getUserInitials(userName)}
                  </span>
                </div>
              </div>

              {/* Loading animation */}
              <div className="flex justify-center">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
              </div>

              {/* Message */}
              <div className="space-y-4">
                <h1 className="text-3xl font-bold">
                  Please wait until a meeting host brings you into the call
                </h1>
                {providerName && (
                  <p className="text-lg text-muted-foreground">
                    Waiting for {providerName} to admit you{dots}
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  The host has been notified that you're here
                </p>
              </div>

              {/* Illustration */}
              <div className="pt-8">
                <div className="flex justify-center items-center gap-4 text-muted-foreground">
                  <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                    <span className="text-xl font-semibold">{getUserInitials(userName)}</span>
                  </div>
                  <div className="flex gap-1">
                    <div
                      className="w-2 h-2 rounded-full bg-primary animate-pulse"
                      style={{ animationDelay: '0ms' }}
                    ></div>
                    <div
                      className="w-2 h-2 rounded-full bg-primary animate-pulse"
                      style={{ animationDelay: '150ms' }}
                    ></div>
                    <div
                      className="w-2 h-2 rounded-full bg-primary animate-pulse"
                      style={{ animationDelay: '300ms' }}
                    ></div>
                  </div>
                  {providerName && (
                    <div className="w-16 h-16 rounded-full bg-green-500/20 flex items-center justify-center border-2 border-green-500">
                      <span className="text-xl font-semibold text-green-600">
                        {getUserInitials(providerName)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
