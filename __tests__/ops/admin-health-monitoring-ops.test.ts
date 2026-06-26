import * as fs from 'fs'
import * as path from 'path'

describe('admin health monitoring automation wiring', () => {
  it('configures a scheduled GitHub workflow for the admin health alerts endpoint', () => {
    const workflowPath = path.join(
      process.cwd(),
      '.github',
      'workflows',
      'admin-health-monitor.yml'
    )
    const source = fs.readFileSync(workflowPath, 'utf8')

    expect(source).toContain('schedule:')
    expect(source).toContain("cron: '*/5 * * * *'")
    expect(source).toContain('workflow_dispatch:')
    expect(source).toContain('environment: FIREBASE_SERVICE_ACCOUNT')
    expect(source).toContain('/api/admin/health/alerts')
    expect(source).toContain('x-admin-monitor-secret')
    expect(source).toContain('ADMIN_MONITOR_SECRET')
  })

  it('exposes the admin monitor secret to the deployed app hosting environment', () => {
    const appHostingPath = path.join(process.cwd(), 'apphosting.yaml')
    const source = fs.readFileSync(appHostingPath, 'utf8')

    expect(source).toContain('- variable: ADMIN_MONITOR_SECRET')
    expect(source).toContain('secret: ADMIN_MONITOR_SECRET')
  })
})
