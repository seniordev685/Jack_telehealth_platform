import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

interface SupportTicketWebhookPayload {
  event?: string
  source?: string
  priority?: string
  triggeredByAdminId?: string
  ticket?: {
    type?: string
    title?: string
    description?: string
    tags?: string[]
  }
  context?: {
    billingId?: string
    billingStatus?: string
    amount?: string
    appointmentId?: string
    stripePaymentIntentId?: string
    patient?: {
      id?: string
      name?: string
      email?: string
    }
    provider?: {
      id?: string
      name?: string
      email?: string
    }
  }
}

function parseSignature(signatureHeader: string | null): string | null {
  if (!signatureHeader) return null
  const [scheme, signature] = signatureHeader.split('=')
  if (scheme !== 'sha256' || !signature) return null
  return signature
}

function isSignatureValid(
  rawBody: string,
  timestamp: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  const signature = parseSignature(signatureHeader)
  if (!signature) return false

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')

  try {
    return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))
  } catch {
    return false
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text()

    let body: SupportTicketWebhookPayload
    try {
      body = JSON.parse(rawBody) as SupportTicketWebhookPayload
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
    }

    const secret = process.env.SUPPORT_TICKET_WEBHOOK_SECRET
    if (secret) {
      const timestamp = request.headers.get('x-webhook-timestamp')
      const signature = request.headers.get('x-webhook-signature')
      if (!timestamp || !signature || !isSignatureValid(rawBody, timestamp, signature, secret)) {
        return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
      }
    }

    if (!body.event || body.event !== 'payment_issue_escalated') {
      return NextResponse.json({ error: 'Unsupported event type' }, { status: 400 })
    }

    const billingId = body.context?.billingId
    const ticketTitle = body.ticket?.title
    if (!billingId || !ticketTitle) {
      return NextResponse.json(
        { error: 'Missing required fields: context.billingId or ticket.title' },
        { status: 400 }
      )
    }

    const db = getPool()
    await auditLog(db, {
      userId: body.triggeredByAdminId || 'system-support-webhook',
      action: 'WRITE',
      resourceType: 'support_ticket_webhook',
      resourceId: billingId,
      metadata: {
        source: body.source || 'unknown',
        event: body.event,
        priority: body.priority || null,
        ticket: body.ticket || null,
        context: body.context || null,
        receivedAt: new Date().toISOString(),
      },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Support ticket webhook received',
      billingId,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Support Ticket Webhook] Error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
