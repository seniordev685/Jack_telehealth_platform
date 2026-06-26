'use client'

import { memo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ArrowRight, CreditCard, Receipt, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useDashboardData } from '@/lib/contexts/dashboard-data'

const BillingOverviewComponent = () => {
  const { billing, loading } = useDashboardData()

  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground">Billing</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <CardTitle className="text-foreground">Billing</CardTitle>
        <Button variant="ghost" size="sm" asChild className="w-fit">
          <Link href="/dashboard/patient/billing">
            View all
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {billing.nextPayment && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-lg bg-muted/50">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 shrink-0">
                <CreditCard className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Next Payment</p>
                <p className="text-xs text-muted-foreground">Due {billing.nextPayment.dueDate}</p>
              </div>
            </div>
            <p className="text-lg font-semibold text-foreground shrink-0">
              ${billing.nextPayment.amount.toFixed(2)}
            </p>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">Recent Transactions</p>
          {billing.recentTransactions.map(transaction => (
            <div
              key={transaction.id}
              className="flex items-start sm:items-center justify-between gap-2 py-2 border-b border-border last:border-0"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Receipt className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-sm text-muted-foreground truncate">
                  {transaction.description}
                </span>
              </div>
              <span className="text-sm font-medium text-foreground shrink-0">
                ${transaction.amount.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export const BillingOverview = memo(BillingOverviewComponent)
