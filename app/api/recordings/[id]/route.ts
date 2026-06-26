/**
 * Get, download, or delete a specific recording
 * GET /api/recordings/[id] - Get recording details
 * DELETE /api/recordings/[id] - Delete recording
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'
import { deleteRecording } from '@/lib/recording/storage'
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

/**
 * Get recording details
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const recordingId = resolvedParams.id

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

    // Get recording with access check
    const query = `
      SELECT 
        r.*,
        a.scheduled_at as appointment_date,
        a.provider_id,
        a.patient_id,
        p.display_name as provider_name,
        pt.display_name as patient_name
      FROM session_recordings r
      JOIN appointments a ON r.appointment_id = a.appointment_id
      LEFT JOIN users p ON a.provider_id = p.user_id
      LEFT JOIN users pt ON a.patient_id = pt.user_id
      WHERE r.id = $1 AND (a.provider_id = $2 OR a.patient_id = $2)
      LIMIT 1
    `
    const result = await db.query(query, [recordingId, userId])

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Recording not found or unauthorized' }, { status: 404 })
    }

    const row = result.rows[0]

    await auditLog(db, {
      userId,
      action: 'READ',
      resourceType: 'recording',
      resourceId: recordingId,
      req: request,
    })

    return NextResponse.json({
      recording: {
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
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error getting recording:', err)
    return NextResponse.json({ error: err.message || 'Failed to get recording' }, { status: 500 })
  }
}

/**
 * Delete recording
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const recordingId = resolvedParams.id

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

    // Get recording with access check (only provider can delete)
    const query = `
      SELECT r.*, a.provider_id, a.patient_id
      FROM session_recordings r
      JOIN appointments a ON r.appointment_id = a.appointment_id
      WHERE r.id = $1 AND a.provider_id = $2
      LIMIT 1
    `
    const result = await db.query(query, [recordingId, userId])

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: 'Recording not found or unauthorized. Only providers can delete recordings.' },
        { status: 404 }
      )
    }

    const recording = result.rows[0]

    // Delete from Firebase Storage if URL exists
    if (recording.recording_url && recording.recording_url.includes('firebase')) {
      try {
        // Extract filename from URL
        const urlParts = recording.recording_url.split('/')
        const fileName = urlParts[urlParts.length - 1].split('?')[0]
        await deleteRecording(recording.appointment_id, fileName)
      } catch (storageError) {
        console.error('Error deleting from storage:', storageError)
        // Continue with database deletion even if storage deletion fails
      }
    }

    // Delete from database
    await db.query('DELETE FROM session_recordings WHERE id = $1', [recordingId])

    await auditLog(db, {
      userId,
      action: 'DELETE',
      resourceType: 'recording',
      resourceId: recordingId,
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Recording deleted successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error deleting recording:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to delete recording' },
      { status: 500 }
    )
  }
}
