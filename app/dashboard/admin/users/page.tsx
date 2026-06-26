'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import {
  getAdminAccountStatus,
  getProviderNpiState,
  getProviderPaymentIssueCount,
} from '@/lib/admin/users'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { AlertCircle, CheckCircle2, XCircle, Search, User as UserIcon, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface UserData {
  uid: string
  email: string
  first_name: string
  last_name: string
  display_name: string
  user_type: string
  is_active: boolean
  created_at: string
  onboarding_completed: boolean
  provider_details?: {
    npi_verified: boolean
    npi_on_file?: boolean
    stripe_connected: boolean
    calendar_synced: boolean
    stripe_status?: string
    stripe_onboarding_complete?: boolean
    stripe_charges_enabled?: boolean
    stripe_payouts_enabled?: boolean
    session_metrics?: {
      total_sessions: number
      completed_sessions: number
      cancelled_or_no_show_sessions: number
      completion_rate: number
      cancel_or_no_show_rate: number
    }
    payment_issues?: {
      failed_charges: number
      active_disputes: number
    }
  }
}

interface PaginationMeta {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

interface ReviewQueueItem {
  uid: string
  email: string
  first_name: string
  last_name: string
  created_at: string
}

const PAGE_SIZE_OPTIONS = ['10', '25', '50']
const ACCOUNT_FILTER_OPTIONS = [
  { value: 'all', label: 'All Accounts' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'onboarding', label: 'Onboarding' },
]
const REVIEW_FILTER_OPTIONS = [
  { value: 'all', label: 'All Providers' },
  { value: 'needs_review', label: 'Needs Review' },
  { value: 'ready', label: 'Review Clear' },
]

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function normalizePaginationMeta(
  pagination: Partial<PaginationMeta> | null | undefined,
  fallback: Pick<PaginationMeta, 'page' | 'pageSize' | 'total'>
): PaginationMeta {
  const page = parsePositiveInt(
    pagination?.page != null ? String(pagination.page) : null,
    fallback.page
  )
  const pageSize = parsePositiveInt(
    pagination?.pageSize != null ? String(pagination.pageSize) : null,
    fallback.pageSize
  )
  const parsedTotal = Number(pagination?.total)
  const total =
    Number.isFinite(parsedTotal) && parsedTotal >= 0 ? Math.floor(parsedTotal) : fallback.total

  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(Math.ceil(total / pageSize), 1),
  }
}

export default function AdminUsersPage() {
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const [users, setUsers] = useState<UserData[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') ?? '')
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchParams.get('search') ?? '')
  const [activeTab, setActiveTab] = useState<'providers' | 'patients'>(
    searchParams.get('tab') === 'patients' ? 'patients' : 'providers'
  )
  const [accountState, setAccountState] = useState(searchParams.get('accountState') || 'all')
  const [reviewState, setReviewState] = useState(searchParams.get('reviewState') || 'all')
  const [page, setPage] = useState(parsePositiveInt(searchParams.get('page'), 1))
  const [reviewPage, setReviewPage] = useState(parsePositiveInt(searchParams.get('reviewPage'), 1))
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: parsePositiveInt(searchParams.get('pageSize'), 10),
    total: 0,
    totalPages: 1,
  })
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>([])
  const [reviewQueuePagination, setReviewQueuePagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: parsePositiveInt(searchParams.get('pageSize'), 10),
    total: 0,
    totalPages: 1,
  })
  const [counts, setCounts] = useState({ providers: 0, patients: 0 })

  const replaceUsersUrl = (updates: Record<string, string | null>) => {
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
    const timeout = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery)
    }, 300)

    return () => window.clearTimeout(timeout)
  }, [searchQuery])

  useEffect(() => {
    replaceUsersUrl({
      search: debouncedSearchQuery.trim() || null,
      page: '1',
      reviewPage: '1',
    })
  }, [debouncedSearchQuery])

  useEffect(() => {
    const p = parsePositiveInt(searchParams.get('reviewPage'), 1)
    setReviewPage(prev => (prev !== p ? p : prev))
  }, [searchParams])

  useEffect(() => {
    if (!user) return

    const fetchUsers = async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams({
          type: activeTab === 'providers' ? 'provider' : 'patient',
          page: String(page),
          pageSize: String(pagination.pageSize),
          reviewPage: String(reviewPage),
          reviewPageSize: String(pagination.pageSize),
          accountState,
        })

        if (debouncedSearchQuery.trim()) {
          params.set('search', debouncedSearchQuery.trim())
        }
        if (activeTab === 'providers' && reviewState !== 'all') {
          params.set('reviewState', reviewState)
        }

        const res = await adminFetch(`/api/admin/users?${params.toString()}`, user)
        if (res.ok) {
          const data = await res.json()
          setUsers(data.users || [])
          setPagination(
            normalizePaginationMeta(data.pagination, {
              page: 1,
              pageSize: pagination.pageSize,
              total: 0,
            })
          )
          setCounts(data.counts || { providers: 0, patients: 0 })
          setReviewQueue(data.reviewQueue || [])
          setReviewQueuePagination(
            normalizePaginationMeta(data.reviewQueuePagination, {
              page: 1,
              pageSize: pagination.pageSize,
              total: 0,
            })
          )
        }
      } catch (error) {
        console.error('Failed to fetch users:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchUsers()
  }, [
    user,
    activeTab,
    accountState,
    reviewState,
    page,
    reviewPage,
    debouncedSearchQuery,
    pagination.pageSize,
  ])

  const patients = activeTab === 'patients' ? users : []
  const providers = activeTab === 'providers' ? users : []
  const reviewQueueTitle =
    activeTab === 'patients' ? 'Patients Requiring Review' : 'Providers Requiring Review'
  const reviewQueueTotalPages = Math.max(
    Math.ceil(reviewQueuePagination.total / Math.max(reviewQueuePagination.pageSize, 1)),
    1
  )

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A'
    return new Date(dateString).toLocaleDateString()
  }

  const StatusIcon = ({ status }: { status: 'success' | 'warning' | 'error' }) => {
    if (status === 'success') {
      return <CheckCircle2 className="mr-1 inline-block h-4 w-4 text-green-500" />
    }

    if (status === 'warning') {
      return <AlertCircle className="mr-1 inline-block h-4 w-4 text-orange-500" />
    }

    return <XCircle className="mr-1 inline-block h-4 w-4 text-red-500" />
  }

  const renderAccountStatusBadge = (
    account: Pick<UserData, 'is_active' | 'onboarding_completed'>
  ) => {
    const status = getAdminAccountStatus(account)

    if (status === 'inactive') {
      return (
        <Badge variant="outline" className="border-gray-200 bg-gray-50 text-gray-600">
          Inactive
        </Badge>
      )
    }

    if (status === 'onboarding') {
      return (
        <Badge variant="outline" className="border-orange-200 bg-orange-50 text-orange-600">
          Onboarding
        </Badge>
      )
    }

    return (
      <Badge className="border-green-200 bg-green-100 text-green-800 hover:bg-green-200">
        Active
      </Badge>
    )
  }

  const renderReviewQueueCard = (spacingClassName?: string) => (
    <Card className={['relative overflow-hidden', spacingClassName].filter(Boolean).join(' ')}>
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Refreshing review queue...
          </div>
        </div>
      )}
      <CardHeader className="p-4 border-b">
        <CardTitle className="text-lg">{reviewQueueTitle}</CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        {reviewQueue.length > 0 ? (
          reviewQueue.map(reviewUser => (
            <div
              key={`review-${reviewUser.uid}`}
              className="flex items-center justify-between rounded-md border p-3"
            >
              <div>
                <p className="text-sm font-medium">
                  {reviewUser.first_name} {reviewUser.last_name}
                </p>
                <p className="text-xs text-muted-foreground">{reviewUser.email}</p>
              </div>
              <Link
                href={`/dashboard/admin/users/${reviewUser.uid}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                Review profile
              </Link>
            </div>
          ))
        ) : (
          <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            No {activeTab === 'patients' ? 'patients' : 'providers'} currently require review.
          </div>
        )}
        <div className="flex flex-col gap-3 border-t pt-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>
            Review queue page {reviewQueuePagination.page} of {reviewQueueTotalPages} (
            {reviewQueuePagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || reviewQueuePagination.page <= 1}
              onClick={() => {
                const nextPage = Math.max(reviewQueuePagination.page - 1, 1)
                setReviewPage(nextPage)
                replaceUsersUrl({ reviewPage: String(nextPage) })
              }}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || reviewQueuePagination.page >= reviewQueueTotalPages}
              onClick={() => {
                const nextPage = Math.min(reviewQueuePagination.page + 1, reviewQueueTotalPages)
                setReviewPage(nextPage)
                replaceUsersUrl({ reviewPage: String(nextPage) })
              }}
            >
              Next
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )

  if (loading && users.length === 0 && reviewQueue.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading users...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">User Management</h1>
          <p className="text-muted-foreground">
            Manage patients, providers, and their onboarding status.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading users...
            </div>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search users..."
              className="pl-8"
              disabled={loading}
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value)
                setPage(1)
                setReviewPage(1)
              }}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Account</span>
          <Select
            value={accountState}
            disabled={loading}
            onValueChange={value => {
              setAccountState(value)
              setPage(1)
              setReviewPage(1)
              replaceUsersUrl({
                accountState: value,
                page: '1',
                reviewPage: '1',
              })
            }}
          >
            <SelectTrigger size="sm" className="w-40">
              <SelectValue placeholder="All Accounts" />
            </SelectTrigger>
            <SelectContent>
              {ACCOUNT_FILTER_OPTIONS.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {activeTab === 'providers' && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Review</span>
            <Select
              value={reviewState}
              disabled={loading}
              onValueChange={value => {
                setReviewState(value)
                setPage(1)
                setReviewPage(1)
                replaceUsersUrl({
                  reviewState: value,
                  page: '1',
                  reviewPage: '1',
                })
              }}
            >
              <SelectTrigger size="sm" className="w-40">
                <SelectValue placeholder="All Providers" />
              </SelectTrigger>
              <SelectContent>
                {REVIEW_FILTER_OPTIONS.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Rows per page</span>
          <Select
            value={String(pagination.pageSize)}
            disabled={loading}
            onValueChange={value => {
              setPagination(current => ({ ...current, pageSize: Number(value) }))
              setPage(1)
              setReviewPage(1)
              replaceUsersUrl({
                pageSize: value,
                page: '1',
                reviewPage: '1',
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

      <Tabs
        value={activeTab}
        onValueChange={value => {
          setActiveTab(value as 'providers' | 'patients')
          if (value !== 'providers') {
            setReviewState('all')
          }
          setPage(1)
          setReviewPage(1)
          replaceUsersUrl({
            tab: value,
            reviewState: value === 'providers' ? reviewState : null,
            page: '1',
            reviewPage: '1',
          })
        }}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-2 md:w-auto">
          <TabsTrigger value="providers" disabled={loading}>
            Providers ({counts.providers})
          </TabsTrigger>
          <TabsTrigger value="patients" disabled={loading}>
            Patients ({counts.patients})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="providers" className="mt-4">
          {renderReviewQueueCard('mb-4')}

          <Card className="relative overflow-hidden">
            {loading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
                <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Refreshing providers...
                </div>
              </div>
            )}
            <CardHeader className="p-4 border-b">
              <CardTitle className="text-lg">Providers List</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-muted-foreground uppercase bg-muted/50">
                  <tr>
                    <th className="px-6 py-3">Name / Email</th>
                    <th className="px-6 py-3 text-center">NPI</th>
                    <th className="px-6 py-3 text-center">Stripe</th>
                    <th className="px-6 py-3 text-center">Calendar</th>
                    <th className="px-6 py-3 text-center">Completion</th>
                    <th className="px-6 py-3 text-center">Cancel / No-show</th>
                    <th className="px-6 py-3 text-center">Payment Issues</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.length > 0 ? (
                    providers.map(provider => (
                      <tr key={provider.uid} className="border-b last:border-0 hover:bg-muted/30">
                        <td className="px-6 py-4">
                          <Link
                            href={`/dashboard/admin/users/${provider.uid}`}
                            className="font-medium hover:underline"
                          >
                            {provider.first_name} {provider.last_name}
                          </Link>
                          <div className="text-muted-foreground text-xs">{provider.email}</div>
                        </td>
                        <td className="px-6 py-4 text-center">
                          {(() => {
                            const npiState = getProviderNpiState(provider.provider_details)

                            return (
                              <div className="flex flex-col items-center gap-1">
                                <StatusIcon
                                  status={
                                    npiState === 'verified'
                                      ? 'success'
                                      : npiState === 'on_file'
                                        ? 'warning'
                                        : 'error'
                                  }
                                />
                                <span className="text-[11px] text-muted-foreground normal-case">
                                  {npiState === 'verified'
                                    ? 'VERIFIED'
                                    : npiState === 'on_file'
                                      ? 'ON FILE'
                                      : 'MISSING'}
                                </span>
                              </div>
                            )
                          })()}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <StatusIcon
                              status={
                                provider.provider_details?.stripe_connected ? 'success' : 'error'
                              }
                            />
                            <span className="text-[11px] text-muted-foreground normal-case">
                              {provider.provider_details?.stripe_status
                                ?.replace(/_/g, ' ')
                                ?.toUpperCase() || 'NOT CONNECTED'}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <StatusIcon
                            status={
                              provider.provider_details?.calendar_synced ? 'success' : 'error'
                            }
                          />
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className="text-sm font-medium">
                            {provider.provider_details?.session_metrics?.completion_rate ?? 0}%
                          </span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className="text-sm font-medium text-orange-600">
                            {provider.provider_details?.session_metrics?.cancel_or_no_show_rate ??
                              0}
                            %
                          </span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          {(() => {
                            const failedCharges =
                              provider.provider_details?.payment_issues?.failed_charges ?? 0
                            const activeDisputes =
                              provider.provider_details?.payment_issues?.active_disputes ?? 0
                            const totalIssues = getProviderPaymentIssueCount(
                              provider.provider_details?.payment_issues
                            )

                            return (
                              <div className="flex flex-col items-center gap-1">
                                <span
                                  className={`text-sm font-medium ${
                                    totalIssues > 0 ? 'text-red-600' : 'text-muted-foreground'
                                  }`}
                                >
                                  {totalIssues}
                                </span>
                                <span className="text-[11px] text-muted-foreground normal-case">
                                  {failedCharges} failed / {activeDisputes} disputes
                                </span>
                              </div>
                            )
                          })()}
                        </td>
                        <td className="px-6 py-4">{renderAccountStatusBadge(provider)}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {formatDate(provider.created_at)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={9} className="px-6 py-8 text-center text-muted-foreground">
                        <UserIcon className="mx-auto h-8 w-8 mb-2 opacity-50" />
                        No providers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="patients" className="mt-4">
          {renderReviewQueueCard('mb-4')}

          <Card className="relative overflow-hidden">
            {loading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
                <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Refreshing patients...
                </div>
              </div>
            )}
            <CardHeader className="p-4 border-b">
              <CardTitle className="text-lg">Patients List</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-muted-foreground uppercase bg-muted/50">
                  <tr>
                    <th className="px-6 py-3">Name / Email</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.length > 0 ? (
                    patients.map(patient => (
                      <tr key={patient.uid} className="border-b last:border-0 hover:bg-muted/30">
                        <td className="px-6 py-4">
                          <Link
                            href={`/dashboard/admin/users/${patient.uid}`}
                            className="font-medium hover:underline"
                          >
                            {patient.first_name} {patient.last_name}
                          </Link>
                          <div className="text-muted-foreground text-xs">{patient.email}</div>
                        </td>
                        <td className="px-6 py-4">{renderAccountStatusBadge(patient)}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {formatDate(patient.created_at)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="px-6 py-8 text-center text-muted-foreground">
                        <UserIcon className="mx-auto h-8 w-8 mb-2 opacity-50" />
                        No patients found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="flex flex-col gap-3 border-t pt-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>
          Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total{' '}
          {activeTab})
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || pagination.page <= 1}
            onClick={() => {
              const nextPage = Math.max(pagination.page - 1, 1)
              setPage(nextPage)
              replaceUsersUrl({ page: String(nextPage) })
            }}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || pagination.page >= pagination.totalPages}
            onClick={() => {
              const nextPage = Math.min(pagination.page + 1, pagination.totalPages)
              setPage(nextPage)
              replaceUsersUrl({ page: String(nextPage) })
            }}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  )
}
