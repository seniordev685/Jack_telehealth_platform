/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/sessions/[id]/summary/route'

jest.mock('@/lib/audit/logger', () => ({ auditLog: jest.fn() }))

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({ query: mockQuery })),
}))

function makeRequest(appointmentId: string, role = 'patient', uid = 'user-1') {
  return new NextRequest(
    `http://localhost/api/sessions/${appointmentId}/summary?role=${role}&uid=${uid}`
  )
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) }
}

beforeEach(() => {
  mockQuery.mockReset()
  process.env.DATABASE_URL = 'postgres://fake'
})

describe('GET /api/sessions/[id]/summary', () => {
  it('returns 400 if no appointment ID', async () => {
    const req = makeRequest('')
    const res = await GET(req, makeParams(''))
    expect(res.status).toBe(400)
  })

  it('returns { summary: null } when no summary exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] })
    const req = makeRequest('appt-001')
    const res = await GET(req, makeParams('appt-001'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.summary).toBeNull()
  })

  it('returns only patient_summary for role=patient', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          patient_summary: 'Patient-friendly recap of the session.',
          clinical_summary: 'Clinical SOAP summary for provider.',
          created_at: '2026-03-01T10:00:00Z',
        },
      ],
    })

    const req = makeRequest('appt-002', 'patient', 'pat-1')
    const res = await GET(req, makeParams('appt-002'))
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.summary.patient).toBe('Patient-friendly recap of the session.')
    expect(json.summary.clinical).toBeUndefined()
    expect(json.summary.createdAt).toBe('2026-03-01T10:00:00Z')
  })

  it('returns both summaries for role=provider', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          patient_summary: 'Patient-friendly recap.',
          clinical_summary: 'Clinical SOAP summary.',
          created_at: '2026-03-01T10:00:00Z',
        },
      ],
    })

    const req = makeRequest('appt-003', 'provider', 'prov-1')
    const res = await GET(req, makeParams('appt-003'))
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.summary.clinical).toBe('Clinical SOAP summary.')
    expect(json.summary.patient).toBe('Patient-friendly recap.')
  })

  it('returns { summary: null } when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL
    const req = makeRequest('appt-004')
    const res = await GET(req, makeParams('appt-004'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.summary).toBeNull()
    process.env.DATABASE_URL = 'postgres://fake'
  })
})
