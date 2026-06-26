import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireAdmin, toAdminAuthErrorResponse } from '@/lib/admin/auth'
import { getAdminHealthSnapshot } from '@/lib/admin/health'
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

export async function GET(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    const { searchParams } = new URL(request.url)
    const activityPage = Math.max(Number(searchParams.get('activityPage') || '1'), 1)
    const activityPageSize = Math.min(
      Math.max(Number(searchParams.get('activityPageSize') || '5'), 1),
      25
    )
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid

    // Fetch Overview Stats
    // 1. Total Patients
    const patientsResult = await db.query(
      `SELECT COUNT(*) as count FROM users WHERE user_type = 'patient'`
    )
    const totalPatients = parseInt(patientsResult.rows[0].count)

    // 2. Total Providers
    const providersResult = await db.query(
      `SELECT COUNT(*) as count FROM users WHERE user_type = 'provider'`
    )
    const totalProviders = parseInt(providersResult.rows[0].count)

    // 3. Appointments count (Total, Upcoming, Completed)
    const appointmentsResult = await db.query(`
      SELECT 
        status, 
        COUNT(*) as count 
      FROM appointments 
      GROUP BY status
    `)

    let totalAppointments = 0
    let completedAppointments = 0
    let upcomingAppointments = 0

    appointmentsResult.rows.forEach(row => {
      const count = parseInt(row.count)
      totalAppointments += count
      if (row.status === 'completed') {
        completedAppointments += count
      } else if (['booked', 'active'].includes(row.status)) {
        upcomingAppointments += count
      }
    })

    // 4. Financial overview (source of truth: patient_billing paid captures)
    const feeResult = await db.query(
      `SELECT setting_value FROM system_settings WHERE setting_key = 'platform_fee_percent' LIMIT 1`
    )
    const platformFeePercent = Number(feeResult.rows[0]?.setting_value ?? 10)
    const feeRate = Number.isFinite(platformFeePercent) ? platformFeePercent / 100 : 0.1

    const financialsResult = await db.query(`
      SELECT COALESCE(SUM(amount), 0) as total_volume
      FROM patient_billing
      WHERE status = 'paid'
    `)

    const totalVolume = Number(financialsResult.rows[0].total_volume || 0)
    const platformFeeRevenue = totalVolume * feeRate

    const signupsResult = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS signups_30d
      FROM users
      WHERE user_type IN ('patient', 'provider')
    `)

    const onboardingResult = await db.query(`
      SELECT
        COUNT(*) FILTER (
          WHERE (
            COALESCE(pp.stripe_connect_account_id, pp.stripe_account_id, '') = ''
            OR (
              pp.stripe_connect_account_id IS NOT NULL
              AND (
                COALESCE(pp.stripe_onboarding_complete, false) = false
                OR COALESCE(pp.stripe_charges_enabled, false) = false
                OR COALESCE(pp.stripe_payouts_enabled, false) = false
              )
            )
          )
        )::int AS providers_missing_stripe
      FROM users u
      LEFT JOIN provider_profiles pp ON pp.provider_id = u.uid
      WHERE u.user_type = 'provider'
    `)

    const paymentFlowsResult = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_charges,
        COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded_or_disputed
      FROM patient_billing
    `)

    const cancellationResult = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE status IN ('cancelled', 'no_show'))::int AS cancelled_or_no_show
      FROM appointments
    `)

    const healthSnapshot = await getAdminHealthSnapshot(db, {
      dispatchAlerts: false,
      activityPage,
      activityPageSize,
    })
    const recentActivity = healthSnapshot.recentActivity

    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_overview',
      metadata: {
        activityPage,
        activityPageSize,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({
      patients: {
        total: totalPatients,
        active: totalPatients,
      },
      providers: {
        total: totalProviders,
        active: totalProviders,
      },
      appointments: {
        total: totalAppointments,
        completed: completedAppointments,
        upcoming: upcomingAppointments,
        cancelledOrNoShow: Number(cancellationResult.rows[0]?.cancelled_or_no_show ?? 0),
      },
      financials: {
        totalVolume,
        platformFeeRevenue,
      },
      operations: {
        signupsLast30Days: Number(signupsResult.rows[0]?.signups_30d ?? 0),
        providersMissingStripe: Number(onboardingResult.rows[0]?.providers_missing_stripe ?? 0),
      },
      paymentFlows: {
        failedCharges: Number(paymentFlowsResult.rows[0]?.failed_charges ?? 0),
        refundedOrDisputed: Number(paymentFlowsResult.rows[0]?.refunded_or_disputed ?? 0),
      },
      healthSummary: {
        apiStatus: healthSnapshot.systemMetrics.api.status,
        livekitStatus: healthSnapshot.systemMetrics.livekit.status,
        stripeStatus: healthSnapshot.systemMetrics.stripe.status,
        activeAlerts: healthSnapshot.alerting.activeAlerts.length,
        activeSessions: healthSnapshot.activeSessions.length,
      },
      recentActivity,
      recentActivityPagination: healthSnapshot.recentActivityPagination,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin stats:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/stats',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
