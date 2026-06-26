import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireAdmin, toAdminAuthErrorResponse } from '@/lib/admin/auth'
import { auditLog } from '@/lib/audit/logger'
import { recordAdminApiRequest } from '@/lib/admin/telemetry'
import { VERIFIED_PROVIDER_BADGE_TYPES } from '@/lib/admin/users'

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
    const type = searchParams.get('type') || 'all' // 'all', 'patient', 'provider'
    const search = searchParams.get('search')?.trim() || ''
    const accountState = searchParams.get('accountState') || 'all'
    const reviewState = searchParams.get('reviewState') || 'all'
    const page = Math.max(Number(searchParams.get('page') || '1'), 1)
    const pageSize = Math.min(Math.max(Number(searchParams.get('pageSize') || '10'), 1), 50)
    const reviewPage = Math.max(Number(searchParams.get('reviewPage') || '1'), 1)
    const reviewPageSize = Math.min(
      Math.max(Number(searchParams.get('reviewPageSize') || '5'), 1),
      500
    )
    const offset = (page - 1) * pageSize
    const reviewOffset = (reviewPage - 1) * reviewPageSize

    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid
    const verifiedProviderBadgeArrayLiteral = VERIFIED_PROVIDER_BADGE_TYPES.map(
      badge => `'${badge}'`
    ).join(', ')

    const userDirectoryCte = `
      WITH provider_badges AS (
        SELECT
          provider_id,
          ARRAY_AGG(LOWER(badge_type)) AS badge_types
        FROM provider_identity_badges
        GROUP BY provider_id
      ),
      user_directory AS (
        SELECT
          u.uid,
          u.email,
          u.first_name,
          u.last_name,
          u.display_name,
          u.user_type,
          u.is_active,
          u.created_at,
          u.onboarding_completed,
          COALESCE(
            badge_types && ARRAY[${verifiedProviderBadgeArrayLiteral}],
            false
          ) AS npi_verified,
          pp.npi IS NOT NULL AS npi_on_file,
          (
            (
              pp.stripe_connect_account_id IS NOT NULL
              AND COALESCE(pp.stripe_onboarding_complete, false)
              AND COALESCE(pp.stripe_charges_enabled, false)
              AND COALESCE(pp.stripe_payouts_enabled, false)
            )
            OR (
              pp.stripe_connect_account_id IS NULL
              AND pp.stripe_account_id IS NOT NULL
            )
          ) AS stripe_connected,
          pp.cal_com_username IS NOT NULL AS calendar_synced,
          COALESCE(
            pp.stripe_connect_status,
            CASE WHEN pp.stripe_account_id IS NOT NULL THEN 'legacy_connected' ELSE 'not_connected' END
          ) AS stripe_status,
          COALESCE(pp.stripe_onboarding_complete, false) AS stripe_onboarding_complete,
          COALESCE(pp.stripe_charges_enabled, false) AS stripe_charges_enabled,
          COALESCE(pp.stripe_payouts_enabled, false) AS stripe_payouts_enabled
        FROM users u
        LEFT JOIN provider_profiles pp ON pp.provider_id = u.uid AND u.user_type = 'provider'
        LEFT JOIN provider_badges pb ON pb.provider_id = u.uid
      )
    `

    const baseFilters: string[] = []
    const baseParams: Array<string | number> = []

    if (search) {
      baseFilters.push(`(
        COALESCE(ud.first_name, '') ILIKE $${baseParams.length + 1}
        OR COALESCE(ud.last_name, '') ILIKE $${baseParams.length + 1}
        OR COALESCE(ud.email, '') ILIKE $${baseParams.length + 1}
      )`)
      baseParams.push(`%${search}%`)
    }

    if (accountState === 'active') {
      baseFilters.push(`ud.is_active = TRUE AND ud.onboarding_completed = TRUE`)
    } else if (accountState === 'inactive') {
      baseFilters.push(`ud.is_active = FALSE`)
    } else if (accountState === 'onboarding') {
      baseFilters.push(`ud.onboarding_completed = FALSE`)
    }

    const needsReviewPredicate = `(
      NOT COALESCE(ud.npi_verified, false)
      OR NOT COALESCE(ud.stripe_connected, false)
      OR NOT COALESCE(ud.calendar_synced, false)
      OR NOT COALESCE(ud.onboarding_completed, false)
    )`
    const reviewReadyPredicate = `(
      COALESCE(ud.npi_verified, false)
      AND COALESCE(ud.stripe_connected, false)
      AND COALESCE(ud.calendar_synced, false)
      AND COALESCE(ud.onboarding_completed, false)
    )`
    const patientNeedsReviewPredicate = `(
      NOT COALESCE(ud.onboarding_completed, false)
      OR NOT EXISTS (
        SELECT 1
        FROM patient_profiles patient_profile
        WHERE patient_profile.patient_id = ud.uid
      )
      OR EXISTS (
        SELECT 1
        FROM patient_profiles patient_profile
        WHERE patient_profile.patient_id = ud.uid
          AND (
            COALESCE(patient_profile.emergency_contact_name, '') = ''
            OR COALESCE(patient_profile.emergency_contact_phone, '') = ''
            OR COALESCE(patient_profile.primary_insurance, '') = ''
          )
      )
    )`

    const listFilters = [...baseFilters]
    const listParams = [...baseParams]

    if (type === 'patient' || type === 'provider') {
      listFilters.push(`ud.user_type = $${listParams.length + 1}`)
      listParams.push(type)
    }

    if (type === 'provider' && reviewState === 'needs_review') {
      listFilters.push(needsReviewPredicate)
    } else if (type === 'provider' && reviewState === 'ready') {
      listFilters.push(reviewReadyPredicate)
    }

    const listWhereClause = listFilters.length > 0 ? `WHERE ${listFilters.join(' AND ')}` : ''
    const baseWhereClause = baseFilters.length > 0 ? `WHERE ${baseFilters.join(' AND ')}` : ''

    const query = `
      ${userDirectoryCte}
      SELECT 
        ud.uid, 
        ud.email, 
        ud.first_name, 
        ud.last_name, 
        ud.display_name, 
        ud.user_type, 
        ud.is_active, 
        ud.created_at,
        ud.onboarding_completed,
        ud.npi_verified,
        ud.npi_on_file,
        ud.stripe_connected,
        ud.calendar_synced,
        ud.stripe_status,
        ud.stripe_onboarding_complete,
        ud.stripe_charges_enabled,
        ud.stripe_payouts_enabled
      FROM user_directory ud
      ${listWhereClause}
      ORDER BY ud.created_at DESC
      LIMIT $${listParams.length + 1}
      OFFSET $${listParams.length + 2}
    `

    const usersResult = await db.query(query, [...listParams, pageSize, offset])
    const users = usersResult.rows

    const listCountQuery = `
      ${userDirectoryCte}
      SELECT COUNT(*)::int AS total
      FROM user_directory ud
      ${listWhereClause}
    `
    const listCountResult = await db.query(listCountQuery, listParams)
    const listCount = Number(listCountResult.rows[0]?.total ?? 0)

    const providerCountCondition =
      reviewState === 'needs_review'
        ? `ud.user_type = 'provider' AND ${needsReviewPredicate}`
        : reviewState === 'ready'
          ? `ud.user_type = 'provider' AND ${reviewReadyPredicate}`
          : `ud.user_type = 'provider'`

    const countQuery = `
      ${userDirectoryCte}
      SELECT
        COUNT(*) FILTER (WHERE ${providerCountCondition})::int AS providers,
        COUNT(*) FILTER (WHERE ud.user_type = 'patient')::int AS patients
      FROM user_directory ud
      ${baseWhereClause}
    `
    const countResult = await db.query(countQuery, baseParams)
    const counts = countResult.rows[0] ?? { providers: 0, patients: 0 }

    const reviewQueueFilters =
      type === 'patient'
        ? [...baseFilters, `ud.user_type = 'patient'`, patientNeedsReviewPredicate]
        : [...baseFilters, `ud.user_type = 'provider'`, needsReviewPredicate]
    const reviewQueueWhereClause = `WHERE ${reviewQueueFilters.join(' AND ')}`
    const reviewQueueQuery = `
      ${userDirectoryCte}
      SELECT
        ud.uid,
        ud.email,
        ud.first_name,
        ud.last_name,
        ud.created_at
      FROM user_directory ud
      ${reviewQueueWhereClause}
      ORDER BY ud.created_at DESC
      LIMIT $${baseParams.length + 1}
      OFFSET $${baseParams.length + 2}
    `
    const reviewQueueResult = await db.query(reviewQueueQuery, [
      ...baseParams,
      reviewPageSize,
      reviewOffset,
    ])
    const reviewQueueCountQuery = `
      ${userDirectoryCte}
      SELECT COUNT(*)::int AS total
      FROM user_directory ud
      ${reviewQueueWhereClause}
    `
    const reviewQueueCountResult = await db.query(reviewQueueCountQuery, baseParams)
    const reviewQueueTotal = Number(reviewQueueCountResult.rows[0]?.total ?? 0)

    // If fetching providers, we should get their onboarding statuses
    if (type === 'provider' || type === 'all') {
      const providerIds = users.filter(u => u.user_type === 'provider').map(u => u.uid)

      if (providerIds.length > 0) {
        const [sessionStatsResult, billingIssueStatsResult, disputeStatsResult] = await Promise.all(
          [
            db.query(
              `
              SELECT
                a.provider_id,
                COUNT(*)::int AS total_sessions,
                COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed_sessions,
                COUNT(*) FILTER (WHERE a.status IN ('cancelled', 'no_show'))::int AS cancelled_or_no_show_sessions
              FROM appointments a
              WHERE a.provider_id = ANY($1::text[])
              GROUP BY a.provider_id
            `,
              [providerIds]
            ),
            db.query(
              `
              SELECT
                a.provider_id,
                COUNT(*) FILTER (WHERE pb.status = 'failed')::int AS failed_charges
              FROM patient_billing pb
              JOIN appointments a ON a.id = pb.appointment_id
              WHERE a.provider_id = ANY($1::text[])
              GROUP BY a.provider_id
            `,
              [providerIds]
            ),
            db.query(
              `
              SELECT
                sd.provider_id,
                COUNT(*) FILTER (WHERE sd.status NOT IN ('won', 'lost'))::int AS active_disputes
              FROM stripe_disputes sd
              WHERE sd.provider_id = ANY($1::text[])
              GROUP BY sd.provider_id
            `,
              [providerIds]
            ),
          ]
        )

        const sessionStatsMap = new Map(sessionStatsResult.rows.map(row => [row.provider_id, row]))
        const billingIssueStatsMap = new Map(
          billingIssueStatsResult.rows.map(row => [row.provider_id, row])
        )
        const disputeStatsMap = new Map(disputeStatsResult.rows.map(row => [row.provider_id, row]))

        users.forEach(u => {
          if (u.user_type === 'provider') {
            const sessionStats = sessionStatsMap.get(u.uid)
            const billingIssueStats = billingIssueStatsMap.get(u.uid)
            const disputeStats = disputeStatsMap.get(u.uid)
            const totalSessions = Number(sessionStats?.total_sessions ?? 0)
            const completedSessions = Number(sessionStats?.completed_sessions ?? 0)
            const cancelledOrNoShowSessions = Number(
              sessionStats?.cancelled_or_no_show_sessions ?? 0
            )
            const completionRate =
              totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0
            const cancelOrNoShowRate =
              totalSessions > 0 ? Math.round((cancelledOrNoShowSessions / totalSessions) * 100) : 0

            u.provider_details = {
              npi_verified: Boolean(u.npi_verified),
              npi_on_file: Boolean(u.npi_on_file),
              stripe_connected: Boolean(u.stripe_connected),
              calendar_synced: Boolean(u.calendar_synced),
              stripe_status: u.stripe_status,
              stripe_onboarding_complete: Boolean(u.stripe_onboarding_complete),
              stripe_charges_enabled: Boolean(u.stripe_charges_enabled),
              stripe_payouts_enabled: Boolean(u.stripe_payouts_enabled),
              session_metrics: {
                total_sessions: totalSessions,
                completed_sessions: completedSessions,
                cancelled_or_no_show_sessions: cancelledOrNoShowSessions,
                completion_rate: completionRate,
                cancel_or_no_show_rate: cancelOrNoShowRate,
              },
              payment_issues: {
                failed_charges: Number(billingIssueStats?.failed_charges ?? 0),
                active_disputes: Number(disputeStats?.active_disputes ?? 0),
              },
            }
          }

          delete u.npi_verified
          delete u.npi_on_file
          delete u.stripe_connected
          delete u.calendar_synced
          delete u.stripe_status
          delete u.stripe_onboarding_complete
          delete u.stripe_charges_enabled
          delete u.stripe_payouts_enabled
        })
      } else {
        users.forEach(u => {
          delete u.npi_verified
          delete u.npi_on_file
          delete u.stripe_connected
          delete u.calendar_synced
          delete u.stripe_status
          delete u.stripe_onboarding_complete
          delete u.stripe_charges_enabled
          delete u.stripe_payouts_enabled
        })
      }
    }

    responseStatus = 200
    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_user_directory',
      metadata: {
        type,
        search,
        accountState,
        reviewState,
        page,
        pageSize,
        reviewPage,
        reviewPageSize,
      },
      req: request,
    })

    return NextResponse.json({
      users,
      pagination: {
        page,
        pageSize,
        total: listCount,
        totalPages: Math.max(Math.ceil(listCount / pageSize), 1),
      },
      counts: {
        providers: Number(counts.providers ?? 0),
        patients: Number(counts.patients ?? 0),
      },
      reviewQueue: reviewQueueResult.rows,
      reviewQueuePagination: {
        page: reviewPage,
        pageSize: reviewPageSize,
        total: reviewQueueTotal,
        totalPages: Math.max(Math.ceil(reviewQueueTotal / reviewPageSize), 1),
      },
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin users:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/users',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
