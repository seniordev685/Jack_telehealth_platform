import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { addDays, differenceInHours, addHours } from 'date-fns'

interface Transaction {
  id: string
  billingId: string
  appointmentId: string
  appointmentDate: string
  description: string
  date: string
  amount: string
  status: 'paid' | 'pending' | 'failed' | 'refunded'
  insurance: string
  copay: string
  timestamp: Date
  refundEligible: boolean
  refundDeadline?: string
}

interface PaymentMethod {
  id: string
  type: string
  last4: string
  expiry: string
  isDefault: boolean
  cardholderName?: string
}

interface BillingApiResponse {
  transactions: Transaction[]
  paymentMethods: PaymentMethod[]
  summary: {
    nextPaymentDue: string
    nextPaymentDate: string
    yearToDate: number
    sessionCount: number
    insurance: string
    insuranceStatus: string
  }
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

// Helper: timeout wrapper for DB queries
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Billing DB query timeout after ${ms}ms: ${label}`)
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

export async function GET(request: Request) {
  const url = new URL(request.url)
  const uid = url.searchParams.get('uid')

  if (!uid) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('[Billing] DATABASE_URL is not configured')
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    console.log(`[Billing API] Fetching billing data for patient: ${uid}`)

    // Query transactions (from patient_billing)
    // Note: patient_billing.appointment_id is INTEGER and references appointments.id
    const transactionsQuery = `
      SELECT
        b.billing_id,
        b.appointment_id,
        b.amount,
        b.copay_amount,
        b.status,
        b.created_at,
        b.paid_at,
        a.appointment_id AS appointment_string_id,
        a.scheduled_at,
        a.status AS appointment_status,
        u.display_name AS provider_name,
        COALESCE(b.insurance_provider, pat.primary_insurance) AS insurance
      FROM patient_billing b
      INNER JOIN appointments a ON b.appointment_id = a.id
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      INNER JOIN users u ON pp.provider_id = u.uid
      LEFT JOIN patient_profiles pat ON b.patient_id = pat.patient_id
      WHERE b.patient_id = $1
      ORDER BY b.created_at DESC
      LIMIT 100
    `

    // Query next payment (pending appointments)
    // Get the next unpaid appointment with provider's base rate and patient's current insurance
    const nextPaymentQuery = `
      SELECT
        a.scheduled_at,
        a.copay_amount as stored_copay,
        pp.base_rate as provider_base_rate,
        pat.primary_insurance,
        pat.insurance_tier
      FROM appointments a
      INNER JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
      WHERE a.patient_id = $1
        AND a.payment_status = 'pending'
        AND a.scheduled_at >= NOW()
      ORDER BY a.scheduled_at ASC
      LIMIT 1
    `

    // Query year-to-date stats
    // Note: year_total should be the total copay paid by patient, not the full session price
    const yearStatsQuery = `
      SELECT
        COUNT(*)::int AS session_count,
        COALESCE(SUM(b.copay_amount), 0)::numeric AS year_total
      FROM patient_billing b
      INNER JOIN appointments a ON b.appointment_id = a.id
      WHERE b.patient_id = $1
        AND b.status = 'paid'
        AND EXTRACT(YEAR FROM b.created_at) = EXTRACT(YEAR FROM NOW())
    `

    // Query patient insurance
    const insuranceQuery = `
      SELECT
        primary_insurance
      FROM patient_profiles
      WHERE patient_id = $1
      LIMIT 1
    `

    const [transactionsResult, nextPaymentResult, yearStatsResult, insuranceResult] =
      await withTimeout(
        Promise.all([
          db.query(transactionsQuery, [uid]),
          db.query(nextPaymentQuery, [uid]),
          db.query(yearStatsQuery, [uid]),
          db.query(insuranceQuery, [uid]),
        ]),
        5000, // Increased timeout to 5 seconds
        'BILLING_QUERIES'
      )

    interface NextPaymentRow {
      scheduled_at?: Date | string
      stored_copay?: number | string
      provider_base_rate?: number | string
      primary_insurance?: string
      insurance_tier?: string
    }
    interface YearStatsRow {
      session_count?: number
      year_total?: number | string
    }
    interface InsuranceRow {
      primary_insurance?: string
    }

    const transactionsRows = transactionsResult.rows as TransactionRow[]
    const nextPaymentRow = nextPaymentResult.rows[0] as NextPaymentRow | undefined
    const yearStatsRow = yearStatsResult.rows[0] as YearStatsRow | undefined
    const insuranceRow = insuranceResult.rows[0] as InsuranceRow | undefined

    console.log(`[Billing API] Query results:`, {
      transactions: transactionsRows.length,
      nextPayment: !!nextPaymentRow,
      yearStats: yearStatsRow,
      insurance: insuranceRow?.primary_insurance,
    })

    // Transform transactions with refund eligibility logic
    const now = new Date()
    interface TransactionRow {
      billing_id: number
      appointment_string_id?: string
      copay_amount?: number | string
      amount?: number | string
      created_at: Date | string
      scheduled_at?: Date | string
      paid_at?: Date | string
      status?: string
      provider_name?: string
      insurance?: string
    }
    const transactions: Transaction[] = transactionsRows.map((row: TransactionRow) => {
      const amount = Number(row.copay_amount || row.amount || 0)
      const timestamp = new Date(row.created_at)
      const scheduledAt = row.scheduled_at ? new Date(row.scheduled_at) : null
      const paidAt = row.paid_at ? new Date(row.paid_at) : null

      // Refund eligibility logic:
      // 1. Payment must be completed (status = 'paid')
      // 2. Appointment must be in the future (scheduled_at > now)
      // 3. Must be at least 24 hours before the appointment
      // 4. Or within 7 days after payment if appointment already passed
      let refundEligible = false
      let refundDeadline: string | undefined

      if (row.status === 'paid' && scheduledAt) {
        const hoursFuture = differenceInHours(scheduledAt, now)

        if (hoursFuture >= 24) {
          // Appointment is at least 24 hours away - eligible for refund
          refundEligible = true
          refundDeadline = addHours(scheduledAt, -24).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        } else if (paidAt) {
          // Check if within 7 days of payment (for post-session refunds)
          const daysSincePayment = differenceInHours(now, paidAt) / 24
          if (daysSincePayment <= 7) {
            refundEligible = true
            refundDeadline = addDays(paidAt, 7).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            })
          }
        }
      }

      return {
        id: String(row.billing_id),
        billingId: String(row.billing_id),
        appointmentId: row.appointment_string_id || '',
        appointmentDate:
          scheduledAt?.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          }) || '',
        description: `Session with ${row.provider_name || 'Provider'}`,
        date: timestamp.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        amount: `$${amount.toFixed(2)}`,
        status:
          row.status === 'refunded'
            ? 'refunded'
            : row.status === 'paid'
              ? 'paid'
              : row.status === 'pending'
                ? 'pending'
                : 'failed',
        insurance: row.insurance || '',
        copay: `$${amount.toFixed(2)}`,
        timestamp,
        refundEligible,
        refundDeadline,
      }
    })

    // Calculate summary
    const yearToDate = Number(yearStatsRow?.year_total || 0)
    const sessionCount = Number(yearStatsRow?.session_count || 0)

    // Calculate next payment amount dynamically based on current insurance
    let nextPaymentAmount = 0
    if (nextPaymentRow) {
      const providerBaseRate = parseFloat(String(nextPaymentRow.provider_base_rate || '150'))
      const primaryInsurance = nextPaymentRow.primary_insurance
      const insuranceTier = (nextPaymentRow.insurance_tier || 'basic') as
        | 'basic'
        | 'standard'
        | 'premium'

      if (primaryInsurance && primaryInsurance !== 'none') {
        // Calculate copay based on current insurance
        const { calculateShadowClaim } = await import('@/lib/insurance/shadow-claim')
        nextPaymentAmount = calculateShadowClaim(
          primaryInsurance.toLowerCase(),
          providerBaseRate,
          insuranceTier
        )
        console.log(
          `[Billing API] Calculated next payment - Insurance: ${primaryInsurance}, Tier: ${insuranceTier}, Copay: $${nextPaymentAmount}`
        )
      } else {
        // No insurance - patient pays full provider base rate
        nextPaymentAmount = providerBaseRate
        console.log(
          `[Billing API] Calculated next payment - No insurance, Full rate: $${nextPaymentAmount}`
        )
      }
    }

    const nextPaymentDate =
      nextPaymentRow && nextPaymentRow.scheduled_at
        ? new Date(nextPaymentRow.scheduled_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : ''

    // Fetch payment methods from patient_payment_methods table
    let paymentMethods: PaymentMethod[] = []
    try {
      const paymentMethodsResult = await db.query(
        `
        SELECT 
          id,
          payment_method_id,
          card_type,
          last4,
          expiry_month,
          expiry_year,
          cardholder_name,
          is_default
        FROM patient_payment_methods
        WHERE patient_id = $1
        ORDER BY is_default DESC, created_at DESC
        `,
        [uid]
      )

      interface PaymentMethodRow {
        id: number
        payment_method_id?: string
        card_type?: string
        last4?: string
        expiry_month?: number
        expiry_year?: number
        cardholder_name?: string
        is_default?: boolean
      }
      paymentMethods = paymentMethodsResult.rows.map(
        (row: PaymentMethodRow): PaymentMethod => ({
          id: String(row.id),
          type: row.card_type || 'card',
          last4: row.last4 || '',
          expiry: `${String(row.expiry_month || 0).padStart(2, '0')}/${String(row.expiry_year || 0).slice(-2)}`,
          isDefault: row.is_default || false,
          cardholderName: row.cardholder_name || '',
        })
      )
    } catch (pmError: unknown) {
      const err = pmError as { code?: string; message?: string }
      // If table doesn't exist yet, return empty array
      if (err?.code === '42P01') {
        console.warn('patient_payment_methods table does not exist yet. Please run the migration.')
      } else {
        console.error('Error fetching payment methods:', err?.message)
      }
      paymentMethods = []
    }

    const summary = {
      nextPaymentDue: `$${nextPaymentAmount.toFixed(2)}`,
      nextPaymentDate,
      yearToDate,
      sessionCount,
      insurance: insuranceRow?.primary_insurance || '',
      insuranceStatus: insuranceRow?.primary_insurance ? 'Verified' : '',
    }

    console.log(`[Billing API] Found ${transactions.length} transactions for patient ${uid}`)
    console.log(`[Billing API] Summary:`, summary)

    auditLog(db, {
      userId: uid,
      action: 'READ',
      resourceType: 'billing',
      resourceId: uid,
      req: request,
    })

    // Return real database data (or empty if none exists)
    return NextResponse.json({ transactions, paymentMethods, summary }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error', stack: undefined }
    // Log detailed error information
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Billing DB query timed out after 5s:', error.message)
    } else {
      const errorObj = error as {
        message?: string
        code?: string
        detail?: string
        hint?: string
        stack?: string
      }
      console.error('Error loading billing data from PostgreSQL:', {
        message: err?.message,
        code: errorObj?.code,
        detail: errorObj?.detail,
        hint: errorObj?.hint,
        stack: err?.stack,
      })
    }

    console.error('Database error loading billing data')
    return NextResponse.json({ error: 'Failed to load billing data' }, { status: 500 })
  }
}
