import { createHmac } from 'crypto'

export interface WebhookDispatchOutcome {
  ok: boolean
  message: string
  details?: Record<string, unknown>
}

interface DispatchWebhookOptions {
  secret?: string
  maxAttempts?: number
  backoffMs?: number[]
}

export async function dispatchWebhook(
  url: string,
  payload: Record<string, unknown>,
  options?: DispatchWebhookOptions
): Promise<WebhookDispatchOutcome> {
  const maxAttempts = options?.maxAttempts ?? 3
  const backoffMs = options?.backoffMs ?? [400, 900]
  const body = JSON.stringify(payload)
  const dispatchedAt = new Date().toISOString()
  let lastError = 'Unknown webhook error'
  let lastStatus: number | null = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const timestamp = Math.floor(Date.now() / 1000).toString()

    if (options?.secret && !url.includes('discord.com/api/webhooks')) {
      const signature = createHmac('sha256', options.secret)
        .update(`${timestamp}.${body}`)
        .digest('hex')
      headers['x-webhook-signature'] = `sha256=${signature}`
      headers['x-webhook-timestamp'] = timestamp
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body,
      })

      lastStatus = response.status
      if (response.ok) {
        return {
          ok: true,
          message: `Webhook dispatched successfully on attempt ${attempt}`,
          details: {
            attempts: attempt,
            status: response.status,
            dispatchedAt,
          },
        }
      }

      const responseText = await response.text().catch(() => '')
      lastError = `Webhook returned ${response.status}${responseText ? `: ${responseText.slice(0, 200)}` : ''}`

      const shouldRetry = response.status >= 500 || response.status === 429
      if (!shouldRetry || attempt === maxAttempts) {
        break
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown webhook error'
      lastError = `Webhook dispatch failed: ${errorMessage}`
      if (attempt === maxAttempts) {
        break
      }
    }

    const waitMs = backoffMs[attempt - 1] ?? 1500
    await new Promise(resolve => setTimeout(resolve, waitMs))
  }

  return {
    ok: false,
    message: lastError,
    details: {
      attempts: maxAttempts,
      status: lastStatus,
      dispatchedAt,
    },
  }
}
