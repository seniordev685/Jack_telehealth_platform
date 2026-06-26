import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { randomUUID } from 'crypto'

interface Message {
  id: string
  from: string
  text: string
  time: string
  timestamp: Date
  isMe: boolean
  conversationId: string
  status?: 'sending' | 'sent' | 'delivered' | 'read'
}

interface Conversation {
  id: string
  name: string
  avatar: string
  lastMessage: string
  time: string
  unread: number
  online: boolean
}

interface MessageRow {
  message_id: string
  sender_id: string
  sender_name: string | null
  message_text: string | null
  created_at: Date | string
  is_read: boolean | null
}

interface ConversationRow {
  other_user_id: string
  other_user_name: string | null
  other_user_avatar: string | null
  last_message_text: string | null
  last_message_time: Date | string
  unread_count: number | null
}

// interface MessagesApiResponse {
//   conversations: Conversation[]
//   messages: Message[]
// }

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

// Helper: timeout wrapper for DB queries
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Messages DB query timeout after ${ms}ms: ${label}`)
      reject(err)
    }, ms)

    promise
      .then(value => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

// Format relative time
function formatRelativeTime(date: Date): string {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMinutes = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMinutes / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffMinutes < 1) return 'just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const uid = url.searchParams.get('uid')
  const conversationId = url.searchParams.get('conversationId')

  if (!uid) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
  }

  // If database is not configured, return empty data
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch messages')
    return NextResponse.json(
      { conversations: [], messages: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    if (conversationId) {
      // Get messages for a specific conversation
      // Parse conversationId (format: "patient-{uid}-provider-{uid}" or just provider UID)
      let otherUserId: string
      if (conversationId.includes('provider-')) {
        otherUserId = conversationId.split('provider-')[1]
      } else if (conversationId.includes('patient-')) {
        // Extract patient ID from format "patient-{uid}-provider-{uid}"
        const parts = conversationId.split('-')
        if (parts.length >= 4 && parts[0] === 'patient' && parts[2] === 'provider') {
          otherUserId = parts.slice(3).join('-') // Handle UIDs with dashes
        } else {
          otherUserId = conversationId
        }
      } else {
        otherUserId = conversationId
      }

      const messagesQuery = `
        SELECT
          m.message_id,
          m.sender_id,
          m.message_text,
          m.created_at,
          m.is_read,
          u.display_name AS sender_name,
          u.avatar_url AS sender_avatar
        FROM care_coordination_messages m
        LEFT JOIN users u ON m.sender_id = u.uid
        WHERE (
          (m.patient_id = $1 AND m.provider_id = $2) OR
          (m.provider_id = $1 AND m.patient_id = $2)
        )
        ORDER BY m.created_at ASC
        LIMIT 100
      `

      const messagesResult = await withTimeout(
        db.query(messagesQuery, [uid, otherUserId]),
        5000, // Increased timeout to 5 seconds
        'MESSAGES_QUERY'
      )

      const messages: Message[] = messagesResult.rows.map((row: MessageRow) => {
        const isMe = row.sender_id === uid
        const timestamp = new Date(row.created_at)
        return {
          id: row.message_id,
          from: isMe ? 'You' : row.sender_name || 'User',
          text: row.message_text || '',
          time: timestamp.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
          timestamp,
          isMe,
          conversationId,
          status: isMe ? (row.is_read ? 'read' : 'delivered') : undefined,
        }
      })

      auditLog(db, {
        userId: uid,
        action: 'READ',
        resourceType: 'messages',
        metadata: { conversationId },
        req: request,
      })

      return NextResponse.json({ messages }, { status: 200 })
    } else {
      // Get all conversations for the user
      const conversationsQuery = `
        SELECT DISTINCT
          CASE
            WHEN m.patient_id = $1 THEN m.provider_id
            ELSE m.patient_id
          END AS other_user_id,
          u.display_name AS other_user_name,
          u.avatar_url AS other_user_avatar,
          MAX(m.created_at) AS last_message_time,
          MAX(m.message_text) FILTER (WHERE m.created_at = (SELECT MAX(created_at) FROM care_coordination_messages WHERE (patient_id = $1 AND provider_id = CASE WHEN m.patient_id = $1 THEN m.provider_id ELSE m.patient_id END) OR (provider_id = $1 AND patient_id = CASE WHEN m.patient_id = $1 THEN m.provider_id ELSE m.patient_id END))) AS last_message_text,
          COUNT(*) FILTER (WHERE m.is_read = false AND m.sender_id <> $1) AS unread_count
        FROM care_coordination_messages m
        LEFT JOIN users u ON (
          CASE
            WHEN m.patient_id = $1 THEN u.uid = m.provider_id
            ELSE u.uid = m.patient_id
          END
        )
        WHERE m.patient_id = $1 OR m.provider_id = $1
        GROUP BY
          CASE
            WHEN m.patient_id = $1 THEN m.provider_id
            ELSE m.patient_id
          END,
          u.display_name,
          u.avatar_url
        ORDER BY MAX(m.created_at) DESC
        LIMIT 50
      `

      const conversationsResult = await withTimeout(
        db.query(conversationsQuery, [uid]),
        5000, // Increased timeout to 5 seconds
        'CONVERSATIONS_QUERY'
      )

      const conversations: Conversation[] = conversationsResult.rows.map((row: ConversationRow) => {
        const lastMessageTime = new Date(row.last_message_time)
        return {
          id: `patient-${uid}-provider-${row.other_user_id}`,
          name: row.other_user_name || 'User',
          avatar: row.other_user_avatar || '',
          lastMessage: row.last_message_text || '',
          time: formatRelativeTime(lastMessageTime),
          unread: Number(row.unread_count || 0),
          online: false, // Would need a separate system to track online status
        }
      })

      auditLog(db, { userId: uid, action: 'READ', resourceType: 'conversations', req: request })

      return NextResponse.json({ conversations }, { status: 200 })
    }
  } catch (error: unknown) {
    // Log detailed error information
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Messages DB query timed out after 5s:', error.message)
    } else {
      const err = error as { message?: string; code?: string; detail?: string; hint?: string }
      console.error('Error loading messages from PostgreSQL:', {
        message: err?.message,
        code: err?.code,
        detail: err?.detail,
        hint: err?.hint,
        stack: error instanceof Error ? error.stack : undefined,
      })
    }

    // Return empty data instead of mock data when database fails
    console.error('Database error - returning empty messages/conversations arrays')
    return NextResponse.json(
      {
        conversations: [],
        messages: [],
        _error: error instanceof Error ? error.message : 'Database connection failed',
      },
      { status: 200 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { senderId, patientId, providerId, messageText } = body

    if (!senderId || !messageText) {
      return NextResponse.json(
        { error: 'Sender ID and message text are required' },
        { status: 400 }
      )
    }

    if (!patientId || !providerId) {
      return NextResponse.json(
        { error: 'Patient ID and Provider ID are required' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Generate unique message_id
    const messageId = `msg_${randomUUID()}`

    // Insert message into care_coordination_messages
    const insertMessageQuery = `
      INSERT INTO care_coordination_messages (
        message_id,
        patient_id,
        provider_id,
        sender_id,
        message_text,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, NOW())
      RETURNING message_id, created_at
    `

    const result = await db.query(insertMessageQuery, [
      messageId,
      patientId,
      providerId,
      senderId,
      messageText,
    ])

    auditLog(db, {
      userId: senderId,
      action: 'WRITE',
      resourceType: 'message',
      resourceId: messageId,
      metadata: { patientId, providerId },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: {
        id: result.rows[0].message_id,
        text: messageText,
        timestamp: result.rows[0].created_at,
      },
    })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string }
    console.error('Error sending message:', {
      message: err?.message,
      code: err?.code,
      detail: err?.detail,
    })

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send message',
      },
      { status: 500 }
    )
  }
}
