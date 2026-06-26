/** @jest-environment node */

import { requireAdmin, toAdminAuthErrorResponse } from '@/lib/admin/auth'
import { auth } from '@/lib/firebase/admin'

jest.mock('@/lib/firebase/admin', () => ({
  auth: {
    verifyIdToken: jest.fn(),
  },
}))

describe('admin auth helper', () => {
  const mockDb = {
    query: jest.fn(),
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('rejects when the bearer token is missing', async () => {
    await expect(requireAdmin(new Request('http://localhost'), mockDb as any)).rejects.toThrow(
      'ADMIN_AUTH_MISSING'
    )
  })

  it('returns the admin identity for a valid token', async () => {
    ;(auth.verifyIdToken as jest.Mock).mockResolvedValue({ uid: 'admin-123' })
    mockDb.query.mockResolvedValue({
      rows: [{ admin_id: 'admin-123', role: 'super_admin', permissions: { users: true } }],
    })

    const result = await requireAdmin(
      new Request('http://localhost', {
        headers: { Authorization: 'Bearer valid-token' },
      }),
      mockDb as any
    )

    expect(result).toEqual({
      uid: 'admin-123',
      role: 'super_admin',
      permissions: { users: true },
    })
  })

  it('rejects when role is not in allowedRoles', async () => {
    ;(auth.verifyIdToken as jest.Mock).mockResolvedValue({ uid: 'support-123' })
    mockDb.query.mockResolvedValue({
      rows: [{ admin_id: 'support-123', role: 'support', permissions: null }],
    })

    await expect(
      requireAdmin(
        new Request('http://localhost', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
        mockDb as any,
        { allowedRoles: ['super_admin'] }
      )
    ).rejects.toThrow('ADMIN_ROLE_FORBIDDEN')
  })

  it('maps forbidden role failures to a 403 response', async () => {
    const response = toAdminAuthErrorResponse(new Error('ADMIN_ROLE_FORBIDDEN'))

    expect(response?.status).toBe(403)
    await expect(response?.json()).resolves.toEqual({ error: 'Forbidden' })
  })

  it('maps forbidden admin auth failures to a 403 response', async () => {
    const response = toAdminAuthErrorResponse(new Error('ADMIN_AUTH_FORBIDDEN'))

    expect(response?.status).toBe(403)
    await expect(response?.json()).resolves.toEqual({ error: 'Forbidden' })
  })
})
