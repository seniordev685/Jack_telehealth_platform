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

const EDITABLE_SYSTEM_SETTINGS = new Set([
  'platform_fee_percent',
  'alert_livekit_drop_rate_threshold_pct',
  'alert_api_latency_threshold_ms',
  'alert_api_errors_per_hour_threshold',
  'alert_stripe_failure_rate_threshold_pct',
  'alert_cooldown_minutes',
  'admin_alert_webhook_url',
  'admin_alert_email_to',
  'payment_issue_notification_webhook_url',
  'support_ticket_webhook_url',
])

export async function GET(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    db = getPool()
    const adminData = await requireAdmin(request, db)
    actorUserId = adminData.uid

    // Fetch Global System Settings
    const systemSettingsResult = await db.query(`
      SELECT setting_key, setting_value, description
      FROM system_settings
      ORDER BY setting_key
    `)

    responseStatus = 200
    return NextResponse.json({
      admin: adminData,
      systemSettings: systemSettingsResult.rows,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin settings:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/settings',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}

export async function POST(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    db = getPool()
    const admin = await requireAdmin(request, db, { allowedRoles: ['super_admin'] })
    actorUserId = admin.uid
    const body = (await request.json()) as {
      settings?: Array<{ setting_key: string; setting_value: string; description?: string | null }>
    }

    if (!body.settings?.length) {
      responseStatus = 400
      return NextResponse.json({ error: 'settings are required' }, { status: 400 })
    }

    const invalidKeys = body.settings
      .map(setting => setting.setting_key)
      .filter(key => !EDITABLE_SYSTEM_SETTINGS.has(key))

    if (invalidKeys.length > 0) {
      responseStatus = 400
      return NextResponse.json(
        { error: `Unsupported settings: ${invalidKeys.join(', ')}` },
        { status: 400 }
      )
    }

    for (const setting of body.settings) {
      await db.query(
        `
        INSERT INTO system_settings (setting_key, setting_value, description, updated_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (setting_key)
        DO UPDATE SET
          setting_value = EXCLUDED.setting_value,
          description = COALESCE(EXCLUDED.description, system_settings.description),
          updated_at = NOW()
      `,
        [setting.setting_key, setting.setting_value, setting.description ?? null]
      )
    }

    await auditLog(db, {
      userId: admin.uid,
      action: 'WRITE',
      resourceType: 'system_settings',
      metadata: {
        updatedKeys: body.settings.map(setting => setting.setting_key),
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error updating admin settings:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/settings',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
