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

export async function POST(request: NextRequest) {
  const startedAtMs = performance.now()
  let responseStatus = 500
  let actorUserId: string | undefined
  let db: Pool | null = null

  try {
    db = getPool()
    const monitorSecret = process.env.ADMIN_MONITOR_SECRET
    const requestSecret = request.headers.get('x-admin-monitor-secret')
    const triggeredBy =
      monitorSecret && requestSecret && requestSecret === monitorSecret
        ? 'system-monitor'
        : (await requireAdmin(request, db)).uid
    actorUserId = triggeredBy
    const snapshot = await getAdminHealthSnapshot(db, { dispatchAlerts: true })

    await auditLog(db, {
      userId: triggeredBy,
      action: 'WRITE',
      resourceType: 'admin_health_alert_dispatch',
      metadata: {
        triggeredBy,
        activeAlertCount: snapshot.alerting.activeAlerts.length,
        alertTriggered: snapshot.alerting.alertTriggered,
        alertDispatchError: snapshot.alerting.alertDispatchError,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json({
      triggeredBy,
      ...snapshot,
    })
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error dispatching admin health alerts:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/health/alerts',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
