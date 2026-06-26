import type { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

export const ADMIN_API_REQUEST_RESOURCE_TYPE = 'admin_api_request'
export const LIVEKIT_CONNECTION_METRIC_RESOURCE_TYPE = 'livekit_connection_metric'
export const HEALTH_TELEMETRY_RESOURCE_TYPES = [
  ADMIN_API_REQUEST_RESOURCE_TYPE,
  LIVEKIT_CONNECTION_METRIC_RESOURCE_TYPE,
] as const

interface RecordAdminApiRequestParams {
  request: Request
  routePath: string
  startedAtMs: number
  statusCode: number
  userId?: string
}

export async function recordAdminApiRequest(
  db: Pool,
  params: RecordAdminApiRequestParams
): Promise<void> {
  const durationMs = Math.max(Math.round(performance.now() - params.startedAtMs), 0)

  await auditLog(db, {
    userId: params.userId ?? 'system-admin-api',
    action: 'ACCESS',
    resourceType: ADMIN_API_REQUEST_RESOURCE_TYPE,
    resourceId: params.routePath,
    metadata: {
      routePath: params.routePath,
      pathname: new URL(params.request.url).pathname,
      method: params.request.method,
      statusCode: params.statusCode,
      durationMs,
      isServerError: params.statusCode >= 500,
    },
    req: params.request,
  })
}

export type LivekitTelemetryEvent =
  | 'connected'
  | 'connect_failed'
  | 'unexpected_disconnect'
  | 'reconnecting'
  | 'reconnected'

interface RecordLivekitConnectionTelemetryParams {
  request: Request
  userId: string
  roomName?: string | null
  appointmentId?: string | null
  participantRole?: string | null
  eventType: LivekitTelemetryEvent
  reason?: string | null
  details?: Record<string, unknown>
}

export async function recordLivekitConnectionTelemetry(
  db: Pool,
  params: RecordLivekitConnectionTelemetryParams
): Promise<void> {
  await auditLog(db, {
    userId: params.userId,
    action: 'WRITE',
    resourceType: LIVEKIT_CONNECTION_METRIC_RESOURCE_TYPE,
    resourceId: params.roomName ?? params.appointmentId ?? 'livekit-room',
    metadata: {
      roomName: params.roomName ?? null,
      appointmentId: params.appointmentId ?? null,
      participantRole: params.participantRole ?? null,
      eventType: params.eventType,
      reason: params.reason ?? null,
      ...(params.details ? { details: params.details } : {}),
    },
    req: params.request,
  })
}
