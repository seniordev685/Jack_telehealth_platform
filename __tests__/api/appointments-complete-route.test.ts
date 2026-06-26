/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/appointments/complete/route'

jest.mock('@/lib/audit/logger', () => ({
  auditLog: jest.fn(),
}))

const mockStripeCreate = jest.fn()
jest.mock('@/lib/stripe/config', () => ({
  getStripe: jest.fn(() => ({
    paymentIntents: {
      create: mockStripeCreate,
    },
  })),
}))

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({
    query: mockQuery,
  })),
}))

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/appointments/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  // Reset once-queues AND call history between tests for full isolation
  mockQuery.mockReset()
  mockStripeCreate.mockReset()
  process.env.DATABASE_URL = 'postgres://fake'
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake'
})

describe('POST /api/appointments/complete', () => {
  it('returns 400 if appointmentId is missing', async () => {
    const req = makeRequest({})
    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('appointmentId is required')
  })

  it('returns 404 if appointment not found', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }) // checkQuery → not found
    const req = makeRequest({ appointmentId: 'appt-missing' })
    const res = await POST(req)
    expect(res.status).toBe(404)
  })

  it('completes appointment and triggers off-session capture successfully', async () => {
    mockStripeCreate.mockResolvedValue({ id: 'pi_test_123', status: 'succeeded' })

    mockQuery
      // 1. checkQuery: appointment exists
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            appointment_id: 'appt-001',
            status: 'active',
            patient_id: 'pat-1',
            provider_id: 'prov-1',
          },
        ],
      })
      // 2. updateQuery: status → needs_note
      .mockResolvedValueOnce({
        rows: [{ id: 1, appointment_id: 'appt-001', status: 'needs_note', ended_at: new Date() }],
      })
      // 3. notifications update
      .mockResolvedValueOnce({ rowCount: 0 })
      // [capture async] 4. patient_payment_methods (default card)
      .mockResolvedValueOnce({ rows: [{ stripe_payment_method_id: 'pm_card_visa' }] })
      // [capture async] 5. patient_profiles (stripe_customer_id)
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: 'cus_abc123' }] })
      // [capture async] 6. provider base_rate + patient insurance
      .mockResolvedValueOnce({
        rows: [{ base_rate: '150', primary_insurance: null, insurance_tier: null }],
      })
      // [capture async] 7. existing billing check (none)
      .mockResolvedValueOnce({ rows: [] })
      // [capture async] 8. update appointment payment_status = paid
      .mockResolvedValueOnce({ rowCount: 1 })
      // [capture async] 9. insert patient_billing
      .mockResolvedValueOnce({ rowCount: 1 })
      // [capture async] 10. existing provider_ledger check (none)
      .mockResolvedValueOnce({ rows: [] })
      // [capture async] 11. insert provider_ledger
      .mockResolvedValueOnce({ rowCount: 1 })

    const req = makeRequest({ appointmentId: 'appt-001' })
    const res = await POST(req)

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.appointment.status).toBe('needs_note')

    // Allow the async capture promise to settle
    await new Promise(r => setTimeout(r, 100))

    expect(mockStripeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 15000, // $150 * 100
        currency: 'usd',
        customer: 'cus_abc123',
        payment_method: 'pm_card_visa',
        confirm: true,
        off_session: true,
      })
    )

    // Verify appointment was updated to 'paid' after capture
    const calls = mockQuery.mock.calls
    const paidUpdate = calls.find(
      call => String(call[0]).includes('payment_status') && String(call[0]).includes("'paid'")
    )
    expect(paidUpdate).toBeDefined()
  })

  it('completes appointment even when patient has no saved card', async () => {
    mockQuery
      // 1. checkQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 2,
            appointment_id: 'appt-002',
            status: 'active',
            patient_id: 'pat-2',
            provider_id: 'prov-2',
          },
        ],
      })
      // 2. updateQuery
      .mockResolvedValueOnce({
        rows: [{ id: 2, appointment_id: 'appt-002', status: 'needs_note', ended_at: new Date() }],
      })
      // 3. notifications
      .mockResolvedValueOnce({ rowCount: 0 })
      // [capture async] 4. patient_payment_methods → no default card
      .mockResolvedValueOnce({ rows: [] })

    const req = makeRequest({ appointmentId: 'appt-002' })
    const res = await POST(req)

    expect(res.status).toBe(200)

    await new Promise(r => setTimeout(r, 100))

    // No Stripe call should be made
    expect(mockStripeCreate).not.toHaveBeenCalled()
  })

  it('records failed charge in patient_billing when card is declined', async () => {
    const stripeError = Object.assign(new Error('Your card was declined.'), {
      code: 'card_declined',
    })
    mockStripeCreate.mockRejectedValue(stripeError)

    mockQuery
      // 1. checkQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: 3,
            appointment_id: 'appt-003',
            status: 'active',
            patient_id: 'pat-3',
            provider_id: 'prov-3',
          },
        ],
      })
      // 2. updateQuery
      .mockResolvedValueOnce({
        rows: [{ id: 3, appointment_id: 'appt-003', status: 'needs_note', ended_at: new Date() }],
      })
      // 3. notifications
      .mockResolvedValueOnce({ rowCount: 0 })
      // [capture async] 4. patient_payment_methods (has a card)
      .mockResolvedValueOnce({ rows: [{ stripe_payment_method_id: 'pm_card_declined' }] })
      // [capture async] 5. patient_profiles
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: 'cus_def456' }] })
      // [capture async] 6. provider base_rate
      .mockResolvedValueOnce({
        rows: [{ base_rate: '200', primary_insurance: null, insurance_tier: null }],
      })
      // [capture async] 7. existing billing check
      .mockResolvedValueOnce({ rows: [] })
      // [capture async] failure path: 8. UPDATE appointments payment_status = failed
      .mockResolvedValueOnce({ rowCount: 1 })
      // [capture async] failure path: 9. INSERT patient_billing failed
      .mockResolvedValueOnce({ rowCount: 1 })

    const req = makeRequest({ appointmentId: 'appt-003' })
    const res = await POST(req)

    // Appointment still completes successfully (non-blocking)
    expect(res.status).toBe(200)

    await new Promise(r => setTimeout(r, 100))

    // Stripe was called
    expect(mockStripeCreate).toHaveBeenCalled()

    // Failed billing record was inserted
    const calls = mockQuery.mock.calls
    const failedBillingInsert = calls.find(
      call => String(call[0]).includes('patient_billing') && String(call[0]).includes("'failed'")
    )
    expect(failedBillingInsert).toBeDefined()
    expect(failedBillingInsert![1]).toContain('card_declined')
  })

  it('skips capture if appointment already has a paid billing record', async () => {
    mockQuery
      // 1. checkQuery (appointment is already needs_note from a previous call)
      .mockResolvedValueOnce({
        rows: [
          {
            id: 4,
            appointment_id: 'appt-004',
            status: 'needs_note',
            patient_id: 'pat-4',
            provider_id: 'prov-4',
          },
        ],
      })
      // 2. updateQuery → no rows (already in needs_note, where clause excludes it)
      .mockResolvedValueOnce({ rows: [] })
      // 3. notifications
      .mockResolvedValueOnce({ rowCount: 0 })
      // [capture async] 4. patient_payment_methods
      .mockResolvedValueOnce({ rows: [{ stripe_payment_method_id: 'pm_card_visa' }] })
      // [capture async] 5. patient_profiles
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: 'cus_abc' }] })
      // [capture async] 6. provider base_rate
      .mockResolvedValueOnce({
        rows: [{ base_rate: '150', primary_insurance: null, insurance_tier: null }],
      })
      // [capture async] 7. existing paid billing record found → idempotency skip
      .mockResolvedValueOnce({ rows: [{ id: 99 }] })

    const req = makeRequest({ appointmentId: 'appt-004' })
    const res = await POST(req)

    expect(res.status).toBe(200)

    await new Promise(r => setTimeout(r, 100))

    // Stripe should NOT be called since billing already exists
    expect(mockStripeCreate).not.toHaveBeenCalled()
  })
})
