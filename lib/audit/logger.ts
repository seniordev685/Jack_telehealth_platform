import { Pool } from 'pg'
import { NextRequest } from 'next/server'

export type AuditAction = 'READ' | 'WRITE' | 'DELETE' | 'ACCESS' | 'EXPORT'

export interface AuditParams {
  userId: string
  action: AuditAction
  resourceType: string
  resourceId?: string
  metadata?: Record<string, unknown>
  req?: NextRequest | Request
}

/**
 * Write a HIPAA-compliant audit log entry for any PHI access or modification.
 *
 * - Call this after successful auth verification in every route that touches PHI.
 * - Non-blocking: failures are swallowed so they never break the request flow.
 * - Pass `userId: 'system'` for automated/webhook actions with no human actor.
 *
 * @example
 * await auditLog(db, {
 *   userId: decodedToken.uid,
 *   action: 'READ',
 *   resourceType: 'appointment',
 *   resourceId: appointmentId,
 *   req: request,
 * })
 */
export async function auditLog(db: Pool, params: AuditParams): Promise<void> {
  const { userId, action, resourceType, resourceId, metadata, req } = params

  let ipAddress: string | null = null
  let userAgent: string | null = null
  let requestMetadata: Record<string, unknown> = {}

  if (req) {
    // NextRequest exposes headers directly
    const headers = req.headers
    userAgent = headers.get('user-agent') ?? null
    // Respect common reverse-proxy headers first
    ipAddress =
      headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? headers.get('x-real-ip') ?? null

    try {
      const requestUrl = new URL(req.url)
      requestMetadata = {
        endpointPath: requestUrl.pathname,
        requestMethod: req.method,
        queryString: requestUrl.search || null,
      }
    } catch (_error) {
      requestMetadata = {
        requestMethod: req.method,
      }
    }
  }

  const mergedMetadata = {
    ...requestMetadata,
    ...(metadata ?? {}),
  }
  const serializedMetadata =
    Object.keys(mergedMetadata).length > 0 ? JSON.stringify(mergedMetadata) : null

  try {
    await db.query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, metadata, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, action, resourceType, resourceId ?? null, serializedMetadata, ipAddress, userAgent]
    )
  } catch (err) {
    // Never let audit logging break the actual request
    console.error('[AuditLog] Failed to write audit entry:', err)
  }
}
