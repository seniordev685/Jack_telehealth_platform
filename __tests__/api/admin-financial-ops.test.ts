/**
 * Structural admin finance coverage tests.
 *
 * These verify the key admin finance surfaces exist and include
 * the new payout/dispute plumbing without requiring a live database.
 */

import * as fs from 'fs'
import * as path from 'path'

describe('Admin financial operations structure', () => {
  it('tracks Stripe payouts and disputes in the admin financials API', () => {
    const routePath = path.join(process.cwd(), 'app/api/admin/financials/route.ts')
    const source = fs.readFileSync(routePath, 'utf8')

    expect(source).toContain('stripe_payouts')
    expect(source).toContain('stripe_disputes')
    expect(source).toContain('stripe_payout_events')
    expect(source).toContain('stripe_dispute_events')
  })

  it('handles Stripe payout and dispute webhook events', () => {
    const webhookPath = path.join(process.cwd(), 'app/api/stripe/webhook/route.ts')
    const source = fs.readFileSync(webhookPath, 'utf8')

    expect(source).toContain("case 'payout.paid'")
    expect(source).toContain("case 'charge.dispute.created'")
    expect(source).toContain("case 'charge.dispute.closed'")
    expect(source).toContain('recordPayoutEvent')
    expect(source).toContain('recordDisputeEvent')
  })

  it('renders payout and dispute sections in the admin financials dashboard', () => {
    const pagePath = path.join(process.cwd(), 'app/dashboard/admin/financials/page.tsx')
    const source = fs.readFileSync(pagePath, 'utf8')

    expect(source).toContain('Payout Statuses')
    expect(source).toContain('Stripe Disputes')
    expect(source).toContain('/api/admin/disputes/intervene')
    expect(source).toContain('Stripe event history')
  })
})
