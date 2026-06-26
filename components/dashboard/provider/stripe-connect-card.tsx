'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Loader2,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  CreditCard,
  DollarSign,
} from 'lucide-react'
import { useAuth } from '@/lib/auth/context'
import { toast } from 'sonner'

interface StripeStatus {
  connected: boolean
  status: string
  charges_enabled?: boolean
  payouts_enabled?: boolean
  details_submitted?: boolean
  accountId?: string
  requirements?: {
    currently_due?: string[]
    eventually_due?: string[]
    past_due?: string[]
  }
}

export function StripeConnectCard() {
  const { user } = useAuth()
  const [status, setStatus] = useState<StripeStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [onboarding, setOnboarding] = useState(false)
  const [accessingDashboard, setAccessingDashboard] = useState(false)

  useEffect(() => {
    if (user?.uid) {
      fetchStatus()
    }
  }, [user])

  const fetchStatus = async () => {
    try {
      setLoading(true)
      const token = await user?.getIdToken()
      const response = await fetch('/api/stripe/connect/status', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        setStatus(data)
      } else {
        console.error('Failed to fetch Stripe status')
      }
    } catch (error) {
      console.error('Error fetching Stripe status:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleConnect = async () => {
    try {
      setOnboarding(true)
      const token = await user?.getIdToken()
      const response = await fetch('/api/stripe/connect/onboard', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        // Redirect to Stripe onboarding
        window.location.href = data.url
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to start Stripe onboarding')
        setOnboarding(false)
      }
    } catch (error) {
      console.error('Error starting onboarding:', error)
      toast.error('Failed to connect Stripe account')
      setOnboarding(false)
    }
  }

  const handleAccessDashboard = async () => {
    try {
      setAccessingDashboard(true)
      const token = await user?.getIdToken()
      const response = await fetch('/api/stripe/connect/dashboard', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        window.open(data.url, '_blank')
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to access dashboard')
      }
    } catch (error) {
      console.error('Error accessing dashboard:', error)
      toast.error('Failed to access Stripe dashboard')
    } finally {
      setAccessingDashboard(false)
    }
  }

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Payment Account
          </CardTitle>
          <CardDescription>Connect your Stripe account to receive payments</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    )
  }

  const getStatusBadge = () => {
    if (!status?.connected) {
      return (
        <Badge variant="outline" className="bg-muted">
          Not Connected
        </Badge>
      )
    }

    switch (status.status) {
      case 'active':
        return (
          <Badge className="bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400">
            <CheckCircle className="mr-1 h-3 w-3" />
            Active
          </Badge>
        )
      case 'pending':
        return (
          <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
            <AlertCircle className="mr-1 h-3 w-3" />
            Pending Verification
          </Badge>
        )
      case 'incomplete':
        return (
          <Badge variant="outline" className="border-red-300 text-red-700">
            <AlertCircle className="mr-1 h-3 w-3" />
            Incomplete
          </Badge>
        )
      default:
        return <Badge variant="outline">{status.status}</Badge>
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Payment Account
            </CardTitle>
            <CardDescription>
              Connect your Stripe account to receive payments from patients
            </CardDescription>
          </div>
          {getStatusBadge()}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!status?.connected ? (
          <>
            <Alert>
              <DollarSign className="h-4 w-4" />
              <AlertDescription>
                Connect your Stripe account to start receiving payments. Stripe handles all payment
                processing securely. The platform fee is 10% per transaction.
              </AlertDescription>
            </Alert>
            <Button onClick={handleConnect} disabled={onboarding} className="w-full">
              {onboarding ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Redirecting to Stripe...
                </>
              ) : (
                <>
                  <CreditCard className="mr-2 h-4 w-4" />
                  Connect Stripe Account
                </>
              )}
            </Button>
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                <div className="flex items-center gap-2">
                  <CheckCircle
                    className={`h-4 w-4 ${status.charges_enabled ? 'text-green-600' : 'text-muted-foreground'}`}
                  />
                  <span className="text-sm font-medium">Charges Enabled</span>
                </div>
                <Badge variant={status.charges_enabled ? 'default' : 'outline'}>
                  {status.charges_enabled ? 'Yes' : 'No'}
                </Badge>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                <div className="flex items-center gap-2">
                  <DollarSign
                    className={`h-4 w-4 ${status.payouts_enabled ? 'text-green-600' : 'text-muted-foreground'}`}
                  />
                  <span className="text-sm font-medium">Payouts Enabled</span>
                </div>
                <Badge variant={status.payouts_enabled ? 'default' : 'outline'}>
                  {status.payouts_enabled ? 'Yes' : 'No'}
                </Badge>
              </div>

              {status.requirements && (status.requirements.currently_due?.length || 0) > 0 && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    Action required: Complete {status.requirements.currently_due?.length}{' '}
                    verification step(s).
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <div className="flex gap-3">
              {status.status !== 'active' && (
                <Button
                  onClick={handleConnect}
                  disabled={onboarding}
                  variant="default"
                  className="flex-1"
                >
                  {onboarding ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    'Complete Setup'
                  )}
                </Button>
              )}
              <Button
                onClick={handleAccessDashboard}
                disabled={accessingDashboard}
                variant="outline"
                className="flex-1"
              >
                {accessingDashboard ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Loading...
                  </>
                ) : (
                  <>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Stripe Dashboard
                  </>
                )}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Account ID: {status.accountId?.substring(0, 20)}...
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
