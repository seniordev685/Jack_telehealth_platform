import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { startOfMonth, endOfMonth, subMonths } from 'date-fns'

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

interface EarningsApiResponse {
  transactions: Transaction[]
  payouts: Payout[]
  stats: {
    thisMonth: number
    lastMonth: number
    pending: number
    available: number
    growthPercent: string
    sessionCount: number
    avgDaysToPayment: number
    collectionRate: number
    pendingPaymentsCount: number
  }
}

interface EarningsAppointmentRow {
  billing_amount?: string | null
  copay_amount?: string | null
  payment_status?: string | null
  scheduled_at: Date | string
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Provider Earnings DB query timeout after ${ms}ms: ${label}`)
      reject(err)
    }, ms)

    promise
      .then(value => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')
  const month = url.searchParams.get('month') || 'current'

  if (!providerId) {
    return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
  }

  // Check if DATABASE_URL is configured
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured')
    return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
  }

  try {
    const pool = getPool()

    // Calculate date range for selected month (for transactions list)
    const selectedDate = month === 'current' ? new Date() : new Date(month + '-01')
    const monthStart = startOfMonth(selectedDate)
    const monthEnd = endOfMonth(selectedDate)

    // Calculate date range for stats (always current month and last month)
    const now = new Date()
    const thisMonthStart = startOfMonth(now)
    const thisMonthEnd = endOfMonth(now)
    const lastMonthStart = startOfMonth(subMonths(now, 1))
    const lastMonthEnd = endOfMonth(subMonths(now, 1))

    // Fetch paid appointments with patient info, payment details, and billing info for selected month
    // Include both completed and paid appointments
    const transactionsQuery = `
      SELECT 
        a.id,
        a.appointment_id,
        a.scheduled_at,
        a.copay_amount,
        a.payment_status,
        a.status,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        pp.primary_insurance,
        pb.amount as billing_amount,
        pb.copay_amount as billing_copay
      FROM appointments a
      INNER JOIN users u ON a.patient_id = u.uid
      LEFT JOIN patient_profiles pp ON a.patient_id = pp.patient_id
      LEFT JOIN patient_billing pb ON pb.appointment_id = a.id
      WHERE a.provider_id = $1
        AND a.payment_status = 'paid'
        AND a.scheduled_at >= $2
        AND a.scheduled_at <= $3
      ORDER BY a.scheduled_at DESC
    `

    const transactionsResult = await withTimeout(
      pool.query(transactionsQuery, [providerId, monthStart, monthEnd]),
      10000,
      'fetch_transactions'
    )

    // Calculate provider earnings from full session price (not just copay)
    const transactions: Transaction[] = transactionsResult.rows.map(row => {
      const patientName = row.patient_name || row.patient_first_name || 'Patient'

      // Get full session price from billing table, fallback to copay
      const fullSessionPrice = parseFloat(row.billing_amount || row.copay_amount || '0') || 0

      // Calculate provider earnings (full price - 10% platform fee)
      const platformFee = Math.round(fullSessionPrice * 0.1 * 100) / 100
      const providerEarnings = fullSessionPrice - platformFee

      // Get copay for display purposes
      const copayAmount = parseFloat(row.billing_copay || row.copay_amount || '0') || 0

      return {
        id: row.appointment_id || row.id.toString(),
        patient: patientName,
        date: new Date(row.scheduled_at).toISOString().split('T')[0],
        amount: providerEarnings, // ✅ Provider earnings, not copay
        type: 'Session',
        status: row.payment_status || 'pending',
        insurance: row.primary_insurance || undefined,
        copay: copayAmount, // ✅ Show copay for reference
        timestamp: new Date(row.scheduled_at),
      }
    })

    // Fetch provider earnings from provider_ledger (where entry_type = 'session')
    // This gives us the actual provider earnings amount
    // PRIORITY: Use provider_ledger as primary source since it has the correct earnings amount
    const ledgerQuery = `
      SELECT 
        pl.ledger_entry_id,
        pl.amount,
        pl.status,
        pl.created_at,
        a.appointment_id,
        a.scheduled_at,
        a.payment_status,
        u.display_name as patient_name,
        u.first_name as patient_first_name,
        u.last_name as patient_last_name,
        pp.primary_insurance,
        a.copay_amount,
        pb.amount as billing_amount,
        pb.copay_amount as billing_copay
      FROM provider_ledger pl
      INNER JOIN appointments a ON pl.appointment_id = a.id
      INNER JOIN users u ON a.patient_id = u.uid
      LEFT JOIN patient_profiles pp ON a.patient_id = pp.patient_id
      LEFT JOIN patient_billing pb ON pb.appointment_id = a.id
      WHERE pl.provider_id = $1
        AND pl.entry_type = 'session'
        AND a.scheduled_at >= $2
        AND a.scheduled_at <= $3
      ORDER BY a.scheduled_at DESC
    `

    let ledgerTransactions: Transaction[] = []
    try {
      console.log(
        `Fetching ledger transactions for provider: ${providerId}, month: ${monthStart} to ${monthEnd}`
      )
      const ledgerResult = await withTimeout(
        pool.query(ledgerQuery, [providerId, monthStart, monthEnd]),
        10000,
        'fetch_ledger_transactions'
      )
      console.log(`Found ${ledgerResult.rows.length} ledger transactions`)

      ledgerTransactions = ledgerResult.rows.map(row => {
        const patientName =
          row.patient_name ||
          `${row.patient_first_name || ''} ${row.patient_last_name || ''}`.trim() ||
          'Patient'
        const amount = parseFloat(row.amount || '0') || 0

        // Determine status: prioritize payment_status from appointments, then ledger status
        let status = 'pending'
        if (row.payment_status === 'paid') {
          status = row.status === 'paid_out' ? 'paid' : 'completed'
        } else if (row.payment_status) {
          status = row.payment_status
        } else if (row.status === 'paid_out') {
          status = 'paid'
        } else if (row.status === 'cleared') {
          status = 'completed'
        } else if (row.status) {
          status = row.status
        }

        return {
          id: row.appointment_id || row.ledger_entry_id,
          patient: patientName,
          date: new Date(row.scheduled_at).toISOString().split('T')[0],
          amount: amount, // ✅ This is the provider earnings from ledger
          type: 'Session',
          status: status,
          insurance: row.primary_insurance || undefined,
          copay: parseFloat(row.billing_copay || row.copay_amount || '0') || undefined,
          timestamp: new Date(row.scheduled_at),
        }
      })
    } catch (ledgerError) {
      console.warn('Could not fetch from provider_ledger with appointments join:', ledgerError)
    }

    // If no data from the join, try getting provider_ledger data directly
    if (ledgerTransactions.length === 0) {
      try {
        const fallbackQuery = `
          SELECT 
            pl.ledger_entry_id,
            pl.amount,
            pl.status,
            pl.created_at,
            pl.appointment_id,
            a.scheduled_at,
            a.appointment_id as appt_id,
            a.payment_status,
            u.first_name as patient_first_name,
            u.last_name as patient_last_name,
            u.display_name as patient_name
          FROM provider_ledger pl
          LEFT JOIN appointments a ON pl.appointment_id = a.id
          LEFT JOIN users u ON a.patient_id = u.uid
          WHERE pl.provider_id = $1
            AND pl.entry_type = 'session'
            AND (a.payment_status = 'paid' OR a.payment_status IS NULL)
          ORDER BY pl.created_at DESC
        `
        const fallbackResult = await withTimeout(
          pool.query(fallbackQuery, [providerId]),
          10000,
          'fetch_ledger_fallback'
        )

        ledgerTransactions = fallbackResult.rows.map(row => {
          const amount = parseFloat(row.amount || '0') || 0
          const date = row.scheduled_at ? new Date(row.scheduled_at) : new Date(row.created_at)
          const patientName =
            row.patient_name ||
            `${row.patient_first_name || ''} ${row.patient_last_name || ''}`.trim() ||
            'Patient'

          // Determine status
          let status = 'pending'
          if (row.payment_status === 'paid') {
            status = row.status === 'paid_out' ? 'paid' : 'completed'
          } else if (row.payment_status) {
            status = row.payment_status
          } else if (row.status === 'paid_out') {
            status = 'paid'
          } else if (row.status === 'cleared') {
            status = 'completed'
          } else if (row.status) {
            status = row.status
          }

          return {
            id: row.appt_id || row.ledger_entry_id,
            patient: patientName,
            date: date.toISOString().split('T')[0],
            amount: amount, // ✅ Provider earnings from ledger
            type: 'Session',
            status: status,
            timestamp: date,
          }
        })
      } catch (fallbackError) {
        console.error('Fallback query also failed:', fallbackError)
      }
    }

    // Use ledger transactions if available, otherwise use appointment transactions
    const finalTransactions = ledgerTransactions.length > 0 ? ledgerTransactions : transactions

    // Fetch payouts from provider_ledger (where entry_type = 'payout')
    const payoutsQuery = `
      SELECT 
        pl.ledger_entry_id,
        pl.amount,
        pl.status,
        pl.payout_date,
        pl.payout_id
      FROM provider_ledger pl
      WHERE pl.provider_id = $1
        AND pl.entry_type = 'payout'
      ORDER BY pl.payout_date DESC NULLS LAST, pl.created_at DESC
      LIMIT 50
    `

    let payouts: Payout[] = []
    try {
      const payoutsResult = await withTimeout(
        pool.query(payoutsQuery, [providerId]),
        10000,
        'fetch_payouts'
      )

      payouts = payoutsResult.rows.map(row => {
        const payoutDate = row.payout_date || row.created_at
        return {
          id: row.ledger_entry_id || row.payout_id || 'unknown',
          date: new Date(payoutDate).toISOString().split('T')[0],
          amount: parseFloat(row.amount || '0') || 0,
          status: row.status === 'paid_out' ? 'completed' : row.status || 'pending',
          method: 'Bank Transfer',
          reference:
            row.payout_id ||
            `PAY-${new Date(payoutDate).toISOString().split('T')[0].replace(/-/g, '')}`,
        }
      })
    } catch (payoutsError) {
      console.warn('Could not fetch payouts from provider_ledger:', payoutsError)
      // If no payouts exist, return empty array
    }

    // Calculate stats - fetch all transactions for current month and last month
    // (not just selected month) to calculate accurate stats
    // PRIORITY: Use provider_ledger as primary source for accurate earnings
    const statsQuery = `
      SELECT 
        pl.ledger_entry_id,
        pl.amount,
        pl.status,
        a.appointment_id,
        a.scheduled_at,
        a.payment_status,
        pb.amount as billing_amount
      FROM provider_ledger pl
      INNER JOIN appointments a ON pl.appointment_id = a.id
      LEFT JOIN patient_billing pb ON pb.appointment_id = a.id
      WHERE pl.provider_id = $1
        AND pl.entry_type = 'session'
        AND a.payment_status = 'paid'
        AND a.scheduled_at >= $2
        AND a.scheduled_at <= $3
    `

    interface EarningsTransaction {
      amount: number | string
      status: string
      scheduled_at: Date | string
      payment_status?: string
    }
    let allStatsTransactions: EarningsTransaction[] = []
    try {
      // Fetch transactions for current month
      const thisMonthResult = await withTimeout(
        pool.query(statsQuery, [providerId, thisMonthStart, thisMonthEnd]),
        10000,
        'fetch_stats_this_month'
      )
      allStatsTransactions = thisMonthResult.rows

      // Fetch transactions for last month
      const lastMonthResult = await withTimeout(
        pool.query(statsQuery, [providerId, lastMonthStart, lastMonthEnd]),
        10000,
        'fetch_stats_last_month'
      )
      allStatsTransactions = [...allStatsTransactions, ...lastMonthResult.rows]
    } catch (statsError) {
      console.warn('Could not fetch stats from provider_ledger with appointments join:', statsError)
    }

    // If no stats from join, try provider_ledger directly
    if (allStatsTransactions.length === 0) {
      console.log('Trying fallback query for stats from provider_ledger...')
      try {
        const statsFallbackQuery = `
          SELECT 
            pl.ledger_entry_id,
            pl.amount,
            pl.status,
            pl.created_at,
            a.scheduled_at
          FROM provider_ledger pl
          LEFT JOIN appointments a ON pl.appointment_id = a.id
          WHERE pl.provider_id = $1
            AND pl.entry_type = 'session'
          ORDER BY pl.created_at DESC
        `
        const fallbackResult = await withTimeout(
          pool.query(statsFallbackQuery, [providerId]),
          10000,
          'fetch_stats_fallback'
        )

        allStatsTransactions = fallbackResult.rows.map((r: EarningsAppointmentRow) => ({
          amount: parseFloat(r.billing_amount || r.copay_amount || '0') || 0,
          status: r.payment_status || 'pending',
          scheduled_at: r.scheduled_at,
          payment_status: r.payment_status || 'pending',
        }))
      } catch (fallbackError) {
        console.error('Stats fallback query failed:', fallbackError)

        // Last resort: try appointments data with billing info
        // Include all paid appointments, not just completed
        const statsAppointmentsQuery = `
          SELECT 
            a.id,
            a.appointment_id,
            a.scheduled_at,
            a.copay_amount,
            a.payment_status,
            pb.amount as billing_amount
          FROM appointments a
          LEFT JOIN patient_billing pb ON pb.appointment_id = a.id
          WHERE a.provider_id = $1
            AND a.payment_status = 'paid'
            AND a.scheduled_at >= $2
            AND a.scheduled_at <= $3
        `
        try {
          const thisMonthAppts = await pool.query(statsAppointmentsQuery, [
            providerId,
            thisMonthStart,
            thisMonthEnd,
          ])
          const lastMonthAppts = await pool.query(statsAppointmentsQuery, [
            providerId,
            lastMonthStart,
            lastMonthEnd,
          ])
          allStatsTransactions = [
            ...thisMonthAppts.rows.map((r: EarningsAppointmentRow) => {
              // Calculate provider earnings from full session price
              const fullPrice = parseFloat(r.billing_amount || r.copay_amount || '0') || 0
              const platformFee = Math.round(fullPrice * 0.1 * 100) / 100
              const providerEarnings = fullPrice - platformFee

              return {
                amount: providerEarnings, // ✅ Provider earnings, not copay
                status: r.payment_status || 'pending',
                scheduled_at: r.scheduled_at,
              }
            }),
            ...lastMonthAppts.rows.map((r: EarningsAppointmentRow) => {
              // Calculate provider earnings from full session price
              const fullPrice = parseFloat(r.billing_amount || r.copay_amount || '0') || 0
              const platformFee = Math.round(fullPrice * 0.1 * 100) / 100
              const providerEarnings = fullPrice - platformFee

              return {
                amount: providerEarnings, // ✅ Provider earnings, not copay
                status: r.payment_status || 'pending',
                scheduled_at: r.scheduled_at,
              }
            }),
          ]
        } catch (appointmentsFallbackError) {
          console.error('Appointments fallback also failed:', appointmentsFallbackError)
        }
      }
    }

    const thisMonthTransactions = allStatsTransactions.filter(tx => {
      const txDate = new Date(tx.scheduled_at)
      return txDate >= thisMonthStart && txDate <= thisMonthEnd
    })

    const lastMonthTransactions = allStatsTransactions.filter(tx => {
      const txDate = new Date(tx.scheduled_at)
      return txDate >= lastMonthStart && txDate <= lastMonthEnd
    })

    const thisMonthTotal = thisMonthTransactions.reduce(
      (sum, tx) =>
        sum + (typeof tx.amount === 'string' ? parseFloat(tx.amount || '0') : tx.amount || 0),
      0
    )
    const lastMonthTotal = lastMonthTransactions.reduce(
      (sum, tx) =>
        sum + (typeof tx.amount === 'string' ? parseFloat(tx.amount || '0') : tx.amount || 0),
      0
    )

    // Available/Pending should reflect payout requests as well (i.e., requested payouts are no longer available).
    // We mirror the same balance logic used by `/api/provider/request-payout`.
    let available = 0
    let pending = 0

    try {
      const balanceQuery = `
        SELECT 
          COALESCE(SUM(CASE WHEN entry_type = 'session' AND status = 'cleared' THEN amount ELSE 0 END), 0) as total_earned,
          COALESCE(SUM(CASE WHEN entry_type = 'payout' THEN amount ELSE 0 END), 0) as total_payouts,
          COALESCE(SUM(CASE WHEN entry_type = 'payout' AND status IN ('pending', 'processing') THEN amount ELSE 0 END), 0) as pending_payouts
        FROM provider_ledger
        WHERE provider_id = $1
      `

      const balanceResult = await withTimeout(
        pool.query(balanceQuery, [providerId]),
        5000,
        'provider_balance'
      )

      const totalEarned = parseFloat(balanceResult.rows?.[0]?.total_earned || '0') || 0
      const totalPayouts = parseFloat(balanceResult.rows?.[0]?.total_payouts || '0') || 0
      const pendingPayouts = parseFloat(balanceResult.rows?.[0]?.pending_payouts || '0') || 0

      available = Math.max(0, totalEarned - totalPayouts)
      pending = Math.max(0, pendingPayouts)
    } catch (balanceError) {
      console.warn(
        'Could not compute available/pending balance from provider_ledger:',
        balanceError
      )

      // Fallback to session-based computation if provider_ledger balance query fails.
      available = allStatsTransactions
        .filter(tx => {
          const status = tx.status || tx.payment_status || 'pending'
          return (
            status === 'cleared' ||
            status === 'paid_out' ||
            status === 'completed' ||
            status === 'paid'
          )
        })
        .reduce(
          (sum, tx) =>
            sum + (typeof tx.amount === 'string' ? parseFloat(tx.amount || '0') : tx.amount || 0),
          0
        )

      pending = allStatsTransactions
        .filter(tx => {
          const status = tx.status || tx.payment_status || 'pending'
          return status === 'pending' || status === 'processing'
        })
        .reduce(
          (sum, tx) =>
            sum + (typeof tx.amount === 'string' ? parseFloat(tx.amount || '0') : tx.amount || 0),
          0
        )
    }

    const growthPercent =
      lastMonthTotal > 0
        ? (((thisMonthTotal - lastMonthTotal) / lastMonthTotal) * 100).toFixed(1)
        : '0.0'

    // Calculate liquidity metrics
    // 1. Average Days to Payment - Calculate from completed appointments with paid status
    let avgDaysToPayment = 0
    try {
      const daysToPaymentQuery = `
        SELECT 
          EXTRACT(DAY FROM (a.updated_at - a.ended_at)) as days_diff
        FROM appointments a
        WHERE a.provider_id = $1
          AND a.status = 'completed'
          AND a.payment_status = 'paid'
          AND a.ended_at IS NOT NULL
          AND a.updated_at IS NOT NULL
          AND a.scheduled_at >= $2
      `
      const daysResult = await withTimeout(
        pool.query(daysToPaymentQuery, [providerId, thisMonthStart]),
        5000,
        'avg_days_to_payment'
      )

      if (daysResult.rows.length > 0) {
        const totalDays = daysResult.rows.reduce(
          (sum, row) => sum + parseFloat(row.days_diff || '0'),
          0
        )
        avgDaysToPayment = daysResult.rows.length > 0 ? totalDays / daysResult.rows.length : 0
      }
    } catch (err) {
      console.warn('Could not calculate avgDaysToPayment:', err)
    }

    // 2. Collection Rate - Percentage of appointments that are paid
    let collectionRate = 100
    try {
      const collectionQuery = `
        SELECT 
          COUNT(*) FILTER (WHERE payment_status = 'paid') as paid_count,
          COUNT(*) as total_count
        FROM appointments
        WHERE provider_id = $1
          AND (status = 'completed' OR status = 'needs_note' OR payment_status = 'paid')
          AND scheduled_at >= $2
          AND scheduled_at <= $3
      `
      const collectionResult = await withTimeout(
        pool.query(collectionQuery, [providerId, thisMonthStart, thisMonthEnd]),
        5000,
        'collection_rate'
      )

      if (collectionResult.rows.length > 0 && collectionResult.rows[0].total_count > 0) {
        const paidCount = parseInt(collectionResult.rows[0].paid_count || '0', 10)
        const totalCount = parseInt(collectionResult.rows[0].total_count || '0', 10)
        collectionRate = totalCount > 0 ? (paidCount / totalCount) * 100 : 100
      }
    } catch (err) {
      console.warn('Could not calculate collectionRate:', err)
    }

    // 3. Pending Payments Count - appointments that are paid but not yet cleared
    const pendingPaymentsCount = allStatsTransactions.filter(tx => {
      const status = tx.status || tx.payment_status || 'pending'
      return status === 'pending' || status === 'processing'
    }).length

    // Return real data (even if empty)
    const response: EarningsApiResponse = {
      transactions: finalTransactions,
      payouts,
      stats: {
        thisMonth: thisMonthTotal,
        lastMonth: lastMonthTotal,
        pending,
        available,
        growthPercent,
        sessionCount: thisMonthTransactions.length,
        avgDaysToPayment: parseFloat(avgDaysToPayment.toFixed(1)),
        collectionRate: parseFloat(collectionRate.toFixed(1)),
        pendingPaymentsCount,
      },
    }

    auditLog(pool, {
      userId: providerId,
      action: 'READ',
      resourceType: 'provider_earnings',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json(response)
  } catch (error) {
    console.error('Error fetching provider earnings:', error)
    return NextResponse.json(
      {
        error: 'Failed to fetch earnings data',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
