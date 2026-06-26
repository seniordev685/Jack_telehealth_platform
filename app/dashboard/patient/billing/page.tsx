'use client'

import { useState, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CreditCard,
  Download,
  Receipt,
  Shield,
  Plus,
  Trash2,
  Edit,
  RefreshCcw,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { format, parse, addDays } from 'date-fns'
import { useAuth } from '@/lib/auth/context'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { PaymentMethodForm } from '@/components/stripe/payment-method-form'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface Transaction {
  id: number | string
  billingId?: string | number
  appointmentId?: string
  appointmentDate?: string
  description: string
  date: string
  amount: string
  status: 'paid' | 'pending' | 'failed' | 'refunded'
  insurance: string
  copay: string
  timestamp: Date
  refundEligible?: boolean
  refundDeadline?: string
}

interface PaymentMethod {
  id: number
  type: string
  last4: string
  expiry: string
  isDefault: boolean
  cardholderName?: string
}

interface BillingApiResponse {
  transactions?: Array<{
    id?: string | number
    description?: string
    date?: string
    amount?: string
    status?: string
    insurance?: string
    copay?: string
    timestamp?: string | Date
  }>
  paymentMethods?: Array<{
    id: string | number
    type?: string
    last4?: string
    expiry?: string
    isDefault?: boolean
    cardholderName?: string
  }>
  summary?: {
    nextPaymentDue?: string
    nextPaymentDate?: string
    yearToDate?: number | string
    sessionCount?: number | string
    insurance?: string
    insuranceStatus?: string
  }
}

interface TransactionRow {
  id?: string | number
  billingId?: string | number
  appointmentId?: string
  appointmentDate?: string
  description?: string
  date?: string
  amount?: string
  status?: string
  insurance?: string
  copay?: string
  timestamp?: string | Date
  refundEligible?: boolean
  refundDeadline?: string
}

interface PaymentMethodRow {
  id: string | number
  type?: string
  last4?: string
  expiry?: string
  isDefault?: boolean
  cardholderName?: string
}

export default function BillingPage() {
  const { user } = useAuth()
  const searchParams = useSearchParams()
  const defaultTab = searchParams.get('tab') ?? 'transactions'
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([])
  const [billingSummary, setBillingSummary] = useState({
    nextPaymentDue: '$0.00',
    nextPaymentDate: '',
    yearToDate: 0,
    sessionCount: 0,
    insurance: '',
    insuranceStatus: '',
  })
  const [loading, setLoading] = useState(true)
  const [deletingCardId, setDeletingCardId] = useState<number | null>(null)
  const [showAddCardDialog, setShowAddCardDialog] = useState(false)
  const [showEditCardDialog, setShowEditCardDialog] = useState(false)
  const [editingCard, setEditingCard] = useState<PaymentMethod | null>(null)
  const [cardForm, setCardForm] = useState({
    cardNumber: '',
    expiry: '',
    cvv: '',
    cardholderName: '',
    type: 'Visa',
  })

  // Refund state
  const [showRefundDialog, setShowRefundDialog] = useState(false)
  const [refundingTransaction, setRefundingTransaction] = useState<Transaction | null>(null)
  const [refundForm, setRefundForm] = useState({
    reason: 'requested_by_customer',
    customReason: '',
    confirmText: '',
  })
  const [isRefunding, setIsRefunding] = useState(false)

  useEffect(() => {
    const fetchBillingData = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        let billingData: BillingApiResponse | null = null

        const billingResponse = await fetch(`/api/billing?uid=${encodeURIComponent(user.uid)}`, {
          credentials: 'include',
        })

        if (billingResponse.ok) {
          billingData = await billingResponse.json()

          if (billingData) {
            const fetchedTransactions: Transaction[] = (billingData.transactions || []).map(
              (txn: TransactionRow, idx: number) => ({
                id: txn.id ? (typeof txn.id === 'string' ? txn.id : String(txn.id)) : idx + 1,
                billingId: txn.billingId,
                appointmentId: txn.appointmentId,
                appointmentDate: txn.appointmentDate,
                description: txn.description || '',
                date: txn.date || '',
                amount: txn.amount || '$0.00',
                status: (txn.status || 'pending') as 'paid' | 'pending' | 'failed' | 'refunded',
                insurance: txn.insurance || '',
                copay: txn.copay || '$0.00',
                timestamp: txn.timestamp ? new Date(txn.timestamp) : new Date(),
                refundEligible: txn.refundEligible,
                refundDeadline: txn.refundDeadline,
              })
            )

            setTransactions(fetchedTransactions)

            if (billingData.summary) {
              setBillingSummary({
                nextPaymentDue: billingData.summary.nextPaymentDue || '$0.00',
                nextPaymentDate: billingData.summary.nextPaymentDate || '',
                yearToDate: Number(billingData.summary.yearToDate || 0),
                sessionCount: Number(billingData.summary.sessionCount || 0),
                insurance: billingData.summary.insurance || '',
                insuranceStatus: billingData.summary.insuranceStatus || '',
              })
            }
          }
        }

        let paymentMethods: PaymentMethod[] = []
        try {
          const token = await user.getIdToken()
          const paymentMethodsResponse = await fetch('/api/stripe/payment-methods/list', {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          })

          if (paymentMethodsResponse.ok) {
            const paymentMethodsData = await paymentMethodsResponse.json()
            paymentMethods = (paymentMethodsData.paymentMethods || []).map(
              (pm: PaymentMethodRow) => ({
                id:
                  typeof pm.id === 'number' ? pm.id : Number(String(pm.id).replace(/\D/g, '')) || 0,
                type: pm.type || '',
                last4: pm.last4 || '',
                expiry: pm.expiry || '',
                isDefault: pm.isDefault || false,
                cardholderName: pm.cardholderName || '',
              })
            )
          } else {
            if (billingData && billingData.paymentMethods) {
              paymentMethods = (billingData.paymentMethods || []).map((pm: PaymentMethodRow) => ({
                id:
                  typeof pm.id === 'number' ? pm.id : Number(String(pm.id).replace(/\D/g, '')) || 0,
                type: pm.type || '',
                last4: pm.last4 || '',
                expiry: pm.expiry || '',
                isDefault: pm.isDefault || false,
                cardholderName: pm.cardholderName || '',
              }))
            }
          }
        } catch (stripeError) {
          console.warn('Error fetching payment methods from Stripe, using fallback:', stripeError)
          if (billingData && billingData.paymentMethods) {
            paymentMethods = (billingData.paymentMethods || []).map((pm: PaymentMethodRow) => ({
              id: typeof pm.id === 'number' ? pm.id : Number(String(pm.id).replace(/\D/g, '')) || 0,
              type: pm.type || '',
              last4: pm.last4 || '',
              expiry: pm.expiry || '',
              isDefault: pm.isDefault || false,
              cardholderName: pm.cardholderName || '',
            }))
          }
        }

        setPaymentMethods(paymentMethods)
      } catch (error) {
        console.error('Error fetching billing data:', error)
        setTransactions([])
        setPaymentMethods([])
      } finally {
        setLoading(false)
      }
    }

    fetchBillingData()
  }, [user?.uid])

  const billingData = useMemo(() => {
    let nextPaymentDate: Date
    if (billingSummary.nextPaymentDate) {
      const parsed = parse(billingSummary.nextPaymentDate, 'MMM d, yyyy', new Date())
      nextPaymentDate = isNaN(parsed.getTime()) ? addDays(new Date(), 7) : parsed
    } else {
      nextPaymentDate = addDays(new Date(), 7)
    }

    return {
      nextPaymentDue: billingSummary.nextPaymentDue,
      nextPaymentDate,
      yearToDate: billingSummary.yearToDate,
      sessionCount: billingSummary.sessionCount,
      insurance: billingSummary.insurance,
      insuranceStatus: billingSummary.insuranceStatus,
    }
  }, [billingSummary])

  const handleExportTransactions = () => {
    const csvContent = [
      ['Date', 'Description', 'Amount', 'Status', 'Insurance', 'Payment Method'].join(','),
      ...transactions.map(t =>
        [t.date, t.description, t.amount, t.status, t.insurance, `Co-pay via ${t.insurance}`].join(
          ','
        )
      ),
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `transactions-${format(new Date(), 'yyyy-MM-dd')}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleDownloadReceipt = (transaction: Transaction) => {
    const receiptContent = `
RECEIPT
Jack Teletherapy

Transaction ID: ${transaction.id}
Date: ${transaction.date}
Description: ${transaction.description}
Amount: ${transaction.amount}
Status: ${transaction.status.toUpperCase()}
Payment Method: Co-pay via ${transaction.insurance}

Thank you for your payment!
    `.trim()

    const blob = new Blob([receiptContent], { type: 'text/plain' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute(
      'download',
      `receipt-${transaction.id}-${format(transaction.timestamp, 'yyyy-MM-dd')}.txt`
    )
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleAddCardSuccess = async () => {
    setShowAddCardDialog(false)
    if (user?.uid) {
      try {
        const token = await user.getIdToken()
        const response = await fetch('/api/stripe/payment-methods/list', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        if (response.ok) {
          const data = await response.json()
          setPaymentMethods(
            (data.paymentMethods || []).map((pm: PaymentMethodRow) => ({
              id: Number(pm.id) || pm.id,
              type: pm.type,
              last4: pm.last4,
              expiry: pm.expiry,
              isDefault: pm.isDefault || false,
              cardholderName: pm.cardholderName || '',
            }))
          )
        }
      } catch (error) {
        console.error('Error reloading payment methods:', error)
      }
    }
    toast.success('Payment method added successfully!')
  }

  const handleEditCard = async () => {
    if (!user?.uid || !editingCard) {
      toast.error('You must be signed in to edit a payment method')
      return
    }

    if (!cardForm.expiry || !cardForm.cardholderName) {
      toast.error('Please fill in all required fields')
      return
    }

    try {
      const response = await fetch('/api/payment-methods', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: editingCard.id,
          uid: user.uid,
          expiry: cardForm.expiry,
          cardholderName: cardForm.cardholderName,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to update payment method')
      }

      const fetchResponse = await fetch(`/api/payment-methods?uid=${encodeURIComponent(user.uid)}`)
      const fetchResult = await fetchResponse.json()

      if (fetchResult.paymentMethods) {
        setPaymentMethods(
          fetchResult.paymentMethods.map((pm: PaymentMethodRow) => ({
            id: Number(pm.id) || pm.id,
            type: pm.type,
            last4: pm.last4,
            expiry: pm.expiry,
            isDefault: pm.isDefault || false,
            cardholderName: pm.cardholderName || '',
          }))
        )
      }

      setShowEditCardDialog(false)
      setEditingCard(null)
      setCardForm({
        cardNumber: '',
        expiry: '',
        cvv: '',
        cardholderName: '',
        type: 'Visa',
      })
      toast.success('Card updated successfully!')
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to update card. Please try again.'
      console.error('Error updating card:', error)
      toast.error(errorMessage)
    }
  }

  const handleDeleteCard = async (cardId: number) => {
    if (!user?.uid) {
      toast.error('You must be signed in to delete a payment method')
      return
    }

    if (!confirm('Are you sure you want to delete this payment method?')) {
      return
    }

    setDeletingCardId(cardId)
    try {
      const token = await user.getIdToken()
      const response = await fetch(`/api/stripe/payment-methods/delete?id=${cardId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to delete payment method')
      }

      const fetchResponse = await fetch('/api/stripe/payment-methods/list', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (fetchResponse.ok) {
        const fetchResult = await fetchResponse.json()
        if (fetchResult.paymentMethods) {
          setPaymentMethods(
            fetchResult.paymentMethods.map((pm: PaymentMethodRow) => ({
              id: Number(pm.id) || pm.id,
              type: pm.type,
              last4: pm.last4,
              expiry: pm.expiry,
              isDefault: pm.isDefault || false,
              cardholderName: pm.cardholderName || '',
            }))
          )
        }
      }

      toast.success('Payment method deleted successfully!')
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to delete card. Please try again.'
      console.error('Error deleting card:', error)
      toast.error(errorMessage)
    } finally {
      setDeletingCardId(null)
    }
  }

  const handleSetDefault = async (cardId: number) => {
    if (!user?.uid) {
      toast.error('You must be signed in to set a default payment method')
      return
    }

    try {
      const response = await fetch('/api/payment-methods', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: cardId,
          uid: user.uid,
          isDefault: true,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to set default payment method')
      }

      const fetchResponse = await fetch(`/api/payment-methods?uid=${encodeURIComponent(user.uid)}`)
      const fetchResult = await fetchResponse.json()

      if (fetchResult.paymentMethods) {
        setPaymentMethods(
          fetchResult.paymentMethods.map((pm: PaymentMethodRow) => ({
            id: Number(pm.id) || pm.id,
            type: pm.type,
            last4: pm.last4,
            expiry: pm.expiry,
            isDefault: pm.isDefault || false,
            cardholderName: pm.cardholderName || '',
          }))
        )
      }

      toast.success('Default payment method updated!')
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to set default card. Please try again.'
      console.error('Error setting default card:', error)
      toast.error(errorMessage)
    }
  }

  const openEditDialog = (card: PaymentMethod) => {
    setEditingCard(card)
    setCardForm({
      cardNumber: '',
      expiry: card.expiry,
      cvv: '',
      cardholderName: card.cardholderName || '',
      type: card.type,
    })
    setShowEditCardDialog(true)
  }

  const _formatCardNumber = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '')
    const matches = v.match(/\d{4,16}/g)
    const match = (matches && matches[0]) || ''
    const parts = []
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4))
    }
    if (parts.length) {
      return parts.join(' ')
    } else {
      return v
    }
  }

  const _detectCardType = (cardNumber: string): string => {
    const number = cardNumber.replace(/\s/g, '')
    if (/^4/.test(number)) return 'Visa'
    if (/^5[1-5]/.test(number)) return 'Mastercard'
    if (/^3[47]/.test(number)) return 'American Express'
    if (/^6/.test(number)) return 'Discover'
    return 'Visa'
  }

  // Refund handler
  const handleRequestRefund = async () => {
    if (!user?.uid || !refundingTransaction) {
      toast.error('You must be signed in to request a refund')
      return
    }

    if (refundForm.confirmText !== 'REFUND') {
      toast.error('Please type "REFUND" to confirm')
      return
    }

    if (!refundingTransaction.billingId && !refundingTransaction.appointmentId) {
      toast.error('Transaction ID not found. Please contact support.')
      return
    }

    setIsRefunding(true)

    try {
      const token = await user.getIdToken()
      const refundReason =
        refundForm.reason === 'other' ? refundForm.customReason : refundForm.reason

      const response = await fetch('/api/payments/refund', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transactionId: refundingTransaction.billingId,
          appointmentId: refundingTransaction.appointmentId,
          reason: refundReason || 'requested_by_customer',
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to process refund')
      }

      toast.success(
        data.message ||
          'Refund processed successfully! The amount will be returned to your original payment method within 5-10 business days.'
      )

      // Update transactions list to reflect refund
      setTransactions(
        transactions.map(t =>
          t.id === refundingTransaction.id
            ? { ...t, status: 'refunded' as const, refundEligible: false }
            : t
        )
      )

      setShowRefundDialog(false)
      setRefundingTransaction(null)
      setRefundForm({
        reason: 'requested_by_customer',
        customReason: '',
        confirmText: '',
      })

      // Refresh billing data
      const billingResponse = await fetch(`/api/billing?uid=${encodeURIComponent(user.uid)}`, {
        credentials: 'include',
      })
      if (billingResponse.ok) {
        const billingData = await billingResponse.json()
        const fetchedTransactions = (billingData.transactions || []).map(
          (txn: TransactionRow, idx: number) => ({
            id: txn.id ? (typeof txn.id === 'string' ? txn.id : String(txn.id)) : idx + 1,
            billingId: txn.billingId,
            appointmentId: txn.appointmentId,
            appointmentDate: txn.appointmentDate,
            description: txn.description || '',
            date: txn.date || '',
            amount: txn.amount || '$0.00',
            status: txn.status || 'pending',
            insurance: txn.insurance || '',
            copay: txn.copay || '$0.00',
            timestamp: txn.timestamp ? new Date(txn.timestamp) : new Date(),
            refundEligible: txn.refundEligible || false,
            refundDeadline: txn.refundDeadline,
          })
        )
        setTransactions(fetchedTransactions)
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to process refund. Please contact support.'
      console.error('Error requesting refund:', error)
      toast.error(errorMessage)
    } finally {
      setIsRefunding(false)
    }
  }

  const openRefundDialog = (transaction: Transaction) => {
    if (!transaction.refundEligible) {
      toast.error('This transaction is not eligible for refund')
      return
    }

    setRefundingTransaction(transaction)
    setRefundForm({
      reason: 'requested_by_customer',
      customReason: '',
      confirmText: '',
    })
    setShowRefundDialog(true)
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Billing</h1>
          <p className="text-muted-foreground">Manage your payments and view billing history.</p>
        </div>
        <div className="flex items-center justify-center h-[calc(100vh-14rem)]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading billing data...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Billing</h1>
        <p className="text-muted-foreground">Manage your payments and view billing history.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <CreditCard className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Next Payment Due</p>
                <p className="text-2xl font-bold text-foreground">{billingData.nextPaymentDue}</p>
                <p className="text-xs text-muted-foreground">
                  Due {format(billingData.nextPaymentDate, 'MMM d, yyyy')}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/10">
                <Receipt className="h-6 w-6 text-accent" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Year to Date</p>
                <p className="text-2xl font-bold text-foreground">
                  ${billingData.yearToDate.toFixed(2)}
                </p>
                <p className="text-xs text-muted-foreground">{billingData.sessionCount} sessions</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-chart-4/10">
                <Shield className="h-6 w-6 text-chart-4" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Insurance</p>
                <p className="text-2xl font-bold text-foreground">{billingData.insurance}</p>
                <p className="text-xs text-muted-foreground">{billingData.insuranceStatus}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="payment-methods">Payment Methods</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="mt-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Transaction History</CardTitle>
              <Button variant="outline" size="sm" onClick={handleExportTransactions}>
                <Download className="mr-2 h-4 w-4" />
                Export
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {transactions.map(transaction => (
                  <div
                    key={transaction.id}
                    className="flex items-center justify-between p-4 rounded-lg border border-border"
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                        <Receipt className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div>
                        <p className="font-medium text-foreground">{transaction.description}</p>
                        <p className="text-sm text-muted-foreground">{transaction.date}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="font-medium text-foreground">{transaction.copay}</p>
                        <p className="text-xs text-muted-foreground">
                          Co-pay via {transaction.insurance}
                        </p>
                        {transaction.refundEligible && transaction.refundDeadline && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            Refund until {transaction.refundDeadline}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant="secondary"
                        className={
                          transaction.status === 'paid'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400'
                            : transaction.status === 'refunded'
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400'
                              : transaction.status === 'failed'
                                ? 'bg-gray-100 text-gray-700 dark:bg-gray-900/20 dark:text-gray-400'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                        }
                      >
                        {transaction.status.charAt(0).toUpperCase() + transaction.status.slice(1)}
                      </Badge>
                      {transaction.status === 'paid' && transaction.refundEligible && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openRefundDialog(transaction)}
                          title="Request refund"
                          className="text-amber-600 hover:text-amber-700 border-amber-200 hover:bg-amber-50 dark:border-amber-900 dark:hover:bg-amber-950"
                        >
                          <RefreshCcw className="h-4 w-4 mr-1" />
                          Refund
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownloadReceipt(transaction)}
                        title="Download receipt"
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payment-methods" className="mt-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Payment Methods</CardTitle>
              <Dialog open={showAddCardDialog} onOpenChange={setShowAddCardDialog}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="mr-2 h-4 w-4" />
                    Add Card
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[500px]">
                  <DialogHeader>
                    <DialogTitle>Add Payment Method</DialogTitle>
                    <DialogDescription>
                      Add a new credit or debit card to your account securely.
                    </DialogDescription>
                  </DialogHeader>
                  <PaymentMethodForm
                    onSuccess={handleAddCardSuccess}
                    onCancel={() => setShowAddCardDialog(false)}
                    setAsDefault={paymentMethods.length === 0}
                  />
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {paymentMethods.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No payment methods added yet.</p>
                  <p className="text-sm mt-2">Click "Add Card" to add a payment method.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {paymentMethods.map(method => (
                    <div
                      key={method.id}
                      className="flex items-center justify-between p-4 rounded-lg border border-border"
                    >
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-foreground">
                          <CreditCard className="h-5 w-5 text-background" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">
                            {method.type} ending in {method.last4}
                          </p>
                          <p className="text-sm text-muted-foreground">Expires {method.expiry}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {method.isDefault ? (
                          <Badge variant="secondary">Default</Badge>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSetDefault(method.id)}
                          >
                            Set as Default
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => openEditDialog(method)}>
                          <Edit className="h-4 w-4 mr-1" />
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteCard(method.id)}
                          disabled={deletingCardId === method.id}
                          className="text-destructive hover:text-destructive"
                        >
                          {deletingCardId === method.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Refund Dialog */}
      <Dialog open={showRefundDialog} onOpenChange={setShowRefundDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Request Refund</DialogTitle>
            <DialogDescription>
              Request a refund for your payment. The amount will be returned to your original
              payment method.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {refundingTransaction && (
              <>
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    <p className="font-medium">{refundingTransaction.description}</p>
                    <p className="text-sm mt-1">Amount: {refundingTransaction.copay}</p>
                    <p className="text-sm">Date: {refundingTransaction.date}</p>
                    {refundingTransaction.refundDeadline && (
                      <p className="text-sm text-amber-600 dark:text-amber-400 mt-2">
                        Refund deadline: {refundingTransaction.refundDeadline}
                      </p>
                    )}
                  </AlertDescription>
                </Alert>

                <div className="space-y-2">
                  <Label htmlFor="refund-reason">Reason for Refund</Label>
                  <Select
                    value={refundForm.reason}
                    onValueChange={value => setRefundForm({ ...refundForm, reason: value })}
                  >
                    <SelectTrigger id="refund-reason">
                      <SelectValue placeholder="Select a reason" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="requested_by_customer">Personal reason</SelectItem>
                      <SelectItem value="duplicate">Duplicate charge</SelectItem>
                      <SelectItem value="fraudulent">Unauthorized charge</SelectItem>
                      <SelectItem value="provider_cancelled">Provider cancelled</SelectItem>
                      <SelectItem value="technical_issue">
                        Technical issue during session
                      </SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {refundForm.reason === 'other' && (
                  <div className="space-y-2">
                    <Label htmlFor="custom-reason">Please describe the reason</Label>
                    <Textarea
                      id="custom-reason"
                      placeholder="Enter your reason for requesting a refund..."
                      value={refundForm.customReason}
                      onChange={e => setRefundForm({ ...refundForm, customReason: e.target.value })}
                      rows={3}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="confirm-refund">
                    Type <span className="font-bold">REFUND</span> to confirm
                  </Label>
                  <Input
                    id="confirm-refund"
                    placeholder="Type REFUND"
                    value={refundForm.confirmText}
                    onChange={e => setRefundForm({ ...refundForm, confirmText: e.target.value })}
                    className="font-mono uppercase"
                  />
                </div>

                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    <p className="font-medium mb-1">Important:</p>
                    <ul className="list-disc list-inside space-y-1 text-xs">
                      <li>Refunds are processed within 5-10 business days</li>
                      <li>The amount will be returned to your original payment method</li>
                      <li>Your appointment will be cancelled if a full refund is processed</li>
                      <li>This action cannot be undone</li>
                    </ul>
                  </AlertDescription>
                </Alert>
              </>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowRefundDialog(false)
                setRefundingTransaction(null)
                setRefundForm({
                  reason: 'requested_by_customer',
                  customReason: '',
                  confirmText: '',
                })
              }}
              disabled={isRefunding}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRequestRefund}
              disabled={isRefunding || refundForm.confirmText !== 'REFUND'}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {isRefunding ? (
                <>
                  <span className="animate-spin mr-2">⏳</span>
                  Processing...
                </>
              ) : (
                <>
                  <RefreshCcw className="mr-2 h-4 w-4" />
                  Request Refund
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Card Dialog */}
      <Dialog open={showEditCardDialog} onOpenChange={setShowEditCardDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Payment Method</DialogTitle>
            <DialogDescription>Update your payment method information.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-cardholder">Cardholder Name</Label>
              <Input
                id="edit-cardholder"
                placeholder="John Doe"
                value={cardForm.cardholderName}
                onChange={e => setCardForm({ ...cardForm, cardholderName: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-expiry">Expiry Date</Label>
              <Input
                id="edit-expiry"
                placeholder="MM/YY"
                value={cardForm.expiry}
                onChange={e => {
                  let value = e.target.value.replace(/\D/g, '')
                  if (value.length >= 2) {
                    value = value.slice(0, 2) + '/' + value.slice(2, 4)
                  }
                  setCardForm({ ...cardForm, expiry: value })
                }}
                maxLength={5}
              />
            </div>
            {editingCard && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground">
                  {editingCard.type} ending in {editingCard.last4}
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditCardDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleEditCard}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
