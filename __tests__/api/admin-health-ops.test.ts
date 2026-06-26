/**
 * Structural admin health coverage tests.
 */

import * as fs from 'fs'
import * as path from 'path'

describe('Admin health operations structure', () => {
  it('reads alert thresholds and webhook configuration from the shared health service', () => {
    const healthLibPath = path.join(process.cwd(), 'lib/admin/health.ts')
    const source = fs.readFileSync(healthLibPath, 'utf8')

    expect(source).toContain('alert_livekit_drop_rate_threshold_pct')
    expect(source).toContain('alert_api_latency_threshold_ms')
    expect(source).toContain('admin_alert_webhook_url')
    expect(source).toContain('dispatchWebhook')
  })

  it('uses the shared health snapshot in admin routes', () => {
    const statsRoutePath = path.join(process.cwd(), 'app/api/admin/stats/route.ts')
    const healthRoutePath = path.join(process.cwd(), 'app/api/admin/health/route.ts')
    const statsSource = fs.readFileSync(statsRoutePath, 'utf8')
    const healthSource = fs.readFileSync(healthRoutePath, 'utf8')

    expect(statsSource).toContain('getAdminHealthSnapshot')
    expect(healthSource).toContain('getAdminHealthSnapshot')
    expect(healthSource).toContain('dispatchAlerts')
  })
})
