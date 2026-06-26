/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/ai/generate-notes/route'
import { auth } from '@/lib/firebase/admin'
import { generateSOAPNote, generateSessionSummary, assessRisk } from '@/lib/ai/gemini'

jest.mock('@/lib/firebase/admin', () => ({
  auth: {
    verifyIdToken: jest.fn(),
  },
}))

jest.mock('@/lib/ai/gemini', () => ({
  generateSOAPNote: jest.fn(),
  generateSessionSummary: jest.fn(),
  assessRisk: jest.fn(),
}))

jest.mock('@/lib/audit/logger', () => ({
  auditLog: jest.fn(),
}))

const mockQuery = jest.fn()

jest.mock('pg', () => ({
  Pool: jest.fn(() => ({
    query: mockQuery,
  })),
}))

describe('POST /api/ai/generate-notes', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.DATABASE_URL = 'postgres://fake'
    process.env.GEMINI_API_KEY = 'fake-key'
    ;(auth.verifyIdToken as jest.Mock).mockResolvedValue({ uid: 'provider-123' })
    ;(generateSOAPNote as jest.Mock).mockResolvedValue({
      subjective: 'Patient reports feeling anxious.',
      objective: 'Patient appears restless.',
      assessment: 'Generalized anxiety.',
      plan: 'Continue therapy.',
    })
    ;(generateSessionSummary as jest.Mock).mockResolvedValue({
      clinical: 'Clinical summary here.',
      patient: 'Patient summary here.',
    })
    ;(assessRisk as jest.Mock).mockResolvedValue([])
  })

  it('fails if provider has not consented to AI features', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ai_consent: false }] }) // Provider check

    const req = new NextRequest('http://localhost/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointmentId: 'appt-123',
        transcript: 'Hello, how are you?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toBe('Provider has not consented to AI-assisted features')
  })

  it('fails if patient has explicitly opted out of AI features', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ai_consent: true }] }) // Provider check
      .mockResolvedValueOnce({
        rows: [{ id: 1, patient_id: 'patient-456', patient_ai_consent: false }],
      }) // Patient check

    const req = new NextRequest('http://localhost/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointmentId: 'appt-123',
        transcript: 'Hello, how are you?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toBe('Patient has opted out of AI-assisted features')
  })

  it('succeeds if dual consent is present (patient explicit true)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ai_consent: true }] }) // Provider check
      .mockResolvedValueOnce({
        rows: [{ id: 1, patient_id: 'patient-456', patient_ai_consent: true }],
      }) // Patient check
      .mockResolvedValueOnce({ rows: [{ provider_first: 'John' }] }) // Context
      .mockResolvedValueOnce({ rows: [] }) // Specialties
      .mockResolvedValueOnce({ rows: [] }) // Existing note check
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert note
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert summary

    const req = new NextRequest('http://localhost/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointmentId: 'appt-123',
        transcript: 'Hello, how are you?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)

    expect(generateSOAPNote).toHaveBeenCalled()
    expect(generateSessionSummary).toHaveBeenCalled()
    expect(assessRisk).toHaveBeenCalled()

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.soapNote.subjective).toBe('Patient reports feeling anxious.')
  })

  it('succeeds if dual consent is present (patient implicit null/default)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ai_consent: true }] }) // Provider check
      .mockResolvedValueOnce({
        rows: [{ id: 1, patient_id: 'patient-456', patient_ai_consent: null }],
      }) // Patient check
      .mockResolvedValueOnce({ rows: [] }) // Context (fail gracefully)
      .mockResolvedValueOnce({ rows: [] }) // Existing note check
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert note
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert summary

    const req = new NextRequest('http://localhost/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointmentId: 'appt-123',
        transcript: 'Hello, how are you?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
  })

  it('flags risk correctly if risk is detected by AI', async () => {
    ;(assessRisk as jest.Mock).mockResolvedValueOnce([
      { category: 'suicidality', severity: 'high', note: 'Patient mentioned intent' },
    ])

    mockQuery
      .mockResolvedValueOnce({ rows: [{ ai_consent: true }] }) // Provider check
      .mockResolvedValueOnce({
        rows: [{ id: 1, patient_id: 'patient-456', patient_ai_consent: true }],
      }) // Patient check
      .mockResolvedValueOnce({ rows: [] }) // Context
      .mockResolvedValueOnce({ rows: [] }) // Existing note check
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert note
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert summary
      .mockResolvedValueOnce({ rowCount: 1 }) // Insert risk flag

    const req = new NextRequest('http://localhost/api/ai/generate-notes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appointmentId: 'appt-123',
        transcript: 'I want to end it all.',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.riskFlags).toHaveLength(1)
    expect(json.riskFlags[0].category).toBe('suicidality')

    // Check if the query for risk flags insertion was called
    const calls = mockQuery.mock.calls
    const riskInsertCall = calls.find(call => String(call[0]).includes('INSERT INTO risk_flags'))
    expect(riskInsertCall).toBeDefined()
    expect(riskInsertCall[1][3]).toContain('suicidality') // The JSON stringified flags
  })
})
