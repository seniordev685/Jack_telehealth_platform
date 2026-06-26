/** @jest-environment node */

import { dispatchWebhook } from '@/lib/webhooks/dispatch'

describe('dispatchWebhook', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    global.fetch = jest.fn() as jest.Mock
  })

  it('retries retryable responses and succeeds on the next attempt', async () => {
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce(new Response('server error', { status: 500 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))

    const outcome = await dispatchWebhook(
      'https://example.com/webhook',
      { event: 'test' },
      { maxAttempts: 2, backoffMs: [0] }
    )

    expect(outcome.ok).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('adds signed webhook headers when a secret is provided', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce(new Response('{}', { status: 200 }))

    await dispatchWebhook(
      'https://example.com/webhook',
      { event: 'signed' },
      { secret: 'top-secret', maxAttempts: 1 }
    )

    const requestInit = (global.fetch as jest.Mock).mock.calls[0][1]
    expect(requestInit.headers['x-webhook-signature']).toMatch(/^sha256=/)
    expect(requestInit.headers['x-webhook-timestamp']).toBeTruthy()
  })
})
