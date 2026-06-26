import { NextResponse } from 'next/server'
import { Pool } from 'pg'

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

export async function PATCH(request: Request) {
  try {
    const body = await request.json()
    const { userId } = body

    if (!userId) {
      return NextResponse.json({ error: 'Missing required field: userId' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    const updateQuery = `
      UPDATE notifications
      SET is_read = true,
          read_at = CURRENT_TIMESTAMP
      WHERE user_id = $1
        AND is_read = false
    `

    const result = await db.query(updateQuery, [userId])

    return NextResponse.json({
      success: true,
      message: 'All notifications marked as read',
      updatedCount: (result as { rowCount?: number }).rowCount || 0,
    })
  } catch (error) {
    console.error('Error marking all notifications as read:', error)
    return NextResponse.json(
      {
        error: 'Failed to mark all notifications as read',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
