/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET, PATCH } from '@/app/api/provider/risk-flags/route'

jest.mock('@/lib/audit/logger', () => ({ auditLog: jest.fn() }))

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({ query: mockQuery })),
}))

function makeGetRequest(providerId?: string) {
  const url = providerId
    ? `http://localhost/api/provider/risk-flags?providerId=${providerId}`
    : `http://localhost/api/provider/risk-flags`
  return new NextRequest(url)
}

function makePatchRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/provider/risk-flags', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
  process.env.DATABASE_URL = 'postgres://fake'
})

describe('GET /api/provider/risk-flags', () => {
  it('returns 400 if providerId is missing', async () => {
    const res = await GET(makeGetRequest())
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('providerId is required')
  })

  it('returns empty array when no flags exist', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    const res = await GET(makeGetRequest('prov-1'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.riskFlags).toEqual([])
  })

  it('returns formatted risk flags with patient info', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          appointment_uuid: 'appt-abc',
          patient_id: 'pat-1',
          patient_name: 'Jane Doe',
          patient_first_name: null,
          patient_last_name: null,
          patient_avatar: null,
          flags: [{ category: 'suicidality', severity: 'high', note: 'Patient mentioned intent' }],
          reviewed: false,
          created_at: '2026-03-01T09:00:00Z',
        },
      ],
    })

    const res = await GET(makeGetRequest('prov-1'))
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.riskFlags).toHaveLength(1)
    const flag = json.riskFlags[0]
    expect(flag.id).toBe(1)
    expect(flag.appointmentId).toBe('appt-abc')
    expect(flag.patientName).toBe('Jane Doe')
    expect(flag.flags[0].category).toBe('suicidality')
    expect(flag.reviewed).toBe(false)
  })

  it('falls back to first_name + last_name when display_name is null', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 2,
          appointment_uuid: 'appt-xyz',
          patient_id: 'pat-2',
          patient_name: null,
          patient_first_name: 'John',
          patient_last_name: 'Smith',
          patient_avatar: null,
          flags: [],
          reviewed: true,
          created_at: '2026-03-02T09:00:00Z',
        },
      ],
    })

    const res = await GET(makeGetRequest('prov-2'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.riskFlags[0].patientName).toBe('John Smith')
  })

  it('returns empty array when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL
    const res = await GET(makeGetRequest('prov-1'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.riskFlags).toEqual([])
    process.env.DATABASE_URL = 'postgres://fake'
  })
})

describe('PATCH /api/provider/risk-flags', () => {
  it('returns 400 if flagId or providerId is missing', async () => {
    const res1 = await PATCH(makePatchRequest({ providerId: 'prov-1' }))
    expect(res1.status).toBe(400)

    const res2 = await PATCH(makePatchRequest({ flagId: 1 }))
    expect(res2.status).toBe(400)
  })

  it('marks a risk flag as reviewed', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }) // UPDATE

    const res = await PATCH(makePatchRequest({ flagId: 42, providerId: 'prov-1' }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)

    // Verify the UPDATE query used the right flagId and providerId
    const [sql, params] = mockQuery.mock.calls[0]
    expect(String(sql)).toContain('reviewed = true')
    expect(params).toContain(42)
    expect(params).toContain('prov-1')
  })

  it('returns success when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL
    const res = await PATCH(makePatchRequest({ flagId: 1, providerId: 'prov-1' }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    process.env.DATABASE_URL = 'postgres://fake'
  })
})
