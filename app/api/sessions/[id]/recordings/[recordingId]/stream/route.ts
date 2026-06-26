import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { auth, getStorageInstance } from '@/lib/firebase/admin'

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
 * Proxy-stream a recording file through our server to avoid CORS issues.
 * GET /api/sessions/[id]/recordings/[recordingId]/stream
 */
export async function GET(
  request: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; recordingId: string }> | { id: string; recordingId: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const appointmentId = resolvedParams.id
    const recordingId = resolvedParams.recordingId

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

    // Verify user has access to this appointment
    const appointmentResult = await db.query(
      `SELECT a.id, a.appointment_id, a.patient_id, a.provider_id
       FROM appointments a
       WHERE a.appointment_id = $1
         AND (a.patient_id = $2 OR a.provider_id = $2)
       LIMIT 1`,
      [appointmentId, userId]
    )

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    // Get recording details
    const recordingResult = await db.query(
      `SELECT recording_id, recording_url, recording_status, file_size_bytes
       FROM session_recordings
       WHERE recording_id = $1 AND appointment_id = $2
       LIMIT 1`,
      [recordingId, appointment.id]
    )

    if (recordingResult.rows.length === 0) {
      return NextResponse.json({ error: 'Recording not found' }, { status: 404 })
    }

    const recording = recordingResult.rows[0]

    if (recording.recording_status !== 'completed') {
      return NextResponse.json(
        { error: 'Recording is not yet available', status: recording.recording_status },
        { status: 400 }
      )
    }

    // Resolve the GCS file
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const file = await resolveFile(bucket, recording.recording_url, appointmentId)

    if (!file) {
      return NextResponse.json({ error: 'Recording file not found in storage' }, { status: 404 })
    }

    // Get file metadata for Content-Length
    const [metadata] = await file.getMetadata()
    const fileSize = metadata.size ? Number(metadata.size) : recording.file_size_bytes || 0
    const contentType = (metadata.contentType as string) || 'video/mp4'

    // Stream the file from GCS
    const readStream = file.createReadStream()

    const webStream = new ReadableStream({
      start(controller) {
        readStream.on('data', (chunk: Buffer) => {
          controller.enqueue(new Uint8Array(chunk))
        })
        readStream.on('end', () => {
          controller.close()
        })
        readStream.on('error', err => {
          console.error('Stream error:', err)
          controller.error(err)
        })
      },
      cancel() {
        readStream.destroy()
      },
    })

    auditLog(db, {
      userId,
      action: 'ACCESS',
      resourceType: 'recording',
      resourceId: recordingId,
      metadata: { appointmentId, method: 'stream' },
      req: request,
    })

    return new Response(webStream, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(fileSize),
        'Content-Disposition': `attachment; filename="recording-${recordingId}.mp4"`,
        'Cache-Control': 'private, no-cache',
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error streaming recording:', error)
    return NextResponse.json(
      { error: 'Failed to stream recording', details: err.message },
      { status: 500 }
    )
  }
}

/** Resolve a Firebase Storage file from various URL formats */
async function resolveFile(
  bucket: ReturnType<ReturnType<typeof getStorageInstance>['bucket']>,
  recordingUrl: string,
  appointmentId: string
) {
  let extractedPath: string | null = null

  if (recordingUrl.startsWith('recordings/')) {
    extractedPath = recordingUrl
  } else if (recordingUrl.includes('firebasestorage.googleapis.com')) {
    try {
      const url = new URL(recordingUrl)
      const pathMatch = url.pathname.match(/\/o\/(.+)/)
      if (pathMatch) {
        let decoded = decodeURIComponent(pathMatch[1])
        if (decoded.includes('%')) {
          decoded = decodeURIComponent(decoded)
        }
        extractedPath = decoded
      }
    } catch {
      // ignore parse error
    }
  } else if (recordingUrl.startsWith('gs://')) {
    extractedPath = recordingUrl.replace(/^gs:\/\/[^/]+\//, '')
  }

  // Try the extracted path first
  if (extractedPath) {
    const file = bucket.file(extractedPath)
    const [exists] = await file.exists()
    if (exists) return file
  }

  // Search in recordings folder
  const [files] = await bucket.getFiles({ prefix: `recordings/${appointmentId}/` })
  if (files.length > 0) return files[files.length - 1]

  // Broader search
  const [allFiles] = await bucket.getFiles({ prefix: 'recordings/' })
  return (
    allFiles.find(
      f => f.name.includes(appointmentId) || f.metadata?.metadata?.appointmentId === appointmentId
    ) || null
  )
}
