'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ArrowRight, TrendingUp } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'

export function EarningsCard() {
  const { user } = useAuth()
  const [earnings, setEarnings] = useState({
    thisMonth: 0,
    sessions: 0,
    sessionEarnings: 0,
    insuranceClaims: 0,
    pendingPayout: 0,
    growth: 0,
  })
  const [loading, setLoading] = useState(true)

  const fetchEarnings = async () => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    try {
      const response = await fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`)
      const data = await response.json()

      if (data._error) {
        console.error('Provider dashboard API returned error:', data._error)
        setLoading(false)
        return
      }

      if (data.earnings) {
        setEarnings(data.earnings)
      }
    } catch (error) {
      console.error('Error fetching earnings:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEarnings()
  }, [user])

  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground">Earnings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="animate-pulse">
            <div className="h-8 bg-muted rounded w-32 mb-4"></div>
            <div className="space-y-2">
              <div className="h-4 bg-muted rounded w-full"></div>
              <div className="h-4 bg-muted rounded w-full"></div>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-foreground">Earnings</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard/provider/earnings">
            Details
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">This Month</p>
          <div className="flex items-baseline gap-2">
            <p className="text-3xl font-bold text-foreground">
              ${earnings.thisMonth.toLocaleString()}
            </p>
            <span className="flex items-center text-sm text-accent">
              <TrendingUp className="h-4 w-4 mr-1" />+{earnings.growth}%
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Sessions ({earnings.sessions})</span>
            <span className="font-medium text-foreground">
              ${earnings.sessionEarnings.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Insurance Claims</span>
            <span className="font-medium text-foreground">
              ${earnings.insuranceClaims.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="pt-4 border-t border-border">
          <p className="text-sm text-muted-foreground">Pending Payout</p>
          <p className="text-lg font-semibold text-foreground">
            ${earnings.pendingPayout.toLocaleString()}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
