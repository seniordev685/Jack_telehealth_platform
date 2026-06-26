import { NextResponse } from 'next/server'
import { Pool } from 'pg'
import { randomUUID } from 'crypto'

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

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { userId, type, title, message, actionUrl, metadata: _metadata } = body

    if (!userId || !type || !title || !message) {
      return NextResponse.json(
        { error: 'Missing required fields: userId, type, title, message' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()
    const notificationId = `notif_${randomUUID()}`

    const insertQuery = `
      INSERT INTO notifications (
        notification_id,
        user_id,
        notification_type,
        title,
        message,
        action_url,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
      RETURNING notification_id, created_at
    `

    const result = await db.query(insertQuery, [
      notificationId,
      userId,
      type,
      title,
      message,
      actionUrl || null,
    ])

    return NextResponse.json({
      success: true,
      notificationId: result.rows[0].notification_id,
      createdAt: result.rows[0].created_at,
    })
  } catch (error) {
    console.error('Error creating notification:', error)
    return NextResponse.json(
      {
        error: 'Failed to create notification',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
