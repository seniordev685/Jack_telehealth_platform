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
 * Get a signed download URL for a recording
 * GET /api/sessions/[id]/recordings/[recordingId]/download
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
    const appointmentQuery = `
      SELECT a.id, a.appointment_id, a.patient_id, a.provider_id
      FROM appointments a
      WHERE a.appointment_id = $1
        AND (a.patient_id = $2 OR a.provider_id = $2)
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [appointmentId, userId])

    if (appointmentResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found or unauthorized' }, { status: 404 })
    }

    const appointment = appointmentResult.rows[0]

    // Get recording details
    const recordingQuery = `
      SELECT recording_id, recording_url, recording_status
      FROM session_recordings
      WHERE recording_id = $1 AND appointment_id = $2
      LIMIT 1
    `
    const recordingResult = await db.query(recordingQuery, [recordingId, appointment.id])

    if (recordingResult.rows.length === 0) {
      return NextResponse.json({ error: 'Recording not found' }, { status: 404 })
    }

    const recording = recordingResult.rows[0]

    if (recording.recording_status !== 'completed') {
      return NextResponse.json(
        {
          error: 'Recording is not yet available',
          status: recording.recording_status,
        },
        { status: 400 }
      )
    }

    // Generate signed URL for Google Cloud Storage (Firebase Storage)
    try {
      const storage = getStorageInstance()
      const bucket = storage.bucket()

      // Parse the recording URL to extract the file path
      // Firebase Storage URLs can be in different formats:
      // 1. https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encodedPath}?alt=media&token={token}
      // 2. gs://{bucket}/{path}
      // 3. Direct path like "recordings/{appointmentId}/{fileName}"

      const filePath = recording.recording_url
      let extractedPath: string | null = null

      // If it's already a direct path (starts with recordings/), use it directly
      if (filePath.startsWith('recordings/')) {
        extractedPath = filePath
      }
      // If it's a Firebase Storage URL, extract the path
      else if (filePath.includes('firebasestorage.googleapis.com')) {
        try {
          // Parse the URL to extract the encoded path
          const url = new URL(filePath)
          const pathMatch = url.pathname.match(/\/o\/(.+)/)
          if (pathMatch) {
            // Decode the path (Firebase Storage URLs are URL-encoded, may have %2F for /)
            // First decode once to handle URL encoding
            let decoded = decodeURIComponent(pathMatch[1])
            // Handle double encoding (some URLs have %252F instead of %2F)
            if (decoded.includes('%')) {
              decoded = decodeURIComponent(decoded)
            }
            extractedPath = decoded
            console.log('Extracted path from Firebase Storage URL:', extractedPath)
          }
        } catch (urlError) {
          console.warn('Could not parse Firebase Storage URL:', urlError)
        }
      } else if (filePath.startsWith('gs://')) {
        // Extract path from gs:// URL
        extractedPath = filePath.replace(/^gs:\/\/[^/]+\//, '')
      }

      // Try to find the file using the extracted path
      let file: ReturnType<typeof bucket.file> | null = null

      if (extractedPath) {
        file = bucket.file(extractedPath)
        const [exists] = await file.exists()

        if (!exists) {
          console.log(
            `File not found at exact path: ${extractedPath}, searching in recordings folder...`
          )
          file = null
        }
      }

      // If file not found, search in the recordings folder
      if (!file) {
        console.log(`Searching for recording files in recordings/${appointmentId}/...`)
        const [files] = await bucket.getFiles({ prefix: `recordings/${appointmentId}/` })

        if (files.length === 0) {
          // If no files found, try searching without appointment ID prefix
          const [allFiles] = await bucket.getFiles({ prefix: `recordings/` })
          const matchingFile = allFiles.find(
            f =>
              f.name.includes(appointmentId) ||
              f.metadata?.metadata?.appointmentId === appointmentId
          )

          if (matchingFile) {
            file = matchingFile
            console.log(`Found recording file: ${matchingFile.name}`)
          } else {
            console.error(`No recording files found for appointment: ${appointmentId}`)
            // Fallback: return the original URL if it's a valid HTTP URL
            if (recording.recording_url && recording.recording_url.startsWith('http')) {
              console.log('Using recording URL directly as fallback')
              return NextResponse.json({
                success: true,
                downloadUrl: recording.recording_url,
                expiresIn: 3600,
                recording: {
                  id: recording.recording_id,
                  status: recording.recording_status,
                },
              })
            }
            return NextResponse.json(
              { error: 'Recording file not found in storage' },
              { status: 404 }
            )
          }
        } else {
          // Use the most recent file (last in array, or find by name if we have a hint)
          file = files[files.length - 1]
          console.log(`Using recording file: ${file.name}`)
        }
      }

      // Generate signed URL valid for 1 hour (3600 seconds)
      const [signedUrl] = await file.getSignedUrl({
        action: 'read',
        expires: Date.now() + 3600 * 1000, // 1 hour from now
      })

      auditLog(db, {
        userId,
        action: 'ACCESS',
        resourceType: 'recording',
        resourceId: recordingId,
        metadata: { appointmentId },
        req: request,
      })

      console.log(`Generated signed URL for recording: ${file.name}`)
      return NextResponse.json({
        success: true,
        downloadUrl: signedUrl,
        expiresIn: 3600, // 1 hour
        recording: {
          id: recording.recording_id,
          status: recording.recording_status,
        },
      })
    } catch (storageError: unknown) {
      console.error('Error generating GCS signed URL:', storageError)
      // If the recording_url is already a valid download URL, return it directly
      if (recording.recording_url && recording.recording_url.startsWith('http')) {
        console.log('Using recording URL directly as download URL (fallback)')
        return NextResponse.json({
          success: true,
          downloadUrl: recording.recording_url,
          expiresIn: 3600, // Assume 1 hour validity
          recording: {
            id: recording.recording_id,
            status: recording.recording_status,
          },
        })
      }
      throw storageError
    }
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error generating download URL:', error)
    return NextResponse.json(
      {
        error: 'Failed to generate download URL',
        details: err.message,
      },
      { status: 500 }
    )
  }
}
