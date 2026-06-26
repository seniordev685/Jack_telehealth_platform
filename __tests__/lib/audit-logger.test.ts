/** @jest-environment node */

import type { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

describe('audit logger', () => {
  it('automatically records endpoint path and request method in metadata', async () => {
    const mockDb = {
      query: jest.fn().mockResolvedValue({}),
    }

    await auditLog(mockDb as unknown as Pool, {
      userId: 'admin-123',
      action: 'READ',
      resourceType: 'admin_overview',
      metadata: { activityPage: 2 },
      req: new Request('http://localhost/api/admin/stats?activityPage=2', {
        method: 'GET',
        headers: {
          'user-agent': 'jest-test',
          'x-forwarded-for': '203.0.113.10',
        },
      }),
    })

    expect(mockDb.query).toHaveBeenCalledTimes(1)

    const [queryText, values] = mockDb.query.mock.calls[0]
    expect(String(queryText)).toContain('INSERT INTO audit_logs')
    expect(values[0]).toBe('admin-123')
    expect(values[1]).toBe('READ')
    expect(values[2]).toBe('admin_overview')
    expect(values[5]).toBe('203.0.113.10')
    expect(values[6]).toBe('jest-test')

    const metadata = JSON.parse(values[4])
    expect(metadata).toEqual({
      endpointPath: '/api/admin/stats',
      requestMethod: 'GET',
      queryString: '?activityPage=2',
      activityPage: 2,
    })
  })
})
