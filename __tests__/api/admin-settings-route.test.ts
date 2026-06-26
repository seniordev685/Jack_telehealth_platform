/** @jest-environment node */

const mockRequireAdmin = jest.fn()
const mockToAdminAuthErrorResponse = jest.fn()
const mockAuditLog = jest.fn()
const mockRecordAdminApiRequest = jest.fn()

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({
    query: mockQuery,
  })),
}))

jest.mock('@/lib/admin/auth', () => ({
  requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
  toAdminAuthErrorResponse: (...args: unknown[]) => mockToAdminAuthErrorResponse(...args),
}))

jest.mock('@/lib/audit/logger', () => ({
  auditLog: (...args: unknown[]) => mockAuditLog(...args),
}))

jest.mock('@/lib/admin/telemetry', () => ({
  recordAdminApiRequest: (...args: unknown[]) => mockRecordAdminApiRequest(...args),
}))

import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/admin/settings/route'

describe('admin settings route role-based access', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.DATABASE_URL = 'postgres://localhost:5432/test'
    mockToAdminAuthErrorResponse.mockReturnValue(null)
  })

  it('allows GET for any admin', async () => {
    mockRequireAdmin.mockResolvedValue({ uid: 'admin-123', role: 'admin' })
    mockQuery.mockResolvedValue({ rows: [] })

    const response = await GET(new NextRequest('http://localhost/api/admin/settings'))
    expect(response.status).toBe(200)
    expect(mockRequireAdmin).toHaveBeenCalledWith(expect.anything(), expect.anything()) // No role restriction for GET
  })

  it('rejects POST for non-super_admin', async () => {
    const error = new Error('ADMIN_ROLE_FORBIDDEN')
    mockRequireAdmin.mockRejectedValue(error)
    mockToAdminAuthErrorResponse.mockReturnValue(
      new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })
    )

    const response = await POST(
      new NextRequest('http://localhost/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify({ settings: [] }),
      })
    )
    expect(response.status).toBe(403)
    expect(mockRequireAdmin).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      allowedRoles: ['super_admin'],
    })
  })
})
