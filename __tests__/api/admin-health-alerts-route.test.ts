/** @jest-environment node */

const mockRequireAdmin = jest.fn()
const mockToAdminAuthErrorResponse = jest.fn()
const mockGetAdminHealthSnapshot = jest.fn()
const mockRecordAdminApiRequest = jest.fn()
const mockAuditLog = jest.fn()

jest.mock('pg', () => ({
  Pool: jest.fn(() => ({})),
}))

jest.mock('@/lib/admin/auth', () => ({
  requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
  toAdminAuthErrorResponse: (...args: unknown[]) => mockToAdminAuthErrorResponse(...args),
}))

jest.mock('@/lib/admin/health', () => ({
  getAdminHealthSnapshot: (...args: unknown[]) => mockGetAdminHealthSnapshot(...args),
}))

jest.mock('@/lib/admin/telemetry', () => ({
  recordAdminApiRequest: (...args: unknown[]) => mockRecordAdminApiRequest(...args),
}))

jest.mock('@/lib/audit/logger', () => ({
  auditLog: (...args: unknown[]) => mockAuditLog(...args),
}))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/admin/health/alerts/route'

describe('admin health alerts route', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.DATABASE_URL = 'postgres://localhost:5432/test'
    process.env.ADMIN_MONITOR_SECRET = 'monitor-secret'
    mockToAdminAuthErrorResponse.mockReturnValue(null)
    mockGetAdminHealthSnapshot.mockResolvedValue({
      systemMetrics: {
        api: { status: 'healthy', latency: 120, uptime: '99.9%', errorsLastHour: 0 },
        livekit: {
          status: 'healthy',
          droppedCallsRate: '0%',
          activeRooms: 0,
          errorsLastHour: 0,
        },
        stripe: { status: 'healthy', failedCaptureRate: '0%', errorsLastHour: 0 },
      },
      activeSessions: [],
      recentActivity: [],
      recentActivityPagination: {
        page: 1,
        pageSize: 10,
        total: 0,
        totalPages: 1,
      },
      alerting: {
        webhookConfigured: true,
        activeAlerts: [],
        alertTriggered: false,
        alertDispatchError: null,
      },
      timestamp: '2026-03-09T00:00:00.000Z',
    })
  })

  it('allows system monitor calls with the shared secret', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/admin/health/alerts', {
        method: 'POST',
        headers: {
          'x-admin-monitor-secret': 'monitor-secret',
        },
      })
    )
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.triggeredBy).toBe('system-monitor')
    expect(mockRequireAdmin).not.toHaveBeenCalled()
    expect(mockGetAdminHealthSnapshot).toHaveBeenCalledWith(expect.anything(), {
      dispatchAlerts: true,
    })
  })

  it('falls back to admin auth when the monitor secret is not supplied', async () => {
    mockRequireAdmin.mockResolvedValue({ uid: 'admin-123' })

    const response = await POST(
      new NextRequest('http://localhost/api/admin/health/alerts', {
        method: 'POST',
      })
    )
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.triggeredBy).toBe('admin-123')
    expect(mockRequireAdmin).toHaveBeenCalled()
  })
})
