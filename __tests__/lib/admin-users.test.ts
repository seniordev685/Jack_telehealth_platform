import {
  getAdminAccountStatus,
  getProviderNpiState,
  getProviderPaymentIssueCount,
} from '@/lib/admin/users'

describe('admin users helpers', () => {
  it('treats inactive accounts as inactive even if onboarding is complete', () => {
    expect(getAdminAccountStatus({ is_active: false, onboarding_completed: true })).toBe('inactive')
  })

  it('treats active accounts with incomplete onboarding as onboarding', () => {
    expect(getAdminAccountStatus({ is_active: true, onboarding_completed: false })).toBe(
      'onboarding'
    )
  })

  it('treats only active and fully onboarded accounts as active', () => {
    expect(getAdminAccountStatus({ is_active: true, onboarding_completed: true })).toBe('active')
  })

  it('distinguishes verified NPI state from on-file and missing states', () => {
    expect(getProviderNpiState({ npi_verified: true, npi_on_file: true })).toBe('verified')
    expect(getProviderNpiState({ npi_verified: false, npi_on_file: true })).toBe('on_file')
    expect(getProviderNpiState({ npi_verified: false, npi_on_file: false })).toBe('missing')
  })

  it('sums failed charges and active disputes for provider payment issues', () => {
    expect(getProviderPaymentIssueCount({ failed_charges: 2, active_disputes: 3 })).toBe(5)
    expect(getProviderPaymentIssueCount({ failed_charges: -1, active_disputes: 2 })).toBe(2)
    expect(getProviderPaymentIssueCount()).toBe(0)
  })
})
