/**
 * List recordings for authenticated user (provider or patient)
 * GET /api/recordings
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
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

export const maxDuration = 8

export async function GET(request: NextRequest) {
  try {
    // Authenticate user
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const userId = decodedToken.uid

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    }

    const db = getPool()

    // Get query parameters
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status') // filter by status
    const limit = parseInt(searchParams.get('limit') || '50', 10)
    const offset = parseInt(searchParams.get('offset') || '0', 10)

    // Build query
    let query = `
      SELECT 
        r.id,
        r.appointment_id,
        r.egress_id,
        r.room_name,
        r.status,
        r.started_at,
        r.ended_at,
        r.recording_url,
        r.file_size_bytes,
        r.duration_seconds,
        r.created_at,
        r.updated_at,
        a.scheduled_at as appointment_date,
        p.display_name as provider_name,
        pt.display_name as patient_name
      FROM session_recordings r
      JOIN appointments a ON r.appointment_id = a.appointment_id
      LEFT JOIN users p ON a.provider_id = p.user_id
      LEFT JOIN users pt ON a.patient_id = pt.user_id
      WHERE (a.provider_id = $1 OR a.patient_id = $1)
    `

    const params: (string | number)[] = [userId]
    let paramIndex = 2

    if (status) {
      query += ` AND r.status = $${paramIndex}`
      params.push(status)
      paramIndex++
    }

    query += ` ORDER BY r.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`
    params.push(limit, offset)

    const result = await db.query(query, params)

    // Get total count
    let countQuery = `
      SELECT COUNT(*) as total
      FROM session_recordings r
      JOIN appointments a ON r.appointment_id = a.appointment_id
      WHERE (a.provider_id = $1 OR a.patient_id = $1)
    `
    const countParams: (string | number)[] = [userId]

    if (status) {
      countQuery += ` AND r.status = $2`
      countParams.push(status)
    }

    const countResult = await db.query(countQuery, countParams)
    const total = parseInt(countResult.rows[0].total, 10)

    const recordings = result.rows.map(row => ({
      id: row.id,
      appointmentId: row.appointment_id,
      egressId: row.egress_id,
      roomName: row.room_name,
      status: row.status,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      recordingUrl: row.recording_url,
      fileSizeBytes: row.file_size_bytes,
      durationSeconds: row.duration_seconds,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      appointmentDate: row.appointment_date,
      providerName: row.provider_name,
      patientName: row.patient_name,
    }))

    await auditLog(db, {
      userId,
      action: 'READ',
      resourceType: 'recording',
      metadata: { total, limit, offset },
      req: request,
    })

    return NextResponse.json({
      recordings,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error listing recordings:', err)
    return NextResponse.json({ error: err.message || 'Failed to list recordings' }, { status: 500 })
  }
}
