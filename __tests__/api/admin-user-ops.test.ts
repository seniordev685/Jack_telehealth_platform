/**
 * Structural admin user operations tests.
 */

import * as fs from 'fs'
import * as path from 'path'

describe('Admin user operations structure', () => {
  it('has a writable admin settings route', () => {
    const routePath = path.join(process.cwd(), 'app/api/admin/settings/route.ts')
    const source = fs.readFileSync(routePath, 'utf8')

    expect(source).toContain('export async function POST')
    expect(source).toContain('EDITABLE_SYSTEM_SETTINGS')
  })

  it('has an admin user detail route with a PATCH action', () => {
    const routePath = path.join(process.cwd(), 'app/api/admin/users/[uid]/route.ts')
    const source = fs.readFileSync(routePath, 'utf8')

    expect(source).toContain('export async function GET')
    expect(source).toContain('export async function PATCH')
    expect(source).toContain('onboarding_completed')
  })

  it('shows provider review queue and detail links in the users page', () => {
    const pagePath = path.join(process.cwd(), 'app/dashboard/admin/users/page.tsx')
    const source = fs.readFileSync(pagePath, 'utf8')

    expect(source).toContain('Providers Requiring Review')
    expect(source).toContain('/dashboard/admin/users/${provider.uid}')
  })

  it('supports overview recent activity pagination', () => {
    const routePath = path.join(process.cwd(), 'app/api/admin/stats/route.ts')
    const pagePath = path.join(process.cwd(), 'app/dashboard/admin/page.tsx')
    const routeSource = fs.readFileSync(routePath, 'utf8')
    const pageSource = fs.readFileSync(pagePath, 'utf8')

    expect(routeSource).toContain('recentActivityPagination')
    expect(routeSource).toContain('activityPageSize')
    expect(pageSource).toContain('Activity page')
    expect(pageSource).toContain('activityPageSize')
  })
})
