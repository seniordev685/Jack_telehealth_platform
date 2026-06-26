/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/provider/patient-context/[patientId]/route'

jest.mock('@/lib/firebase/admin', () => ({
  auth: {
    verifyIdToken: jest.fn(),
  },
}))
jest.mock('@/lib/audit/logger', () => ({ auditLog: jest.fn() }))

const mockQuery = jest.fn()
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({ query: mockQuery })),
}))

import { auth } from '@/lib/firebase/admin'

function makeRequest(patientId: string) {
  return new NextRequest(`http://localhost/api/provider/patient-context/${patientId}`, {
    headers: { Authorization: 'Bearer valid-token' },
  })
}

function makeParams(patientId: string) {
  return { params: Promise.resolve({ patientId }) }
}

beforeEach(() => {
  mockQuery.mockReset()
  process.env.DATABASE_URL = 'postgres://fake'
  ;(auth.verifyIdToken as jest.Mock).mockResolvedValue({ uid: 'prov-1' })
})

describe('GET /api/provider/patient-context/[patientId]', () => {
  it('returns 401 if no Authorization header', async () => {
    const req = new NextRequest('http://localhost/api/provider/patient-context/pat-1')
    const res = await GET(req, makeParams('pat-1'))
    expect(res.status).toBe(401)
  })

  it('returns 403 if provider has no shared appointments with patient', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }) // access check → no shared appointments

    const res = await GET(makeRequest('pat-1'), makeParams('pat-1'))
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toContain('No shared appointment history')
  })

  it('returns patient context with session history and risk flags', async () => {
    mockQuery
      // 1. access check
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
      // 2. patient profile
      .mockResolvedValueOnce({
        rows: [
          {
            uid: 'pat-1',
            display_name: 'Jane Patient',
            first_name: 'Jane',
            last_name: 'Patient',
            avatar_url: null,
            primary_insurance: 'BlueCross',
          },
        ],
      })
      // 3. session summaries (last 5)
      .mockResolvedValueOnce({
        rows: [
          {
            appointment_id: 'appt-100',
            scheduled_at: '2026-02-15T14:00:00Z',
            clinical_summary: 'Patient discussed anxiety and coping strategies.',
            patient_summary: 'We talked about managing stress.',
            created_at: '2026-02-15T15:30:00Z',
          },
          {
            appointment_id: 'appt-090',
            scheduled_at: '2026-02-08T14:00:00Z',
            clinical_summary: 'Continued CBT framework for anxiety management.',
            patient_summary: 'We worked on thought patterns.',
            created_at: '2026-02-08T15:30:00Z',
          },
        ],
      })
      // 4. unreviewed risk flags
      .mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            appointment_id: 'appt-100',
            flags: [
              { category: 'suicidality', severity: 'medium', note: 'Passive ideation noted' },
            ],
            created_at: '2026-02-15T15:30:00Z',
          },
        ],
      })

    const res = await GET(makeRequest('pat-1'), makeParams('pat-1'))
    expect(res.status).toBe(200)
    const json = await res.json()

    // Patient profile
    expect(json.patient.displayName).toBe('Jane Patient')
    expect(json.patient.primaryInsurance).toBe('BlueCross')

    // Session history
    expect(json.sessionHistory).toHaveLength(2)
    expect(json.sessionHistory[0].appointmentId).toBe('appt-100')
    expect(json.sessionHistory[0].clinicalSummary).toBe(
      'Patient discussed anxiety and coping strategies.'
    )
    expect(json.sessionHistory[1].appointmentId).toBe('appt-090')

    // Risk flags
    expect(json.unreviewedRiskFlags).toHaveLength(1)
    expect(json.unreviewedRiskFlags[0].flags[0].category).toBe('suicidality')
  })

  it('returns empty session history and flags when none exist', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // access check
      .mockResolvedValueOnce({
        rows: [
          {
            uid: 'pat-2',
            display_name: 'New Patient',
            first_name: 'New',
            last_name: 'Patient',
            avatar_url: null,
            primary_insurance: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // no session summaries
      .mockResolvedValueOnce({ rows: [] }) // no risk flags

    const res = await GET(makeRequest('pat-2'), makeParams('pat-2'))
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.patient.displayName).toBe('New Patient')
    expect(json.sessionHistory).toHaveLength(0)
    expect(json.unreviewedRiskFlags).toHaveLength(0)
  })

  it('returns default no-DB response when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL
    const res = await GET(makeRequest('pat-3'), makeParams('pat-3'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.patient).toBeNull()
    expect(json.sessionHistory).toEqual([])
    expect(json.unreviewedRiskFlags).toEqual([])
    process.env.DATABASE_URL = 'postgres://fake'
  })
})
