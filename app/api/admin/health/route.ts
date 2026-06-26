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
      Math.max(Number(searchParams.get('activityPageSize') || '10'), 1),
      50
    )
    db = getPool()
    const admin = await requireAdmin(request, db)
    actorUserId = admin.uid
    const snapshot = await getAdminHealthSnapshot(db, {
      dispatchAlerts: false,
      activityPage,
      activityPageSize,
    })

    await auditLog(db, {
      userId: admin.uid,
      action: 'READ',
      resourceType: 'admin_health_snapshot',
      metadata: {
        activityPage,
        activityPageSize,
      },
      req: request,
    })

    responseStatus = 200
    return NextResponse.json(snapshot)
  } catch (error: unknown) {
    const authResponse = toAdminAuthErrorResponse(error)
    if (authResponse) {
      responseStatus = authResponse.status
      return authResponse
    }
    console.error('Error fetching admin health data:', error)
    responseStatus = 500
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  } finally {
    if (db) {
      await recordAdminApiRequest(db, {
        request,
        routePath: '/api/admin/health',
        startedAtMs,
        statusCode: responseStatus,
        userId: actorUserId,
      })
    }
  }
}
