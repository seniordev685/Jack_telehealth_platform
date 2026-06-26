'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DollarSign, ArrowUpRight, ArrowDownRight, Activity, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

interface TransactionItem {
  id: number
  billing_id?: string
  ledger_entry_id?: string
  amount: string
  status: string
  created_at: string
  first_name: string
  last_name: string
  email: string
}

interface ProviderBalanceItem {
  provider_id: string
  first_name: string
  last_name: string
  email: string
  stripe_account_id?: string | null
  stripe_status?: string | null
  pending_balance: string
}

interface PayoutItem {
  stripe_payout_id: string
  provider_id: string
  first_name?: string | null
  last_name?: string | null
  ledger_entry_id?: string | null
  amount: string
  currency: string
  status: string
  arrival_date?: string | null
  paid_at?: string | null
  failure_code?: string | null
  failure_message?: string | null
  is_simulated?: boolean
  created_at: string
}

interface DisputeItem {
  stripe_dispute_id: string
  billing_id?: string | null
  appointment_id?: number | null
  provider_id?: string | null
  patient_id?: string | null
  provider_first_name?: string | null
  provider_last_name?: string | null
  patient_first_name?: string | null
  patient_last_name?: string | null
  amount: string
  currency: string
  reason?: string | null
  status: string
  outcome?: string | null
  evidence_due_by?: string | null
  closed_at?: string | null
  created_at: string
}

interface StripeEventItem {
  stripe_event_id: string
  event_type: string
  status?: string | null
  outcome?: string | null
  amount: string
  currency: string
  created_at: string
}

interface PaymentIssueItem {
  billing_id: string
  status: string
  amount: string
  appointment_id?: string | null
  patient_first_name?: string | null
  patient_last_name?: string | null
  patient_email?: string | null
  provider_first_name?: string | null
  provider_last_name?: string | null
  escalation_last_attempt_at?: string | null
  escalation_status?: 'dispatched' | 'failed' | null
  escalation_message?: string | null
}

interface AdminFinancialsData {
  metrics: {
    totalVolume: number
    platformRevenue: number
    pendingPayouts: number
  }
  recentTransactions: TransactionItem[]
  allTransactions: TransactionItem[]
  topProviderBalances: ProviderBalanceItem[]
  allProviderBalances: ProviderBalanceItem[]
  payouts: PayoutItem[]
  payoutHistory: Record<string, StripeEventItem[]>
  disputes: DisputeItem[]
  disputeHistory: Record<string, StripeEventItem[]>
  paymentIssues: PaymentIssueItem[]
  issueCounts: {
    failed_charges: number
    disputed_or_refunded: number
  }
  summaries: {
    pendingPayoutCount: number
    failedPayoutCount: number
    openDisputeCount: number
  }
  pagination: {
    pageSize: number
    transactions: PaginationMeta
    balances: PaginationMeta
    payouts: PaginationMeta
    disputes: PaginationMeta
  }
}

interface PaginationMeta {
  page: number
  total: number
  totalPages: number
}

interface IssuePaginationMeta extends PaginationMeta {
  pageSize: number
}

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function parseSnapshotTab(value: string | null) {
  if (value === 'balances' || value === 'payouts' || value === 'disputes') {
    return value
  }
  return 'transactions'
}

const PAGE_SIZE_OPTIONS = ['10', '25', '50']
const TRANSACTION_STATUS_OPTIONS = [
  { value: 'all', label: 'All Transactions' },
  { value: 'paid', label: 'Paid' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'pending', label: 'Pending' },
]
const BALANCE_STATUS_OPTIONS = [
  { value: 'all', label: 'All Balances' },
  { value: 'stripe_connected', label: 'Stripe Connected' },
  { value: 'missing_stripe', label: 'Missing Stripe' },
]
const PAYOUT_STATUS_OPTIONS = [
  { value: 'all', label: 'All Payouts' },
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' },
  { value: 'failed', label: 'Failed / Canceled' },
]
const DISPUTE_STATUS_OPTIONS = [
  { value: 'all', label: 'All Disputes' },
  { value: 'open', label: 'Open' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
]
const ISSUE_STATUS_OPTIONS = [
  { value: 'all', label: 'All Issues' },
  { value: 'failed', label: 'Failed Charges' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'escalated', label: 'Escalated' },
]

interface WorkflowOutcome {
  ok: boolean
  message: string
}

interface InterventionResponse {
  success?: boolean
  action?: 'follow_up' | 'escalate' | 'manual_review'
  billingId?: string
  disputeId?: string
  message?: string
  details?: Record<string, unknown> | null
  error?: string
  workflows?: {
    retry?: WorkflowOutcome | null
    notifications?: WorkflowOutcome
    supportTicket?: WorkflowOutcome
  }
}

export default function AdminFinancialsPage() {
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const [data, setData] = useState<AdminFinancialsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [interveningId, setInterveningId] = useState<string | null>(null)
  const [escalationDialogOpen, setEscalationDialogOpen] = useState(false)
  const [escalationBillingId, setEscalationBillingId] = useState<string | null>(null)
  const [escalationNote, setEscalationNote] = useState('')
  const [snapshotTab, setSnapshotTab] = useState<
    'transactions' | 'balances' | 'payouts' | 'disputes'
  >(parseSnapshotTab(searchParams.get('tab')))
  const [transactionsStatus, setTransactionsStatus] = useState(
    searchParams.get('transactionsStatus') || 'all'
  )
  const [balancesStatus, setBalancesStatus] = useState(searchParams.get('balancesStatus') || 'all')
  const [payoutsStatus, setPayoutsStatus] = useState(searchParams.get('payoutsStatus') || 'all')
  const [disputesStatus, setDisputesStatus] = useState(searchParams.get('disputesStatus') || 'all')
  const [issuesStatus, setIssuesStatus] = useState(searchParams.get('issuesStatus') || 'all')
  const [pages, setPages] = useState({
    transactions: parsePositiveInt(searchParams.get('transactionsPage'), 1),
    balances: parsePositiveInt(searchParams.get('balancesPage'), 1),
    payouts: parsePositiveInt(searchParams.get('payoutsPage'), 1),
    disputes: parsePositiveInt(searchParams.get('disputesPage'), 1),
    issues: parsePositiveInt(searchParams.get('issuesPage'), 1),
  })
  const [pageSize, setPageSize] = useState(parsePositiveInt(searchParams.get('pageSize'), 10))
  const [issuePagination, setIssuePagination] = useState<IssuePaginationMeta>({
    page: 1,
    pageSize,
    total: 0,
    totalPages: 1,
  })

  const replaceFinancialsUrl = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search)
    Object.entries(updates).forEach(([key, value]) => {
      if (!value) {
        params.delete(key)
      } else {
        params.set(key, value)
      }
    })

    const nextQuery = params.toString()
    const currentQuery = window.location.search.replace(/^\?/, '')
    if (nextQuery !== currentQuery) {
      const nextUrl = nextQuery
        ? `${window.location.pathname}?${nextQuery}`
        : window.location.pathname
      window.history.replaceState(null, '', nextUrl)
    }
  }

  useEffect(() => {
    if (!user) return

    const fetchFinancials = async () => {
      setLoading(true)
      try {
        const financialParams = new URLSearchParams({
          transactionsPage: String(pages.transactions),
          balancesPage: String(pages.balances),
          payoutsPage: String(pages.payouts),
          disputesPage: String(pages.disputes),
          pageSize: String(pageSize),
          transactionsStatus,
          balancesStatus,
          payoutsStatus,
          disputesStatus,
        })
        const issuesParams = new URLSearchParams({
          page: String(pages.issues),
          pageSize: String(pageSize),
          issuesStatus,
        })

        const [financialsRes, issuesRes] = await Promise.all([
          adminFetch(`/api/admin/financials?${financialParams.toString()}`, user),
          adminFetch(`/api/admin/payments/issues?${issuesParams.toString()}`, user),
        ])

        if (financialsRes.ok) {
          const financialsJson = await financialsRes.json()
          const issuesJson = issuesRes.ok
            ? await issuesRes.json()
            : {
                paymentIssues: [],
                issueCounts: { failed_charges: 0, disputed_or_refunded: 0 },
                pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
              }

          setData({
            ...financialsJson,
            paymentIssues: issuesJson.paymentIssues || [],
            issueCounts: issuesJson.issueCounts || {
              failed_charges: 0,
              disputed_or_refunded: 0,
            },
          })
          setIssuePagination(
            issuesJson.pagination || {
              page: 1,
              pageSize: 10,
              total: 0,
              totalPages: 1,
            }
          )
        }
      } catch (error) {
        console.error('Failed to fetch financials:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchFinancials()
  }, [
    user,
    pages,
    pageSize,
    transactionsStatus,
    balancesStatus,
    payoutsStatus,
    disputesStatus,
    issuesStatus,
  ])

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading financial data...</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="rounded-lg border bg-card p-8 text-center shadow-sm">
        <h3 className="text-lg font-medium text-destructive">
          Failed to load financial statistics
        </h3>
      </div>
    )
  }

  const {
    metrics,
    recentTransactions,
    allTransactions,
    topProviderBalances,
    allProviderBalances,
    payouts,
    payoutHistory,
    disputes,
    disputeHistory,
    paymentIssues,
    issueCounts,
    summaries,
    pagination,
  } = data

  const pendingPayoutCount = summaries?.pendingPayoutCount ?? 0
  const failedPayoutCount = summaries?.failedPayoutCount ?? 0
  const openDisputeCount = summaries?.openDisputeCount ?? 0
  const snapshotFilterLabel =
    snapshotTab === 'transactions'
      ? 'Transaction Status'
      : snapshotTab === 'balances'
        ? 'Balance Filter'
        : snapshotTab === 'payouts'
          ? 'Payout Status'
          : 'Dispute Status'
  const snapshotFilterOptions =
    snapshotTab === 'transactions'
      ? TRANSACTION_STATUS_OPTIONS
      : snapshotTab === 'balances'
        ? BALANCE_STATUS_OPTIONS
        : snapshotTab === 'payouts'
          ? PAYOUT_STATUS_OPTIONS
          : DISPUTE_STATUS_OPTIONS
  const snapshotFilterValue =
    snapshotTab === 'transactions'
      ? transactionsStatus
      : snapshotTab === 'balances'
        ? balancesStatus
        : snapshotTab === 'payouts'
          ? payoutsStatus
          : disputesStatus

  const setActiveSnapshotFilter = (value: string) => {
    if (snapshotTab === 'transactions') {
      setTransactionsStatus(value)
      setPages(current => ({ ...current, transactions: 1 }))
      replaceFinancialsUrl({
        transactionsStatus: value,
        transactionsPage: '1',
      })
      return
    }
    if (snapshotTab === 'balances') {
      setBalancesStatus(value)
      setPages(current => ({ ...current, balances: 1 }))
      replaceFinancialsUrl({
        balancesStatus: value,
        balancesPage: '1',
      })
      return
    }
    if (snapshotTab === 'payouts') {
      setPayoutsStatus(value)
      setPages(current => ({ ...current, payouts: 1 }))
      replaceFinancialsUrl({
        payoutsStatus: value,
        payoutsPage: '1',
      })
      return
    }
    setDisputesStatus(value)
    setPages(current => ({ ...current, disputes: 1 }))
    replaceFinancialsUrl({
      disputesStatus: value,
      disputesPage: '1',
    })
  }

  const renderPaginationControls = (
    label: string,
    meta: PaginationMeta | IssuePaginationMeta,
    onPrevious: () => void,
    onNext: () => void
  ) => (
    <div className="mt-4 flex flex-col gap-3 border-t pt-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>
        {label}: page {meta.page} of {meta.totalPages} ({meta.total} total)
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || meta.page <= 1}
          onClick={onPrevious}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || meta.page >= meta.totalPages}
          onClick={onNext}
        >
          Next
        </Button>
      </div>
    </div>
  )

  const handlePaymentIssueIntervention = async (
    billingId: string,
    action: 'follow_up' | 'escalate' | 'manual_review',
    note?: string
  ) => {
    if (!user) return

    setInterveningId(`${billingId}:${action}`)
    try {
      const response = await adminFetch('/api/admin/payments/issues/intervene', user, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingId,
          action,
          note,
        }),
      })

      const payload = (await response.json()) as InterventionResponse

      if (!response.ok || !payload.success) {
        toast.error('Payment intervention failed', {
          description: payload.error || 'Request was not completed.',
        })
        return
      }

      if (action === 'follow_up') {
        const retryMessage = payload.workflows?.retry?.message
        const notificationMessage = payload.workflows?.notifications?.message
        const retryOk = payload.workflows?.retry?.ok
        const notificationsOk = payload.workflows?.notifications?.ok

        const title =
          retryOk || notificationsOk ? 'Follow-up executed' : 'Follow-up completed with issues'
        const description = [retryMessage, notificationMessage].filter(Boolean).join(' | ')

        if (retryOk || notificationsOk) {
          toast.success(title, { description })
        } else {
          toast.warning(title, { description: description || 'No workflow succeeded.' })
        }
      } else if (action === 'escalate') {
        const ticketResult = payload.workflows?.supportTicket
        if (ticketResult?.ok) {
          toast.success('Escalation sent', {
            description: ticketResult.message,
          })
        } else {
          toast.warning('Escalation attempted', {
            description: ticketResult?.message || 'Support ticket could not be created.',
          })
        }
      } else {
        toast.success('Intervention recorded')
      }

      const refreshedIssuesRes = await adminFetch(
        `/api/admin/payments/issues?page=${pages.issues}&pageSize=${pageSize}&issuesStatus=${issuesStatus}`,
        user
      )
      if (refreshedIssuesRes.ok) {
        const refreshedIssues = await refreshedIssuesRes.json()
        setData(prev =>
          prev
            ? {
                ...prev,
                paymentIssues: refreshedIssues.paymentIssues || [],
                issueCounts: refreshedIssues.issueCounts || {
                  failed_charges: 0,
                  disputed_or_refunded: 0,
                },
              }
            : prev
        )
        setIssuePagination(
          refreshedIssues.pagination || {
            page: 1,
            pageSize: 10,
            total: 0,
            totalPages: 1,
          }
        )
      }
    } catch (error) {
      console.error('Failed to intervene payment issue:', error)
      toast.error('Payment intervention failed', {
        description: error instanceof Error ? error.message : 'Unexpected error.',
      })
    } finally {
      setInterveningId(null)
    }
  }

  const handleEscalateClick = (billingId: string) => {
    setEscalationBillingId(billingId)
    setEscalationNote('')
    setEscalationDialogOpen(true)
  }

  const handleDisputeEscalation = async (disputeId: string) => {
    if (!user) return

    setInterveningId(`${disputeId}:dispute_escalate`)
    try {
      const response = await adminFetch('/api/admin/disputes/intervene', user, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disputeId }),
      })

      const payload = (await response.json()) as InterventionResponse

      if (!response.ok || !payload.success) {
        toast.error('Dispute escalation failed', {
          description: payload.error || payload.message || 'Request was not completed.',
        })
        return
      }

      toast.success('Dispute escalated', {
        description: payload.message || 'Support ticket webhook dispatched.',
      })
    } catch (error) {
      console.error('Failed to escalate Stripe dispute:', error)
      toast.error('Dispute escalation failed', {
        description: error instanceof Error ? error.message : 'Unexpected error.',
      })
    } finally {
      setInterveningId(null)
    }
  }

  const submitEscalation = async () => {
    if (!escalationBillingId) return
    const note = escalationNote.trim() || undefined
    await handlePaymentIssueIntervention(escalationBillingId, 'escalate', note)
    setEscalationDialogOpen(false)
    setEscalationBillingId(null)
    setEscalationNote('')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Financial Overview</h1>
          <p className="text-muted-foreground">
            Monitor platform revenue, payout statuses, and active provider balances.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:items-end">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading financial data...
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{snapshotFilterLabel}</span>
            <Select
              value={snapshotFilterValue}
              disabled={loading}
              onValueChange={setActiveSnapshotFilter}
            >
              <SelectTrigger size="sm" className="w-44">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                {snapshotFilterOptions.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Rows per page</span>
            <Select
              value={String(pageSize)}
              disabled={loading}
              onValueChange={value => {
                setPageSize(Number(value))
                setPages({
                  transactions: 1,
                  balances: 1,
                  payouts: 1,
                  disputes: 1,
                  issues: 1,
                })
                replaceFinancialsUrl({
                  pageSize: value,
                  transactionsPage: '1',
                  balancesPage: '1',
                  payoutsPage: '1',
                  disputesPage: '1',
                  issuesPage: '1',
                })
              }}
            >
              <SelectTrigger size="sm" className="w-24">
                <SelectValue placeholder="10" />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map(option => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {/* Total Volume */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Volume Processed</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ${metrics.totalVolume.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center">
              Lifetime gross payments
            </p>
          </CardContent>
        </Card>

        {/* Platform Revenue */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Platform Fee Revenue (10%)</CardTitle>
            <DollarSign className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              ${metrics.platformRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center">
              <ArrowUpRight className="mr-1 h-3 w-3 text-green-500" />
              Estimated net earnings
            </p>
          </CardContent>
        </Card>

        {/* Outstanding Payouts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Payouts</CardTitle>
            <DollarSign className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              ${metrics.pendingPayouts.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center">
              <ArrowDownRight className="mr-1 h-3 w-3 text-orange-500" />
              Outstanding to providers
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Failed Charges</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {issueCounts?.failed_charges ?? 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Requires retry or patient follow-up
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Refunded / Dispute-like Cases</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {issueCounts?.disputed_or_refunded ?? 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Review payout fairness and revenue protection
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Payout Requests In Flight</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{pendingPayoutCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Persisted Stripe payouts awaiting final settlement
            </p>
            {failedPayoutCount > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {failedPayoutCount} failed or canceled
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Open Stripe Disputes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{openDisputeCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Chargebacks and inquiries still awaiting resolution
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Recent Transactions */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Ledger Transactions</CardTitle>
          </CardHeader>
          <CardContent>
            {recentTransactions && recentTransactions.length > 0 ? (
              <div className="space-y-4">
                {recentTransactions.map(txn => (
                  <div
                    key={txn.id}
                    className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-sm">
                        {txn.first_name} {txn.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(txn.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-sm">
                        $
                        {parseFloat(txn.amount).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                        })}
                      </p>
                      <Badge
                        variant="outline"
                        className={
                          txn.status === 'paid_out'
                            ? 'border-green-200 text-green-800 bg-green-50'
                            : txn.status === 'cleared'
                              ? 'border-blue-200 text-blue-800 bg-blue-50'
                              : 'border-orange-200 text-orange-800 bg-orange-50'
                        }
                      >
                        {txn.status.replace('_', ' ').toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                No recent transactions found.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Top Outstanding Balances */}
        <Card>
          <CardHeader>
            <CardTitle>Top Pending Provider Balances</CardTitle>
          </CardHeader>
          <CardContent>
            {topProviderBalances && topProviderBalances.length > 0 ? (
              <div className="space-y-4">
                {topProviderBalances.map(provider => (
                  <div
                    key={provider.provider_id}
                    className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-sm">
                        {provider.first_name} {provider.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground">{provider.email}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-sm text-orange-600">
                        $
                        {parseFloat(provider.pending_balance).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                        })}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {provider.stripe_account_id ? 'Stripe Connected' : 'Missing Stripe'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                All provider balances are cleared.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="relative overflow-hidden">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing financial snapshots...
            </div>
          </div>
        )}
        <CardHeader>
          <CardTitle>All Snapshots</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs
            value={snapshotTab}
            onValueChange={value => {
              setSnapshotTab(value as typeof snapshotTab)
              replaceFinancialsUrl({ tab: value })
            }}
            className="w-full"
          >
            <TabsList className="grid w-full max-w-3xl grid-cols-2 md:grid-cols-4">
              <TabsTrigger value="transactions" disabled={loading}>
                All Transactions
              </TabsTrigger>
              <TabsTrigger value="balances" disabled={loading}>
                All Balances
              </TabsTrigger>
              <TabsTrigger value="payouts" disabled={loading}>
                Payout Statuses
              </TabsTrigger>
              <TabsTrigger value="disputes" disabled={loading}>
                Stripe Disputes
              </TabsTrigger>
            </TabsList>

            <TabsContent value="transactions" className="mt-4">
              {allTransactions && allTransactions.length > 0 ? (
                <div className="space-y-3">
                  {allTransactions.map(txn => (
                    <div
                      key={`all-${txn.id}`}
                      className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-sm">
                          {txn.first_name} {txn.last_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(txn.created_at).toLocaleString()}
                        </p>
                        <p className="text-xs text-muted-foreground">{txn.email}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium text-sm">
                          $
                          {parseFloat(txn.amount).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                          })}
                        </p>
                        <Badge
                          variant="outline"
                          className={
                            txn.status === 'paid_out'
                              ? 'border-green-200 text-green-800 bg-green-50'
                              : txn.status === 'cleared'
                                ? 'border-blue-200 text-blue-800 bg-blue-50'
                                : 'border-orange-200 text-orange-800 bg-orange-50'
                          }
                        >
                          {txn.status.replace('_', ' ').toUpperCase()}
                        </Badge>
                      </div>
                    </div>
                  ))}
                  {renderPaginationControls(
                    'Transactions',
                    pagination.transactions,
                    () => {
                      const nextPage = Math.max(pagination.transactions.page - 1, 1)
                      setPages(current => ({ ...current, transactions: nextPage }))
                      replaceFinancialsUrl({ transactionsPage: String(nextPage) })
                    },
                    () => {
                      const nextPage = Math.min(
                        pagination.transactions.page + 1,
                        pagination.transactions.totalPages
                      )
                      setPages(current => ({ ...current, transactions: nextPage }))
                      replaceFinancialsUrl({ transactionsPage: String(nextPage) })
                    }
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No transactions found.
                </p>
              )}
            </TabsContent>

            <TabsContent value="balances" className="mt-4">
              {allProviderBalances && allProviderBalances.length > 0 ? (
                <div className="space-y-3">
                  {allProviderBalances.map(provider => (
                    <div
                      key={`all-balance-${provider.provider_id}`}
                      className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-sm">
                          {provider.first_name} {provider.last_name}
                        </p>
                        <p className="text-xs text-muted-foreground">{provider.email}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium text-sm text-orange-600">
                          $
                          {parseFloat(provider.pending_balance).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                          })}
                        </p>
                        <span className="text-xs text-muted-foreground">
                          {provider.stripe_account_id ? 'Stripe Connected' : 'Missing Stripe'}
                        </span>
                      </div>
                    </div>
                  ))}
                  {renderPaginationControls(
                    'Balances',
                    pagination.balances,
                    () => {
                      const nextPage = Math.max(pagination.balances.page - 1, 1)
                      setPages(current => ({ ...current, balances: nextPage }))
                      replaceFinancialsUrl({ balancesPage: String(nextPage) })
                    },
                    () => {
                      const nextPage = Math.min(
                        pagination.balances.page + 1,
                        pagination.balances.totalPages
                      )
                      setPages(current => ({ ...current, balances: nextPage }))
                      replaceFinancialsUrl({ balancesPage: String(nextPage) })
                    }
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No provider balances found.
                </p>
              )}
            </TabsContent>

            <TabsContent value="payouts" className="mt-4">
              {payouts && payouts.length > 0 ? (
                <div className="space-y-3">
                  {payouts.map(payout => (
                    <div
                      key={payout.stripe_payout_id}
                      className="border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-medium text-sm">
                            {payout.first_name} {payout.last_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Requested {new Date(payout.created_at).toLocaleString()}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Arrival:{' '}
                            {payout.arrival_date
                              ? new Date(payout.arrival_date).toLocaleDateString()
                              : 'N/A'}
                          </p>
                          {payout.failure_message && (
                            <p className="text-xs text-destructive">{payout.failure_message}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-sm">
                            $
                            {parseFloat(payout.amount).toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                            })}
                          </p>
                          <Badge
                            variant="outline"
                            className={
                              payout.status === 'paid'
                                ? 'border-green-200 text-green-800 bg-green-50'
                                : payout.status === 'failed' || payout.status === 'canceled'
                                  ? 'border-red-200 text-red-800 bg-red-50'
                                  : 'border-blue-200 text-blue-800 bg-blue-50'
                            }
                          >
                            {payout.status.replace(/_/g, ' ').toUpperCase()}
                          </Badge>
                          {payout.is_simulated && (
                            <p className="mt-1 text-xs text-muted-foreground">SIMULATED</p>
                          )}
                        </div>
                      </div>
                      {payoutHistory[payout.stripe_payout_id]?.length ? (
                        <details className="mt-3 rounded-md border bg-muted/20 p-3">
                          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                            Stripe event history ({payoutHistory[payout.stripe_payout_id].length})
                          </summary>
                          <div className="mt-3 space-y-2">
                            {payoutHistory[payout.stripe_payout_id].map(historyItem => (
                              <div
                                key={historyItem.stripe_event_id}
                                className="flex items-center justify-between gap-3 text-xs"
                              >
                                <div>
                                  <p className="font-medium text-foreground">
                                    {historyItem.event_type}
                                  </p>
                                  <p className="text-muted-foreground">
                                    {new Date(historyItem.created_at).toLocaleString()}
                                  </p>
                                </div>
                                <Badge variant="outline">
                                  {(historyItem.status || 'unknown')
                                    .replace(/_/g, ' ')
                                    .toUpperCase()}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  ))}
                  {renderPaginationControls(
                    'Payouts',
                    pagination.payouts,
                    () => {
                      const nextPage = Math.max(pagination.payouts.page - 1, 1)
                      setPages(current => ({ ...current, payouts: nextPage }))
                      replaceFinancialsUrl({ payoutsPage: String(nextPage) })
                    },
                    () => {
                      const nextPage = Math.min(
                        pagination.payouts.page + 1,
                        pagination.payouts.totalPages
                      )
                      setPages(current => ({ ...current, payouts: nextPage }))
                      replaceFinancialsUrl({ payoutsPage: String(nextPage) })
                    }
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No Stripe payouts recorded yet.
                </p>
              )}
            </TabsContent>

            <TabsContent value="disputes" className="mt-4">
              {disputes && disputes.length > 0 ? (
                <div className="space-y-3">
                  {disputes.map(dispute => (
                    <div
                      key={dispute.stripe_dispute_id}
                      className="border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-medium text-sm">
                            {dispute.patient_first_name} {dispute.patient_last_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Provider: {dispute.provider_first_name} {dispute.provider_last_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Reason: {dispute.reason || 'unspecified'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Due:{' '}
                            {dispute.evidence_due_by
                              ? new Date(dispute.evidence_due_by).toLocaleDateString()
                              : 'N/A'}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-sm">
                            $
                            {parseFloat(dispute.amount).toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                            })}
                          </p>
                          <Badge
                            variant="outline"
                            className={
                              dispute.status === 'won'
                                ? 'border-green-200 text-green-800 bg-green-50'
                                : dispute.status === 'lost'
                                  ? 'border-red-200 text-red-800 bg-red-50'
                                  : 'border-orange-200 text-orange-800 bg-orange-50'
                            }
                          >
                            {dispute.status.replace(/_/g, ' ').toUpperCase()}
                          </Badge>
                          <div className="mt-2 flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={
                                loading ||
                                interveningId === `${dispute.stripe_dispute_id}:dispute_escalate`
                              }
                              onClick={() => handleDisputeEscalation(dispute.stripe_dispute_id)}
                            >
                              {interveningId === `${dispute.stripe_dispute_id}:dispute_escalate`
                                ? 'Working...'
                                : 'Escalate'}
                            </Button>
                          </div>
                        </div>
                      </div>
                      {disputeHistory[dispute.stripe_dispute_id]?.length ? (
                        <details className="mt-3 rounded-md border bg-muted/20 p-3">
                          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                            Stripe event history ({disputeHistory[dispute.stripe_dispute_id].length}
                            )
                          </summary>
                          <div className="mt-3 space-y-2">
                            {disputeHistory[dispute.stripe_dispute_id].map(historyItem => (
                              <div
                                key={historyItem.stripe_event_id}
                                className="flex items-center justify-between gap-3 text-xs"
                              >
                                <div>
                                  <p className="font-medium text-foreground">
                                    {historyItem.event_type}
                                  </p>
                                  <p className="text-muted-foreground">
                                    {new Date(historyItem.created_at).toLocaleString()}
                                  </p>
                                </div>
                                <Badge variant="outline">
                                  {(historyItem.outcome || historyItem.status || 'unknown')
                                    .replace(/_/g, ' ')
                                    .toUpperCase()}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  ))}
                  {renderPaginationControls(
                    'Disputes',
                    pagination.disputes,
                    () => {
                      const nextPage = Math.max(pagination.disputes.page - 1, 1)
                      setPages(current => ({ ...current, disputes: nextPage }))
                      replaceFinancialsUrl({ disputesPage: String(nextPage) })
                    },
                    () => {
                      const nextPage = Math.min(
                        pagination.disputes.page + 1,
                        pagination.disputes.totalPages
                      )
                      setPages(current => ({ ...current, disputes: nextPage }))
                      replaceFinancialsUrl({ disputesPage: String(nextPage) })
                    }
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No Stripe disputes recorded.
                </p>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing payment issues...
            </div>
          </div>
        )}
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Failed Charge Follow-Up</CardTitle>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Issue Filter</span>
            <Select
              value={issuesStatus}
              disabled={loading}
              onValueChange={value => {
                setIssuesStatus(value)
                setPages(current => ({ ...current, issues: 1 }))
                replaceFinancialsUrl({
                  issuesStatus: value,
                  issuesPage: '1',
                })
              }}
            >
              <SelectTrigger size="sm" className="w-40">
                <SelectValue placeholder="All Issues" />
              </SelectTrigger>
              <SelectContent>
                {ISSUE_STATUS_OPTIONS.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {paymentIssues && paymentIssues.length > 0 ? (
            <div className="space-y-3">
              {paymentIssues.map(issue => (
                <div
                  key={issue.billing_id}
                  className="flex items-start justify-between border-b pb-3 last:border-0 last:pb-0"
                >
                  <div>
                    <p className="font-medium text-sm">
                      {issue.patient_first_name} {issue.patient_last_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{issue.patient_email}</p>
                    <p className="text-xs text-muted-foreground">
                      Provider: {issue.provider_first_name} {issue.provider_last_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Appointment: {issue.appointment_id || 'N/A'}
                    </p>
                    {issue.escalation_status && (
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Escalation:</span>
                          <Badge
                            variant="outline"
                            className={
                              issue.escalation_status === 'dispatched'
                                ? 'border-green-200 text-green-800 bg-green-50'
                                : 'border-amber-200 text-amber-800 bg-amber-50'
                            }
                          >
                            {issue.escalation_status === 'dispatched' ? 'DISPATCHED' : 'FAILED'}
                          </Badge>
                        </div>
                        {issue.escalation_last_attempt_at && (
                          <p className="text-xs text-muted-foreground">
                            Last attempt:{' '}
                            {new Date(issue.escalation_last_attempt_at).toLocaleString()}
                          </p>
                        )}
                        {issue.escalation_message && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {issue.escalation_message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="text-right space-y-2">
                    <p className="font-medium text-sm">
                      $
                      {parseFloat(issue.amount).toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                      })}
                    </p>
                    <Badge
                      variant="outline"
                      className={
                        issue.status === 'failed'
                          ? 'border-red-200 text-red-800 bg-red-50'
                          : 'border-orange-200 text-orange-800 bg-orange-50'
                      }
                    >
                      {issue.status.replace('_', ' ').toUpperCase()}
                    </Badge>
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={
                          loading ||
                          interveningId === `${issue.billing_id}:follow_up` ||
                          interveningId === `${issue.billing_id}:escalate`
                        }
                        onClick={() =>
                          handlePaymentIssueIntervention(issue.billing_id, 'follow_up')
                        }
                      >
                        {interveningId === `${issue.billing_id}:follow_up`
                          ? 'Working...'
                          : 'Follow-up'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={
                          loading ||
                          interveningId === `${issue.billing_id}:escalate` ||
                          interveningId === `${issue.billing_id}:follow_up`
                        }
                        onClick={() => handleEscalateClick(issue.billing_id)}
                      >
                        {interveningId === `${issue.billing_id}:escalate`
                          ? 'Working...'
                          : 'Escalate'}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
              {renderPaginationControls(
                'Payment issues',
                issuePagination,
                () => {
                  const nextPage = Math.max(issuePagination.page - 1, 1)
                  setPages(current => ({ ...current, issues: nextPage }))
                  replaceFinancialsUrl({ issuesPage: String(nextPage) })
                },
                () => {
                  const nextPage = Math.min(issuePagination.page + 1, issuePagination.totalPages)
                  setPages(current => ({ ...current, issues: nextPage }))
                  replaceFinancialsUrl({ issuesPage: String(nextPage) })
                }
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              No failed/refunded payment issues found.
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={escalationDialogOpen}
        onOpenChange={open => {
          setEscalationDialogOpen(open)
          if (!open) {
            setEscalationBillingId(null)
            setEscalationNote('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escalate Payment Issue</DialogTitle>
            <DialogDescription>
              Add an optional note for support. This note is included in the escalation ticket.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={escalationNote}
            onChange={event => setEscalationNote(event.target.value)}
            placeholder="Describe urgency, context, and requested handling..."
            rows={5}
            maxLength={2000}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEscalationDialogOpen(false)
                setEscalationBillingId(null)
                setEscalationNote('')
              }}
              disabled={Boolean(interveningId?.endsWith(':escalate'))}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submitEscalation}
              disabled={!escalationBillingId || Boolean(interveningId?.endsWith(':escalate'))}
            >
              {interveningId?.endsWith(':escalate') ? 'Escalating...' : 'Send Escalation'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
