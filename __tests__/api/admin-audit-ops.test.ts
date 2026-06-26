/**
 * Structural admin audit coverage tests.
 */

import * as fs from 'fs'
import * as path from 'path'

describe('Admin audit coverage structure', () => {
  it('captures request path metadata in the shared audit logger', () => {
    const loggerPath = path.join(process.cwd(), 'lib/audit/logger.ts')
    const source = fs.readFileSync(loggerPath, 'utf8')

    expect(source).toContain('endpointPath')
    expect(source).toContain('requestMethod')
    expect(source).toContain('queryString')
  })

  it('audits read access across the main admin PHI routes', () => {
    const routes = [
      'app/api/admin/stats/route.ts',
      'app/api/admin/users/route.ts',
      'app/api/admin/financials/route.ts',
      'app/api/admin/payments/issues/route.ts',
      'app/api/admin/health/route.ts',
      'app/api/admin/health/alerts/route.ts',
    ]

    routes.forEach(routePath => {
      const source = fs.readFileSync(path.join(process.cwd(), routePath), 'utf8')
      expect(source).toContain('auditLog(')
    })
  })
})
