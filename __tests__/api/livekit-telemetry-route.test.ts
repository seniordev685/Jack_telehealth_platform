/** @jest-environment node */

const mockVerifyIdToken = jest.fn()
const mockRecordLivekitConnectionTelemetry = jest.fn()

jest.mock('pg', () => ({
  Pool: jest.fn(() => ({})),
}))

jest.mock('@/lib/firebase/admin', () => ({
  auth: {
    verifyIdToken: (...args: unknown[]) => mockVerifyIdToken(...args),
  },
}))

jest.mock('@/lib/admin/telemetry', () => ({
  recordLivekitConnectionTelemetry: (...args: unknown[]) =>
    mockRecordLivekitConnectionTelemetry(...args),
}))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/livekit/telemetry/route'

describe('livekit telemetry route', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.DATABASE_URL = 'postgres://localhost:5432/test'
    mockVerifyIdToken.mockResolvedValue({ uid: 'user-1' })
    mockRecordLivekitConnectionTelemetry.mockResolvedValue(undefined)
  })

  it('records a valid telemetry event', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/livekit/telemetry', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomName: 'room-1',
          appointmentId: 'appt-1',
          participantRole: 'provider',
          eventType: 'reconnecting',
          reason: 'network-instability',
        }),
      })
    )

    expect(response.status).toBe(200)
    expect(mockVerifyIdToken).toHaveBeenCalledWith('token-123')
    expect(mockRecordLivekitConnectionTelemetry).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: 'user-1',
        roomName: 'room-1',
        appointmentId: 'appt-1',
        participantRole: 'provider',
        eventType: 'reconnecting',
        reason: 'network-instability',
      })
    )
  })

  it('rejects invalid telemetry event types', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/livekit/telemetry', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-123',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          eventType: 'not-real',
        }),
      })
    )

    expect(response.status).toBe(400)
    expect(mockRecordLivekitConnectionTelemetry).not.toHaveBeenCalled()
  })
})
