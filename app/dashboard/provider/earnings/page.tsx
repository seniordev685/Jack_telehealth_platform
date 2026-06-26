'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DollarSign,
  TrendingUp,
  Clock,
  Download,
  CreditCard,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  CheckCircle,
} from 'lucide-react'
import { format, subMonths, getMonth, getYear } from 'date-fns'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface Transaction {
  id: string
  patient: string
  date: string
  amount: number
  type: string
  status: string
  insurance?: string
  copay?: number
  timestamp: Date
}

interface Payout {
  id: string
  date: string
  amount: number
  status: string
  method: string
  reference: string
}

const statusColors: Record<string, string> = {
  completed: 'bg-green-100 text-green-700',
  paid: 'bg-green-100 text-green-700',
  pending: 'bg-amber-100 text-amber-700',
  processing: 'bg-blue-100 text-blue-700',
}

function getPayoutVisual(status: string | undefined) {
  const normalizedStatus = (status || 'pending').toLowerCase()

  if (normalizedStatus === 'completed' || normalizedStatus === 'paid') {
    return {
      Icon: CheckCircle,
      iconClassName: 'text-green-600',
      containerClassName: 'bg-green-100',
      amountClassName: 'text-green-600',
    }
  }

  if (normalizedStatus === 'pending' || normalizedStatus === 'processing') {
    return {
      Icon: Clock,
      iconClassName: 'text-amber-600',
      containerClassName: 'bg-amber-100',
      amountClassName: 'text-amber-600',
    }
  }

  return {
    Icon: AlertCircle,
    iconClassName: 'text-muted-foreground',
    containerClassName: 'bg-muted',
    amountClassName: 'text-foreground',
  }
}

export default function EarningsPage() {
  const { user } = useAuth()
  const [selectedMonth, setSelectedMonth] = useState<string>('current')
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [payouts, setPayouts] = useState<Payout[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [requestingPayout, setRequestingPayout] = useState(false)
  const [earningsStats, setEarningsStats] = useState({
    thisMonth: 0,
    lastMonth: 0,
    pending: 0,
    available: 0,
    growthPercent: '0.0',
    sessionCount: 0,
    avgDaysToPayment: 0,
    collectionRate: 0,
    pendingPaymentsCount: 0,
  })
  const [payoutAccount, setPayoutAccount] = useState<{
    bankName: string
    accountType: string
    last4: string
    isVerified: boolean
  } | null>(null)
  const [nextPayoutDate, setNextPayoutDate] = useState<string>('')
  const [showChangeAccountDialog, setShowChangeAccountDialog] = useState(false)

  const monthOptions = useMemo(() => {
    const options = []
    const now = new Date()
    for (let i = 0; i < 12; i++) {
      const date = subMonths(now, i)
      const value = i === 0 ? 'current' : `${getYear(date)}-${getMonth(date) + 1}`
      const label = format(date, 'MMMM yyyy')
      options.push({ value, label, date })
    }
    return options
  }, [])

  useEffect(() => {
    const fetchEarnings = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const monthParam = selectedMonth === 'current' ? 'current' : selectedMonth
        const response = await fetch(
          `/api/provider/earnings?providerId=${user.uid}&month=${monthParam}`
        )

        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || 'Failed to fetch earnings data')
        }

        const data = await response.json()

        interface TransactionData {
          id: string
          appointmentId: string
          patient?: string
          amount: number | string
          date: string | Date
          timestamp?: string | Date
          type?: string
          status?: string
          description?: string
          insurance?: string
          copay?: string
        }
        const transactionsList: Transaction[] = data.transactions.map((tx: TransactionData) => ({
          id: tx.id,
          patient: tx.patient || 'Unknown',
          date: tx.date,
          amount: tx.amount,
          type: tx.type || 'session',
          status: tx.status || 'pending',
          insurance: tx.insurance || '',
          copay: tx.copay || '',
          timestamp: new Date(tx.timestamp || tx.date),
        }))

        interface PayoutData {
          id: string
          amount: number | string
          date: string | Date
          status?: string
          description?: string
          method?: string
          reference?: string
        }
        const payoutsList: Payout[] = data.payouts.map((payout: PayoutData) => ({
          id: payout.id,
          date: payout.date,
          amount: payout.amount,
          status: payout.status,
          method: payout.method,
          reference: payout.reference,
        }))

        const nextPendingPayoutDate =
          payoutsList
            .filter(payout => payout.status === 'pending' || payout.status === 'processing')
            .map(payout => payout.date)
            .sort()[0] || ''

        setTransactions(transactionsList)
        setPayouts(payoutsList)
        setEarningsStats(data.stats)

        const accountResponse = await fetch(`/api/provider/payout-account?providerId=${user.uid}`)
        if (accountResponse.ok) {
          const accountData = await accountResponse.json()
          if (accountData.account) {
            setPayoutAccount({
              bankName: accountData.account.bankName,
              accountType: accountData.account.accountType,
              last4: accountData.account.last4,
              isVerified: accountData.account.isVerified,
            })
          }
          if (nextPendingPayoutDate) setNextPayoutDate(nextPendingPayoutDate)
          else if (accountData.nextPayoutDate) setNextPayoutDate(accountData.nextPayoutDate)
        } else if (nextPendingPayoutDate) {
          setNextPayoutDate(nextPendingPayoutDate)
        }
      } catch (error) {
        console.error('Error fetching earnings:', error)
        const errorMessage = error instanceof Error ? error.message : 'Failed to load earnings data'
        setError(errorMessage)
        toast.error(errorMessage)
      } finally {
        setLoading(false)
      }
    }

    fetchEarnings()
  }, [user, selectedMonth])

  const handleExport = () => {
    const csv = [
      ['Date', 'Patient', 'Type', 'Amount', 'Status', 'Insurance', 'Copay'].join(','),
      ...transactions.map(tx =>
        [
          tx.date,
          tx.patient,
          tx.type,
          tx.amount,
          tx.status,
          tx.insurance || '',
          tx.copay || 0,
        ].join(',')
      ),
    ].join('\n')

    const blob = new Blob([csv], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `earnings-${format(new Date(), 'yyyy-MM')}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const handleRequestPayout = async () => {
    if (!user?.uid) return

    setRequestingPayout(true)
    setError(null)

    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/provider/request-payout', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to request payout')
      }

      toast.success(
        data.message ||
          'Payout request submitted successfully! You will receive payment within 3-5 business days.'
      )

      // Refresh earnings data to show updated balance
      if (user?.uid) {
        const monthParam = selectedMonth === 'current' ? 'current' : selectedMonth
        const earningsResponse = await fetch(
          `/api/provider/earnings?providerId=${user.uid}&month=${monthParam}`
        )
        if (earningsResponse.ok) {
          const earningsData = await earningsResponse.json()
          setEarningsStats(earningsData.stats)

          // Update transactions list
          interface TransactionData {
            id: string
            patient: string
            date: string | Date
            amount: number | string
            type: string
            status: string
            insurance?: string
            copay?: number | string
            timestamp?: string | Date
          }
          const transactionsList: Transaction[] = earningsData.transactions.map(
            (tx: TransactionData) => ({
              id: tx.id,
              patient: tx.patient,
              date: tx.date,
              amount: tx.amount,
              type: tx.type,
              status: tx.status,
              insurance: tx.insurance,
              copay: tx.copay,
              timestamp: new Date(tx.timestamp || tx.date),
            })
          )
          setTransactions(transactionsList)

          // Update payouts list
          interface PayoutData {
            id: string
            date: string | Date
            amount: number | string
            status: string
            method?: string
            reference?: string
          }
          const payoutsList: Payout[] = earningsData.payouts.map((payout: PayoutData) => ({
            id: payout.id,
            date: payout.date,
            amount: payout.amount,
            status: payout.status,
            method: payout.method,
            reference: payout.reference,
          }))
          setPayouts(payoutsList)

          const nextPendingPayoutDate =
            payoutsList
              .filter(payout => payout.status === 'pending' || payout.status === 'processing')
              .map(payout => payout.date)
              .sort()[0] || ''

          if (nextPendingPayoutDate) setNextPayoutDate(nextPendingPayoutDate)
        }
      }
    } catch (error) {
      console.error('Error requesting payout:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to request payout'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setRequestingPayout(false)
    }
  }

  if (loading) {
    return <LoadingSpinner message="Loading earnings..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Earnings</h1>
          <p className="text-muted-foreground">Track your income and manage payouts.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleExport} className="w-full sm:w-auto">
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <DollarSign className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">${earningsStats.thisMonth.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">This Month</p>
              </div>
            </div>
            <div className="mt-3 flex items-center text-sm">
              {Number(earningsStats.growthPercent) >= 0 ? (
                <>
                  <ArrowUpRight className="h-4 w-4 text-green-600" />
                  <span className="text-green-600">{earningsStats.growthPercent}%</span>
                </>
              ) : (
                <>
                  <ArrowDownRight className="h-4 w-4 text-red-600" />
                  <span className="text-red-600">
                    {Math.abs(Number(earningsStats.growthPercent))}%
                  </span>
                </>
              )}
              <span className="ml-1 text-muted-foreground">vs last month</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <CheckCircle className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">${earningsStats.available.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">Available</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <Clock className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">${earningsStats.pending.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">Pending Payouts</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                <TrendingUp className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{earningsStats.sessionCount}</p>
                <p className="text-sm text-muted-foreground">Sessions This Month</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Payout Account</CardTitle>
            <CardDescription>Your connected bank account for payouts</CardDescription>
          </CardHeader>
          <CardContent>
            {payoutAccount ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 gap-4">
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <CreditCard className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">
                        {payoutAccount.bankName} ****{payoutAccount.last4}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {payoutAccount.accountType === 'checking'
                          ? 'Checking Account'
                          : 'Savings Account'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {payoutAccount.isVerified ? (
                      <Badge variant="secondary" className="bg-green-100 text-green-700">
                        <CheckCircle className="mr-1 h-3 w-3" />
                        Verified
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="bg-amber-100 text-amber-700">
                        <AlertCircle className="mr-1 h-3 w-3" />
                        Pending
                      </Badge>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowChangeAccountDialog(true)}
                    >
                      Change
                    </Button>
                  </div>
                </div>
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Next payout</p>
                    <p className="font-medium">
                      {nextPayoutDate
                        ? format(new Date(nextPayoutDate), 'MMMM d, yyyy')
                        : format(
                            new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1),
                            'MMMM d, yyyy'
                          )}
                    </p>
                  </div>
                  <Button
                    onClick={handleRequestPayout}
                    disabled={requestingPayout || earningsStats.available === 0}
                    className="w-full sm:w-auto"
                  >
                    <DollarSign className="mr-2 h-4 w-4" />
                    {requestingPayout ? 'Requesting...' : 'Request Payout'}
                  </Button>
                </div>
              </>
            ) : (
              <div className="text-center py-8">
                <CreditCard className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="text-muted-foreground mb-4">No payout account configured</p>
                <Button onClick={() => setShowChangeAccountDialog(true)}>
                  <CreditCard className="mr-2 h-4 w-4" />
                  Add Payout Account
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Liquidity Metrics</CardTitle>
            <CardDescription>Your financial health indicators</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Avg. Days to Payment</span>
              <span className="font-semibold">
                {earningsStats.avgDaysToPayment.toFixed(1)} days
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Collection Rate</span>
              <span className="font-semibold text-green-600">
                {earningsStats.collectionRate.toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Avg. Session Rate</span>
              <span className="font-semibold">
                $
                {earningsStats.sessionCount > 0
                  ? (earningsStats.thisMonth / earningsStats.sessionCount).toFixed(0)
                  : '0'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Pending Payments</span>
              <span className="font-semibold">{earningsStats.pendingPaymentsCount}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="transactions" className="space-y-4">
        <TabsList className="w-full grid grid-cols-2">
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="payouts">Payout History</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions">
          <Card>
            <CardHeader>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>Your session earnings and payments</CardDescription>
            </CardHeader>
            <CardContent>
              {transactions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <DollarSign className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No transactions for this period</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {transactions.map(tx => (
                    <div
                      key={tx.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                          <DollarSign className="h-5 w-5 text-primary" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-medium truncate">{tx.patient}</p>
                            <Badge
                              variant="secondary"
                              className={statusColors[tx.status] || statusColors.pending}
                            >
                              {tx.status}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                            <span className="truncate">{tx.type}</span>
                            {tx.insurance && (
                              <>
                                <span className="hidden sm:inline">•</span>
                                <span className="truncate">{tx.insurance}</span>
                              </>
                            )}
                            <span className="hidden sm:inline">•</span>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <Calendar className="h-3 w-3" />
                              {format(new Date(tx.date), 'MMM d, yyyy')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:block sm:text-right shrink-0">
                        <p className="font-semibold">${tx.amount.toLocaleString()}</p>
                        {tx.copay && (
                          <p className="text-xs text-muted-foreground">Copay: ${tx.copay}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payouts">
          <Card>
            <CardHeader>
              <CardTitle>Payout History</CardTitle>
              <CardDescription>Your completed and scheduled payouts</CardDescription>
            </CardHeader>
            <CardContent>
              {payouts.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CreditCard className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No payout history yet</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {payouts.map(payout => {
                    const payoutVisual = getPayoutVisual(payout.status)
                    const StatusIcon = payoutVisual.Icon

                    return (
                      <div
                        key={payout.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-3"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${payoutVisual.containerClassName}`}
                          >
                            <StatusIcon className={`h-5 w-5 ${payoutVisual.iconClassName}`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium truncate">{payout.reference}</p>
                              <Badge
                                variant="secondary"
                                className={statusColors[payout.status] || statusColors.pending}
                              >
                                {payout.status}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                              <span className="truncate">{payout.method}</span>
                              <span className="hidden sm:inline">•</span>
                              <span className="whitespace-nowrap">
                                {format(new Date(payout.date), 'MMM d, yyyy')}
                              </span>
                            </div>
                          </div>
                        </div>
                        <p className={`font-semibold shrink-0 ${payoutVisual.amountClassName}`}>
                          ${payout.amount.toLocaleString()}
                        </p>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {}
      <Dialog open={showChangeAccountDialog} onOpenChange={setShowChangeAccountDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {payoutAccount ? 'Change Payout Account' : 'Add Payout Account'}
            </DialogTitle>
            <DialogDescription>
              {payoutAccount
                ? 'Update your bank account information for payouts.'
                : 'Add a bank account to receive your earnings payouts.'}
            </DialogDescription>
          </DialogHeader>
          <PayoutAccountForm
            providerId={user?.uid || ''}
            existingAccount={payoutAccount}
            onSuccess={account => {
              setPayoutAccount(account)
              setShowChangeAccountDialog(false)
              toast.success('Payout account saved successfully')
            }}
            onCancel={() => setShowChangeAccountDialog(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function PayoutAccountForm({
  providerId,
  existingAccount,
  onSuccess,
  onCancel,
}: {
  providerId: string
  existingAccount: {
    bankName: string
    accountType: string
    last4: string
    isVerified: boolean
  } | null
  onSuccess: (account: {
    bankName: string
    accountType: string
    last4: string
    isVerified: boolean
  }) => void
  onCancel: () => void
}) {
  const [bankName, setBankName] = useState(existingAccount?.bankName || '')
  const [accountType, setAccountType] = useState(existingAccount?.accountType || 'checking')
  const [last4, setLast4] = useState(existingAccount?.last4 || '')
  const [routingNumber, setRoutingNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!bankName || !last4) {
      setError('Please fill in all required fields')
      return
    }

    if (last4.length !== 4 || !/^\d+$/.test(last4)) {
      setError('Account last 4 digits must be exactly 4 numbers')
      return
    }

    setSaving(true)
    try {
      const response = await fetch(`/api/provider/payout-account?providerId=${providerId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankName,
          accountType,
          last4,
          routingNumber: routingNumber || null,
          isVerified: false, // Will be verified through Stripe or manual process
          isDefault: true,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save payout account')
      }

      const data = await response.json()
      onSuccess({
        bankName: data.account.bankName,
        accountType: data.account.accountType,
        last4: data.account.last4,
        isVerified: data.account.isVerified,
      })
    } catch (err: unknown) {
      const error = err instanceof Error ? err : { message: 'Unknown error' }
      setError(error.message || 'Failed to save payout account')
      toast.error(error.message || 'Failed to save payout account')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-2">
        <Label htmlFor="bankName">Bank Name *</Label>
        <Input
          id="bankName"
          value={bankName}
          onChange={e => setBankName(e.target.value)}
          placeholder="e.g., Chase Bank"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="accountType">Account Type *</Label>
        <Select value={accountType} onValueChange={setAccountType}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="checking">Checking</SelectItem>
            <SelectItem value="savings">Savings</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="last4">Account Last 4 Digits *</Label>
        <Input
          id="last4"
          value={last4}
          onChange={e => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="1234"
          maxLength={4}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="routingNumber">Routing Number (Optional)</Label>
        <Input
          id="routingNumber"
          value={routingNumber}
          onChange={e => setRoutingNumber(e.target.value.replace(/\D/g, '').slice(0, 9))}
          placeholder="123456789"
          maxLength={9}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : existingAccount ? 'Update Account' : 'Add Account'}
        </Button>
      </DialogFooter>
    </form>
  )
}
