import { NextResponse } from 'next/server'
import type { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'

export interface AdminIdentity {
  uid: string
  role: 'admin' | 'super_admin' | 'support'
  permissions: Record<string, unknown> | null
}

function getBearerToken(request: Request): string | null {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return null
  }

  return authorization.slice('Bearer '.length).trim() || null
}

export async function requireAdmin(
  request: Request,
  db: Pool,
  options?: { allowedRoles?: AdminIdentity['role'][] }
): Promise<AdminIdentity> {
  const token = getBearerToken(request)
  if (!token) {
    throw new Error('ADMIN_AUTH_MISSING')
  }

  let decodedToken: { uid: string }
  try {
    decodedToken = await auth.verifyIdToken(token)
  } catch (_error) {
    throw new Error('ADMIN_AUTH_INVALID')
  }

  const adminResult = await db.query(
    `SELECT admin_id, role, permissions FROM admin_users WHERE admin_id = $1 LIMIT 1`,
    [decodedToken.uid]
  )

  if (adminResult.rows.length === 0) {
    throw new Error('ADMIN_AUTH_FORBIDDEN')
  }

  const admin = adminResult.rows[0]

  if (options?.allowedRoles && !options.allowedRoles.includes(admin.role)) {
    throw new Error('ADMIN_ROLE_FORBIDDEN')
  }

  return {
    uid: admin.admin_id,
    role: admin.role,
    permissions: admin.permissions ?? null,
  }
}

export function toAdminAuthErrorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : 'ADMIN_AUTH_UNKNOWN'

  if (message === 'ADMIN_AUTH_MISSING') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (message === 'ADMIN_AUTH_INVALID') {
    return NextResponse.json({ error: 'Invalid auth token' }, { status: 401 })
  }

  if (message === 'ADMIN_AUTH_FORBIDDEN' || message === 'ADMIN_ROLE_FORBIDDEN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  return null
}
