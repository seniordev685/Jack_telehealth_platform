/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/appointments/create-from-cal/route'

jest.mock('@/lib/audit/logger', () => ({ auditLog: jest.fn() }))
jest.mock('@/lib/notifications/server', () => ({ createServerNotification: jest.fn() }))

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({ query: mockQuery })),
}))

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/appointments/create-from-cal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const BASE_BODY = {
  providerId: 'prov-1',
  calComEventId: 'cal-event-42',
  startTime: '2026-04-15T14:00:00Z',
  endTime: '2026-04-15T14:50:00Z',
  patientEmail: 'patient@example.com',
}

// Shared mock sequences
function mockNewAppointment(hasCard: boolean) {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
    .mockResolvedValueOnce({ rows: [{ uid: 'pat-1', first_name: 'Jane', last_name: 'Doe' }] }) // patient
    .mockResolvedValueOnce({
      rows: [{ uid: 'prov-1', base_rate: '150', first_name: 'Dr', last_name: 'Smith' }],
    }) // provider
    .mockResolvedValueOnce({ rows: [{ locked: true }] }) // advisory lock
    .mockResolvedValueOnce({ rows: [] }) // existing check → none
    .mockResolvedValueOnce({ rows: [] }) // patient profile (no insurance)
    .mockResolvedValueOnce({
      // INSERT
      rows: [{ id: 1, appointment_id: 'appt_abc123', scheduled_at: '2026-04-15T14:00:00Z' }],
    })
    .mockResolvedValueOnce(
      // card check
      hasCard ? { rows: [{ '?column?': 1 }] } : { rows: [] }
    )
}

beforeEach(() => {
  mockQuery.mockReset()
  process.env.DATABASE_URL = 'postgres://fake'
})

describe('POST /api/appointments/create-from-cal', () => {
  it('returns 400 when required fields are missing', async () => {
    const res = await POST(makeRequest({ patientEmail: 'x@x.com' }))
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('Missing required fields')
  })

  it('returns 400 when patientEmail is missing', async () => {
    const res = await POST(
      makeRequest({
        providerId: 'prov-1',
        calComEventId: 'cal-1',
        startTime: '2026-04-15T14:00:00Z',
      })
    )
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('Patient email is required')
  })

  it('returns 500 when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL
    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(500)
    process.env.DATABASE_URL = 'postgres://fake'
  })

  it('returns 404 when patient email is not found', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
      .mockResolvedValueOnce({ rows: [] }) // patient not found
    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(404)
    const json = await res.json()
    expect(json.error).toBe('Patient not found')
  })

  it('returns 404 when provider is not found', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
      .mockResolvedValueOnce({ rows: [{ uid: 'pat-1' }] }) // patient found
      .mockResolvedValueOnce({ rows: [] }) // provider not found
    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(404)
    const json = await res.json()
    expect(json.error).toBe('Provider not found')
  })

  it('creates appointment and returns requiresCard: false when patient has a saved card', async () => {
    mockNewAppointment(true)
    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.appointmentId).toBe('appt_abc123')
    expect(json.requiresCard).toBe(false)
  })

  it('creates appointment and returns requiresCard: true when patient has no saved card', async () => {
    mockNewAppointment(false)
    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.requiresCard).toBe(true)
  })

  it('idempotency: returns requiresCard: false for existing appointment when patient has a card', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // SELECT 1
      .mockResolvedValueOnce({ rows: [{ uid: 'pat-1' }] }) // patient
      .mockResolvedValueOnce({ rows: [{ uid: 'prov-1', base_rate: '150' }] }) // provider
      .mockResolvedValueOnce({ rows: [{ locked: true }] }) // advisory lock
      .mockResolvedValueOnce({ rows: [{ id: 1, appointment_id: 'appt_existing' }] }) // existing found
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // card check → has card

    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.message).toBe('Appointment already exists')
    expect(json.appointmentId).toBe('appt_existing')
    expect(json.requiresCard).toBe(false)
  })

  it('idempotency: returns requiresCard: true for existing appointment when patient has no card', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
      .mockResolvedValueOnce({ rows: [{ uid: 'pat-1' }] })
      .mockResolvedValueOnce({ rows: [{ uid: 'prov-1', base_rate: '150' }] })
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, appointment_id: 'appt_existing' }] })
      .mockResolvedValueOnce({ rows: [] }) // card check → no card

    const res = await POST(makeRequest(BASE_BODY))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.requiresCard).toBe(true)
  })
})
