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

export async function GET(request: NextRequest, context: { params: Promise<{ uid: string }> }) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid
    const { uid } = await context.params

    const userResult = await db.query(
      `
      SELECT
        uid,
        email,
        first_name,
        last_name,
        display_name,
        phone,
        user_type,
        is_active,
        onboarding_completed,
        created_at
      FROM users
      WHERE uid = $1
      LIMIT 1
    `,
      [uid]
    )

    if (userResult.rows.length === 0) {
      responseStatus = 404
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const user = userResult.rows[0]

    if (user.user_type === 'provider') {
      const [profileResult, specialtiesResult, badgesResult, insuranceResult, metricsResult] =
        await Promise.all([
          db.query(
            `
            SELECT
              npi,
              credentials,
              bio,
              base_rate,
              session_length_minutes,
              timezone,
              practice_name,
              cal_com_username,
              stripe_connect_account_id,
              stripe_connect_status,
              stripe_onboarding_complete,
              stripe_charges_enabled,
              stripe_payouts_enabled,
              stripe_connected_at
            FROM provider_profiles
            WHERE provider_id = $1
            LIMIT 1
          `,
            [uid]
          ),
          db.query(
            `SELECT specialty FROM provider_specialties WHERE provider_id = $1 ORDER BY specialty`,
            [uid]
          ),
          db.query(
            `SELECT badge_type FROM provider_identity_badges WHERE provider_id = $1 ORDER BY badge_type`,
            [uid]
          ),
          db.query(
            `
            SELECT insurance_provider, is_enabled, rate_per_session
            FROM provider_insurance_panels
            WHERE provider_id = $1
            ORDER BY insurance_provider
          `,
            [uid]
          ),
          db.query(
            `
            SELECT
              COUNT(*)::int AS total_sessions,
              COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_sessions,
              COUNT(*) FILTER (WHERE status IN ('cancelled', 'no_show'))::int AS cancelled_sessions
            FROM appointments
            WHERE provider_id = $1
          `,
            [uid]
          ),
        ])

      await auditLog(db, {
        userId: admin.uid,
        action: 'READ',
        resourceType: 'admin_user_detail',
        resourceId: uid,
        req: request,
      })

      responseStatus = 200
      return NextResponse.json({
        user,
        providerProfile: profileResult.rows[0] ?? null,
        specialties: specialtiesResult.rows.map(row => row.specialty),
        identityBadges: badgesResult.rows.map(row => row.badge_type),
        insurancePanels: insuranceResult.rows,
        metrics: metricsResult.rows[0] ?? null,
      })
    }

    const [patientProfileResult, patientAppointmentsResult] = await Promise.all([
      db.query(
        `
        SELECT
          date_of_birth,
          primary_insurance,
          insurance_member_id,
          insurance_tier,
          stripe_customer_id,
          emergency_contact_name,
          emergency_contact_phone
        FROM patient_profiles
        WHERE patient_id = $1
        LIMIT 1
      `,
        [uid]
      ),
      db.query(
        `
        SELECT
          COUNT(*)::int AS total_sessions,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_sessions
        FROM appointments
        WHERE patient_id = $1
      `,
        [uid]
      ),
    ])

    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_user_detail',
      resourceId: uid,
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({
      user,
      patientProfile: patientProfileResult.rows[0] ?? null,
      metrics: patientAppointmentsResult.rows[0] ?? null,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin user detail:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/users/[uid]',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ uid: string }> }) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid
    const { uid } = await context.params
    const body = (await request.json()) as {
      is_active?: boolean
      onboarding_completed?: boolean
    }

    if (typeof body.is_active !== 'boolean' && typeof body.onboarding_completed !== 'boolean') {
      responseStatus = 400
      return NextResponse.json(
        { error: 'is_active or onboarding_completed must be provided' },
        { status: 400 }
      )
    }

    const updates: string[] = []
    const values: Array<string | boolean> = [uid]

    if (typeof body.is_active === 'boolean') {
      updates.push(`is_active = $${values.length + 1}`)
      values.push(body.is_active)
    }

    if (typeof body.onboarding_completed === 'boolean') {
      updates.push(`onboarding_completed = $${values.length + 1}`)
      values.push(body.onboarding_completed)
    }

    updates.push('updated_at = NOW()')

    const result = await db.query(
      `
      UPDATE users
      SET ${updates.join(', ')}
      WHERE uid = $1
      RETURNING uid, is_active, onboarding_completed
    `,
      values
    )

    if (result.rows.length === 0) {
      responseStatus = 404
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    await auditLog(db, {
      userId: admin.uid,
      action: 'WRITE',
      resourceType: 'admin_user_status',
      resourceId: uid,
      metadata: {
        is_active: body.is_active,
        onboarding_completed: body.onboarding_completed,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({ success: true, user: result.rows[0] })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error updating admin user status:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/users/[uid]',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
