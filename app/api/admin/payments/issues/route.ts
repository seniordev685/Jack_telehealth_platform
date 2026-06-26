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

export async function GET(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    const { searchParams } = new URL(request.url)
    const page = Math.max(Number(searchParams.get('page') || '1'), 1)
    const pageSize = Math.min(Math.max(Number(searchParams.get('pageSize') || '10'), 1), 50)
    const issuesStatus = searchParams.get('issuesStatus') || 'all'
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid

    const issueFilters = [`pb.status IN ('failed', 'refunded')`]
    if (issuesStatus === 'failed' || issuesStatus === 'refunded') {
      issueFilters.push(`pb.status = '${issuesStatus}'`)
    } else if (issuesStatus === 'escalated') {
      issueFilters.push(`escalation.status = 'dispatched'`)
    }
    const whereClause = `WHERE ${issueFilters.join(' AND ')}`

    const issuesResult = await db.query(
      `
      SELECT
        pb.billing_id,
        pb.status,
        pb.amount,
        pb.created_at,
        pb.stripe_payment_intent_id,
        a.appointment_id,
        patient.first_name AS patient_first_name,
        patient.last_name AS patient_last_name,
        patient.email AS patient_email,
        provider.first_name AS provider_first_name,
        provider.last_name AS provider_last_name,
        provider.email AS provider_email,
        escalation.created_at AS escalation_last_attempt_at,
        escalation.status AS escalation_status,
        escalation.message AS escalation_message
      FROM patient_billing pb
      LEFT JOIN appointments a ON a.id = pb.appointment_id
      LEFT JOIN users patient ON patient.uid = pb.patient_id
      LEFT JOIN users provider ON provider.uid = a.provider_id
      LEFT JOIN LATERAL (
        SELECT
          al.created_at,
          CASE
            WHEN COALESCE((al.metadata->'workflows'->'supportTicket'->>'ok')::boolean, false)
              THEN 'dispatched'
            ELSE 'failed'
          END AS status,
          al.metadata->'workflows'->'supportTicket'->>'message' AS message
        FROM audit_logs al
        WHERE al.resource_type = 'payment_issue'
          AND al.resource_id = pb.billing_id
          AND al.metadata->>'intervention_action' = 'escalate'
        ORDER BY al.created_at DESC
        LIMIT 1
      ) escalation ON TRUE
      ${whereClause}
      ORDER BY pb.created_at DESC
      LIMIT $1
      OFFSET $2
    `,
      [pageSize, (page - 1) * pageSize]
    )

    const countsResult = await db.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_charges,
        COUNT(*) FILTER (WHERE status = 'refunded')::int AS disputed_or_refunded
      FROM patient_billing
      WHERE status IN ('failed', 'refunded')
    `)

    const filteredCountsResult = await db.query(`
      SELECT COUNT(*)::int AS total
      FROM (
        SELECT
          pb.billing_id
        FROM patient_billing pb
        LEFT JOIN LATERAL (
          SELECT
            CASE
              WHEN COALESCE((al.metadata->'workflows'->'supportTicket'->>'ok')::boolean, false)
                THEN 'dispatched'
              ELSE 'failed'
            END AS status
          FROM audit_logs al
          WHERE al.resource_type = 'payment_issue'
            AND al.resource_id = pb.billing_id
            AND al.metadata->>'intervention_action' = 'escalate'
          ORDER BY al.created_at DESC
          LIMIT 1
        ) escalation ON TRUE
        ${whereClause}
      ) filtered_issues
    `)

    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_payment_issues',
      metadata: {
        page,
        pageSize,
        issuesStatus,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({
      paymentIssues: issuesResult.rows,
      issueCounts: countsResult.rows[0] ?? { failed_charges: 0, disputed_or_refunded: 0 },
      pagination: {
        page,
        pageSize,
        total: Number(filteredCountsResult.rows[0]?.total ?? 0),
        totalPages: Math.max(
          Math.ceil(Number(filteredCountsResult.rows[0]?.total ?? 0) / pageSize),
          1
        ),
      },
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching payment issues:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/payments/issues',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
