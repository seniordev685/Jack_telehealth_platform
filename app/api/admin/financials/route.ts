import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireAdmin, toAdminAuthErrorResponse } from '@/lib/admin/auth'
import { auditLog } from '@/lib/audit/logger'
import { recordAdminApiRequest } from '@/lib/admin/telemetry'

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

type StripePayoutEventRow = {
  stripe_payout_id: string
  stripe_event_id: string | null
  event_type: string | null
  status: string | null
  amount: number | null
  currency: string | null
  created_at: string | null
}

type StripeDisputeEventRow = {
  stripe_dispute_id: string
  stripe_event_id: string | null
  event_type: string | null
  status: string | null
  outcome: string | null
  amount: number | null
  currency: string | null
  created_at: string | null
}

export async function GET(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    const { searchParams } = new URL(request.url)
    const transactionsPage = Math.max(Number(searchParams.get('transactionsPage') || '1'), 1)
    const balancesPage = Math.max(Number(searchParams.get('balancesPage') || '1'), 1)
    const payoutsPage = Math.max(Number(searchParams.get('payoutsPage') || '1'), 1)
    const disputesPage = Math.max(Number(searchParams.get('disputesPage') || '1'), 1)
    const pageSize = Math.min(Math.max(Number(searchParams.get('pageSize') || '10'), 1), 50)
    const transactionsStatus = searchParams.get('transactionsStatus') || 'all'
    const balancesStatus = searchParams.get('balancesStatus') || 'all'
    const payoutsStatus = searchParams.get('payoutsStatus') || 'all'
    const disputesStatus = searchParams.get('disputesStatus') || 'all'
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid

    // Pull configurable fee from system settings, fallback to 10%
    const feeResult = await db.query(
      `SELECT setting_value FROM system_settings WHERE setting_key = 'platform_fee_percent' LIMIT 1`
    )
    const platformFeePercent = Number(feeResult.rows[0]?.setting_value ?? 10)
    const feeRate = Number.isFinite(platformFeePercent) ? platformFeePercent / 100 : 0.1

    // Financial source of truth: patient_billing (real captured charges)
    const totalVolumeResult = await db.query(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM patient_billing
      WHERE status = 'paid'
    `)
    const totalVolume = Number(totalVolumeResult.rows[0]?.total ?? 0)
    const platformRevenue = totalVolume * feeRate

    const recentTransactionsResult = await db.query(`
      SELECT
        pb.id,
        pb.billing_id AS ledger_entry_id,
        pb.amount,
        'billing'::text AS entry_type,
        pb.status,
        pb.created_at,
        u.first_name,
        u.last_name,
        u.email
      FROM patient_billing pb
      JOIN users u ON pb.patient_id = u.uid
      ORDER BY pb.created_at DESC
      LIMIT 5
    `)

    const transactionFilters: string[] = []
    const transactionParams: Array<string | number> = []
    if (
      transactionsStatus === 'paid' ||
      transactionsStatus === 'failed' ||
      transactionsStatus === 'refunded' ||
      transactionsStatus === 'pending'
    ) {
      transactionFilters.push(`pb.status = $${transactionParams.length + 1}`)
      transactionParams.push(transactionsStatus)
    }
    const transactionsWhereClause =
      transactionFilters.length > 0 ? `WHERE ${transactionFilters.join(' AND ')}` : ''

    const allTransactionsCountResult = await db.query(
      `
      SELECT COUNT(*)::int AS total
      FROM patient_billing pb
      ${transactionsWhereClause}
    `,
      transactionParams
    )

    const allTransactionsResult = await db.query(
      `
      SELECT
        pb.id,
        pb.billing_id AS ledger_entry_id,
        pb.amount,
        'billing'::text AS entry_type,
        pb.status,
        pb.created_at,
        u.first_name,
        u.last_name,
        u.email
      FROM patient_billing pb
      JOIN users u ON pb.patient_id = u.uid
      ${transactionsWhereClause}
      ORDER BY pb.created_at DESC
      LIMIT $${transactionParams.length + 1}
      OFFSET $${transactionParams.length + 2}
    `,
      [...transactionParams, pageSize, (transactionsPage - 1) * pageSize]
    )

    const balancesResult = await db.query(
      `
      WITH cleared_session_ledger AS (
        SELECT
          provider_id,
          appointment_id,
          SUM(amount)::numeric AS session_amount
        FROM provider_ledger
        WHERE entry_type = 'session'
          AND status = 'cleared'
        GROUP BY provider_id, appointment_id
      ),
      fallback_session_earnings AS (
        SELECT
          a.provider_id,
          COALESCE(
            SUM(
              CASE
                WHEN csl.appointment_id IS NULL THEN pb.amount * $1
                ELSE 0
              END
            ),
            0
          )::numeric AS fallback_amount
        FROM patient_billing pb
        JOIN appointments a ON a.id = pb.appointment_id
        LEFT JOIN cleared_session_ledger csl
          ON csl.provider_id = a.provider_id
         AND csl.appointment_id = a.id
        WHERE pb.status = 'paid'
        GROUP BY a.provider_id
      ),
      ledger_rollup AS (
        SELECT
          provider_id,
          COALESCE(
            SUM(CASE WHEN entry_type = 'session' AND status = 'cleared' THEN amount ELSE 0 END),
            0
          )::numeric AS ledger_session_amount,
          COALESCE(
            SUM(
              CASE
                WHEN entry_type IN ('adjustment', 'refund') AND status = 'cleared' THEN amount
                ELSE 0
              END
            ),
            0
          )::numeric AS ledger_adjustment_amount,
          COALESCE(
            SUM(
              CASE
                WHEN entry_type = 'payout' AND status IN ('pending', 'paid_out') THEN amount
                ELSE 0
              END
            ),
            0
          )::numeric AS payout_amount
        FROM provider_ledger
        GROUP BY provider_id
      )
      SELECT
        p.uid AS provider_id,
        p.first_name,
        p.last_name,
        p.email,
        COALESCE(pp.stripe_connect_account_id, pp.stripe_account_id) AS stripe_account_id,
        COALESCE(
          pp.stripe_connect_status,
          CASE WHEN pp.stripe_account_id IS NOT NULL THEN 'legacy_connected' ELSE 'not_connected' END
        ) AS stripe_status,
        (
          COALESCE(lr.ledger_session_amount, 0)
          + COALESCE(fse.fallback_amount, 0)
          + COALESCE(lr.ledger_adjustment_amount, 0)
          - COALESCE(lr.payout_amount, 0)
        )::numeric AS pending_balance
      FROM users p
      JOIN provider_profiles pp ON p.uid = pp.provider_id
      LEFT JOIN ledger_rollup lr ON lr.provider_id = p.uid
      LEFT JOIN fallback_session_earnings fse ON fse.provider_id = p.uid
      WHERE p.user_type = 'provider'
      ORDER BY pending_balance DESC, p.created_at DESC
    `,
      [1 - feeRate]
    )

    const allProviderBalances = balancesResult.rows.filter(
      row => Number(row.pending_balance ?? 0) > 0
    )
    const topProviderBalances = allProviderBalances.slice(0, 5)
    const pendingPayouts = allProviderBalances.reduce(
      (sum, row) => sum + Math.max(Number(row.pending_balance ?? 0), 0),
      0
    )
    const filteredProviderBalances = allProviderBalances.filter(row => {
      if (balancesStatus === 'stripe_connected') {
        return Boolean(row.stripe_account_id)
      }
      if (balancesStatus === 'missing_stripe') {
        return !row.stripe_account_id
      }
      return true
    })
    const paginatedBalances = filteredProviderBalances.slice(
      (balancesPage - 1) * pageSize,
      balancesPage * pageSize
    )

    const payoutFilters: string[] = []
    const payoutParams: Array<string | number> = []
    if (payoutsStatus === 'pending') {
      payoutFilters.push(`stripe_payouts.status IN ('pending', 'processing', 'in_transit')`)
    } else if (payoutsStatus === 'paid') {
      payoutFilters.push(`stripe_payouts.status = 'paid'`)
    } else if (payoutsStatus === 'failed') {
      payoutFilters.push(`stripe_payouts.status IN ('failed', 'canceled')`)
    }
    const payoutsWhereClause =
      payoutFilters.length > 0 ? `WHERE ${payoutFilters.join(' AND ')}` : ''

    const payoutsCountResult = await db.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status IN ('pending', 'processing', 'in_transit'))::int AS pending_count,
        COUNT(*) FILTER (WHERE status IN ('failed', 'canceled'))::int AS failed_count
      FROM stripe_payouts
    `)

    const filteredPayoutsCountResult = await db.query(
      `
      SELECT COUNT(*)::int AS total
      FROM stripe_payouts
      ${payoutsWhereClause}
    `,
      payoutParams
    )

    const payoutsResult = await db.query(
      `
      SELECT
        stripe_payouts.stripe_payout_id,
        stripe_payouts.provider_id,
        users.first_name,
        users.last_name,
        stripe_payouts.ledger_entry_id,
        stripe_payouts.amount,
        stripe_payouts.currency,
        stripe_payouts.status,
        stripe_payouts.arrival_date,
        stripe_payouts.paid_at,
        stripe_payouts.failure_code,
        stripe_payouts.failure_message,
        stripe_payouts.is_simulated,
        stripe_payouts.created_at
      FROM stripe_payouts
      LEFT JOIN users ON users.uid = stripe_payouts.provider_id
      ${payoutsWhereClause}
      ORDER BY stripe_payouts.created_at DESC
      LIMIT $${payoutParams.length + 1}
      OFFSET $${payoutParams.length + 2}
    `,
      [...payoutParams, pageSize, (payoutsPage - 1) * pageSize]
    )
    const payoutIds = payoutsResult.rows.map(row => row.stripe_payout_id).filter(Boolean)
    const payoutHistoryResult =
      payoutIds.length > 0
        ? await db.query<StripePayoutEventRow>(
            `
            SELECT
              stripe_payout_id,
              stripe_event_id,
              event_type,
              status,
              amount,
              currency,
              created_at
            FROM stripe_payout_events
            WHERE stripe_payout_id = ANY($1::text[])
            ORDER BY created_at DESC
          `,
            [payoutIds]
          )
        : { rows: [] as StripePayoutEventRow[] }

    const disputeFilters: string[] = []
    const disputeParams: Array<string | number> = []
    if (disputesStatus === 'open') {
      disputeFilters.push(`stripe_disputes.status NOT IN ('won', 'lost')`)
    } else if (disputesStatus === 'won' || disputesStatus === 'lost') {
      disputeFilters.push(`stripe_disputes.status = $${disputeParams.length + 1}`)
      disputeParams.push(disputesStatus)
    }
    const disputesWhereClause =
      disputeFilters.length > 0 ? `WHERE ${disputeFilters.join(' AND ')}` : ''

    const disputesCountResult = await db.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status NOT IN ('won', 'lost'))::int AS open_count
      FROM stripe_disputes
    `)

    const filteredDisputesCountResult = await db.query(
      `
      SELECT COUNT(*)::int AS total
      FROM stripe_disputes
      ${disputesWhereClause}
    `,
      disputeParams
    )

    const disputesResult = await db.query(
      `
      SELECT
        stripe_disputes.stripe_dispute_id,
        stripe_disputes.billing_id,
        stripe_disputes.appointment_id,
        stripe_disputes.provider_id,
        stripe_disputes.patient_id,
        provider.first_name AS provider_first_name,
        provider.last_name AS provider_last_name,
        patient.first_name AS patient_first_name,
        patient.last_name AS patient_last_name,
        stripe_disputes.amount,
        stripe_disputes.currency,
        stripe_disputes.reason,
        stripe_disputes.status,
        stripe_disputes.outcome,
        stripe_disputes.evidence_due_by,
        stripe_disputes.closed_at,
        stripe_disputes.created_at
      FROM stripe_disputes
      LEFT JOIN users provider ON provider.uid = stripe_disputes.provider_id
      LEFT JOIN users patient ON patient.uid = stripe_disputes.patient_id
      ${disputesWhereClause}
      ORDER BY stripe_disputes.created_at DESC
      LIMIT $${disputeParams.length + 1}
      OFFSET $${disputeParams.length + 2}
    `,
      [...disputeParams, pageSize, (disputesPage - 1) * pageSize]
    )
    const disputeIds = disputesResult.rows.map(row => row.stripe_dispute_id).filter(Boolean)
    const disputeHistoryResult =
      disputeIds.length > 0
        ? await db.query<StripeDisputeEventRow>(
            `
            SELECT
              stripe_dispute_id,
              stripe_event_id,
              event_type,
              status,
              outcome,
              amount,
              currency,
              created_at
            FROM stripe_dispute_events
            WHERE stripe_dispute_id = ANY($1::text[])
            ORDER BY created_at DESC
          `,
            [disputeIds]
          )
        : { rows: [] as StripeDisputeEventRow[] }

    const payoutHistory = payoutHistoryResult.rows.reduce<Record<string, StripePayoutEventRow[]>>(
      (acc, row) => {
        if (!acc[row.stripe_payout_id]) {
          acc[row.stripe_payout_id] = []
        }
        acc[row.stripe_payout_id].push(row)
        return acc
      },
      {}
    )

    const disputeHistory = disputeHistoryResult.rows.reduce<
      Record<string, StripeDisputeEventRow[]>
    >((acc, row) => {
      if (!acc[row.stripe_dispute_id]) {
        acc[row.stripe_dispute_id] = []
      }
      acc[row.stripe_dispute_id].push(row)
      return acc
    }, {})

    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_financials',
      metadata: {
        transactionsPage,
        balancesPage,
        payoutsPage,
        disputesPage,
        pageSize,
        transactionsStatus,
        balancesStatus,
        payoutsStatus,
        disputesStatus,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({
      metrics: {
        totalVolume,
        platformRevenue,
        pendingPayouts,
      },
      recentTransactions: recentTransactionsResult.rows,
      allTransactions: allTransactionsResult.rows,
      topProviderBalances,
      allProviderBalances: paginatedBalances,
      payouts: payoutsResult.rows,
      payoutHistory,
      disputes: disputesResult.rows,
      disputeHistory,
      summaries: {
        pendingPayoutCount: Number(payoutsCountResult.rows[0]?.pending_count ?? 0),
        failedPayoutCount: Number(payoutsCountResult.rows[0]?.failed_count ?? 0),
        openDisputeCount: Number(disputesCountResult.rows[0]?.open_count ?? 0),
      },
      pagination: {
        pageSize,
        transactions: {
          page: transactionsPage,
          total: Number(allTransactionsCountResult.rows[0]?.total ?? 0),
          totalPages: Math.max(
            Math.ceil(Number(allTransactionsCountResult.rows[0]?.total ?? 0) / pageSize),
            1
          ),
        },
        balances: {
          page: balancesPage,
          total: filteredProviderBalances.length,
          totalPages: Math.max(Math.ceil(filteredProviderBalances.length / pageSize), 1),
        },
        payouts: {
          page: payoutsPage,
          total: Number(filteredPayoutsCountResult.rows[0]?.total ?? 0),
          totalPages: Math.max(
            Math.ceil(Number(filteredPayoutsCountResult.rows[0]?.total ?? 0) / pageSize),
            1
          ),
        },
        disputes: {
          page: disputesPage,
          total: Number(filteredDisputesCountResult.rows[0]?.total ?? 0),
          totalPages: Math.max(
            Math.ceil(Number(filteredDisputesCountResult.rows[0]?.total ?? 0) / pageSize),
            1
          ),
        },
      },
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin financials:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/financials',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
