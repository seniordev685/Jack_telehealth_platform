/**
 * Recording Storage Service
 * Handles uploading and managing video recordings in Firebase Storage
 */

import { getStorageInstance } from '@/lib/firebase/admin'
import * as fs from 'fs'

export interface UploadRecordingOptions {
  appointmentId: string
  filePath: string
  fileName?: string
  metadata?: {
    providerId?: string
    patientId?: string
    duration?: number
    startedAt?: string
    endedAt?: string
  }
}

export interface RecordingFile {
  name: string
  fullPath: string
  downloadUrl: string
  size: number
  createdAt: Date
  metadata?: Record<string, unknown>
}

/**
 * Upload a recording file to Firebase Storage (using Admin SDK)
 */
export async function uploadRecording(options: UploadRecordingOptions): Promise<string> {
  const { appointmentId, filePath, fileName, metadata } = options

  try {
    // Read the file
    const fileBuffer = fs.readFileSync(filePath)

    // Generate storage path
    const timestamp = Date.now()
    const ext = filePath.split('.').pop() || 'mp4'
    const finalFileName = fileName || `${appointmentId}-${timestamp}.${ext}`
    const storagePath = `recordings/${appointmentId}/${finalFileName}`

    // Get Firebase Admin Storage instance
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const file = bucket.file(storagePath)

    // Prepare metadata
    interface UploadMetadata {
      contentType: string
      metadata: Record<string, string>
    }
    const inferredContentType = filePath.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4'
    const uploadMetadata: UploadMetadata = {
      contentType: inferredContentType,
      metadata: {
        appointmentId,
        uploadedAt: new Date().toISOString(),
        ...(metadata
          ? Object.fromEntries(Object.entries(metadata).map(([k, v]) => [k, String(v)]))
          : {}),
      },
    }

    // Upload file using Admin SDK
    await file.save(fileBuffer, {
      metadata: uploadMetadata,
      resumable: false, // For smaller files, use non-resumable upload
    })

    // Make file publicly accessible (or generate signed URL)
    // For now, we'll generate a signed URL that's valid for a long time
    const [signedUrl] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 365 * 24 * 60 * 60 * 1000, // 1 year
    })

    console.log(`Recording uploaded successfully: ${storagePath}`)
    console.log(`Download URL: ${signedUrl}`)

    // Return the signed URL (or we could return the gs:// path and generate signed URLs on-demand)
    return signedUrl
  } catch (error) {
    console.error('Error uploading recording:', error)
    throw new Error(
      `Failed to upload recording: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Get download URL for a recording (using Admin SDK)
 */
export async function getRecordingUrl(appointmentId: string, fileName: string): Promise<string> {
  try {
    const storagePath = `recordings/${appointmentId}/${fileName}`
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const file = bucket.file(storagePath)

    // Generate signed URL valid for 1 hour
    const [signedUrl] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 3600 * 1000, // 1 hour
    })

    return signedUrl
  } catch (error) {
    console.error('Error getting recording URL:', error)
    throw new Error(
      `Failed to get recording URL: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * List all recordings for an appointment (using Admin SDK)
 */
export async function listRecordings(appointmentId: string): Promise<RecordingFile[]> {
  try {
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const [files] = await bucket.getFiles({ prefix: `recordings/${appointmentId}/` })

    const recordings: RecordingFile[] = await Promise.all(
      files.map(async file => {
        const [metadata] = await file.getMetadata()
        const [downloadUrl] = await file.getSignedUrl({
          action: 'read',
          expires: Date.now() + 3600 * 1000, // 1 hour
        })

        return {
          name: file.name.split('/').pop() || file.name,
          fullPath: file.name,
          downloadUrl,
          size: parseInt(String(metadata.size || '0'), 10),
          createdAt: new Date(String(metadata.timeCreated || new Date().toISOString())),
          metadata: metadata.metadata || {},
        }
      })
    )

    return recordings
  } catch (error) {
    console.error('Error listing recordings:', error)
    throw new Error(
      `Failed to list recordings: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Delete a recording from storage (using Admin SDK)
 */
export async function deleteRecording(appointmentId: string, fileName: string): Promise<void> {
  try {
    const storagePath = `recordings/${appointmentId}/${fileName}`
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const file = bucket.file(storagePath)
    await file.delete()
    console.log(`Recording deleted: ${storagePath}`)
  } catch (error) {
    console.error('Error deleting recording:', error)
    throw new Error(
      `Failed to delete recording: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Delete all recordings for an appointment (using Admin SDK)
 */
export async function deleteAllRecordings(appointmentId: string): Promise<void> {
  try {
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const [files] = await bucket.getFiles({ prefix: `recordings/${appointmentId}/` })

    await Promise.all(
      files.map(async file => {
        await file.delete()
      })
    )

    console.log(`All recordings deleted for appointment: ${appointmentId}`)
  } catch (error) {
    console.error('Error deleting all recordings:', error)
    throw new Error(
      `Failed to delete all recordings: ${error instanceof Error ? error.message : 'Unknown error'}`
    )
  }
}

/**
 * Get file size in human-readable format
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'

  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))

  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
}

/**
 * Get recording duration from metadata
 */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}
