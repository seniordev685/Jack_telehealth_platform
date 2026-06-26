/** @jest-environment node */

const mockQuery = jest.fn()
const mockRequireAdmin = jest.fn()
const mockToAdminAuthErrorResponse = jest.fn()

jest.mock('pg', () => ({
  Pool: jest.fn(() => ({
    query: mockQuery,
  })),
}))

jest.mock('@/lib/admin/auth', () => ({
  requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
  toAdminAuthErrorResponse: (...args: unknown[]) => mockToAdminAuthErrorResponse(...args),
}))

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/admin/users/route'

describe('admin users route behavior', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.DATABASE_URL = 'postgres://localhost:5432/test'
    mockRequireAdmin.mockResolvedValue({ uid: 'admin-1', role: 'admin', permissions: null })
    mockToAdminAuthErrorResponse.mockReturnValue(null)
  })

  it('separates verified NPI status from NPI on file and includes active disputes', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            uid: 'provider-1',
            email: 'provider@example.com',
            first_name: 'Pat',
            last_name: 'Provider',
            display_name: 'Pat Provider',
            user_type: 'provider',
            is_active: true,
            created_at: '2026-01-01T00:00:00.000Z',
            onboarding_completed: true,
            npi_verified: false,
            npi_on_file: true,
            stripe_connected: true,
            calendar_synced: true,
            stripe_status: 'charges_enabled',
            stripe_onboarding_complete: true,
            stripe_charges_enabled: true,
            stripe_payouts_enabled: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({ rows: [{ providers: 1, patients: 0 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ total: 0 }] })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_id: 'provider-1',
            total_sessions: 10,
            completed_sessions: 8,
            cancelled_or_no_show_sessions: 2,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ provider_id: 'provider-1', failed_charges: 1 }],
      })
      .mockResolvedValueOnce({
        rows: [{ provider_id: 'provider-1', active_disputes: 2 }],
      })

    const response = await GET(
      new NextRequest('http://localhost/api/admin/users?type=provider&page=1&pageSize=10')
    )
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.users).toHaveLength(1)
    expect(payload.users[0].provider_details).toEqual({
      npi_verified: false,
      npi_on_file: true,
      stripe_connected: true,
      calendar_synced: true,
      stripe_status: 'charges_enabled',
      stripe_onboarding_complete: true,
      stripe_charges_enabled: true,
      stripe_payouts_enabled: true,
      session_metrics: {
        total_sessions: 10,
        completed_sessions: 8,
        cancelled_or_no_show_sessions: 2,
        completion_rate: 80,
        cancel_or_no_show_rate: 20,
      },
      payment_issues: {
        failed_charges: 1,
        active_disputes: 2,
      },
    })

    const executedQueries = mockQuery.mock.calls.map(([queryText]) => String(queryText))

    expect(executedQueries.some(query => query.includes('pp.npi IS NOT NULL AS npi_on_file'))).toBe(
      true
    )
    expect(
      executedQueries.some(query => query.includes(') OR pp.npi IS NOT NULL AS npi_verified'))
    ).toBe(false)
    expect(executedQueries.some(query => query.includes('FROM stripe_disputes sd'))).toBe(true)
  })

  it('applies the patient review predicate to the review queue query', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            uid: 'patient-1',
            email: 'patient@example.com',
            first_name: 'Paula',
            last_name: 'Patient',
            display_name: 'Paula Patient',
            user_type: 'patient',
            is_active: true,
            created_at: '2026-01-01T00:00:00.000Z',
            onboarding_completed: false,
            npi_verified: false,
            npi_on_file: false,
            stripe_connected: false,
            calendar_synced: false,
            stripe_status: 'not_connected',
            stripe_onboarding_complete: false,
            stripe_charges_enabled: false,
            stripe_payouts_enabled: false,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({ rows: [{ providers: 0, patients: 1 }] })
      .mockResolvedValueOnce({
        rows: [
          {
            uid: 'patient-1',
            email: 'patient@example.com',
            first_name: 'Paula',
            last_name: 'Patient',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })

    const response = await GET(
      new NextRequest('http://localhost/api/admin/users?type=patient&page=1&pageSize=10')
    )
    const payload = await response.json()

    expect(response.status).toBe(200)
    expect(payload.reviewQueue).toHaveLength(1)

    const executedQueries = mockQuery.mock.calls.map(([queryText]) => String(queryText))
    const patientReviewQuery = executedQueries.find(
      query =>
        query.includes("ud.user_type = 'patient'") &&
        query.includes('patient_profile.emergency_contact_name')
    )

    expect(patientReviewQuery).toBeDefined()
    expect(patientReviewQuery).toContain('NOT EXISTS')
    expect(patientReviewQuery).toContain('patient_profiles patient_profile')
  })
})
