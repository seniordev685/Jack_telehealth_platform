import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage'
import { app } from './config'

let storage: ReturnType<typeof getStorage> | null = null

function getStorageInstance() {
  if (!storage) {
    if (typeof window === 'undefined') {
      throw new Error('Firebase Storage can only be initialized on the client side')
    }
    storage = getStorage(app)
  }
  return storage
}

/**
 * Upload a video file to Firebase Storage
 * @param file - Video file to upload
 * @param path - Storage path (e.g., "providers/{providerId}/introduction-video.mp4")
 * @param onProgress - Optional progress callback (0-100)
 * @returns Download URL of the uploaded video
 */
export async function uploadVideo(
  file: File,
  path: string,
  onProgress?: (progress: number) => void
): Promise<string> {
  const storage = getStorageInstance()
  const storageRef = ref(storage, path)

  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, file)

    uploadTask.on(
      'state_changed',
      snapshot => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100
        if (onProgress) {
          onProgress(progress)
        }
      },
      error => {
        console.error('Video upload error:', error)
        reject(error)
      },
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref)
          resolve(downloadURL)
        } catch (error) {
          console.error('Error getting download URL:', error)
          reject(error)
        }
      }
    )
  })
}

/**
 * Extract storage path from Firebase Storage download URL
 * @param url - Firebase Storage download URL
 * @returns Storage path (e.g., "providers/{providerId}/introduction-video.mp4")
 */
function extractStoragePathFromUrl(url: string): string | null {
  try {
    // Firebase Storage URL format: https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encodedPath}?alt=media&token=...
    if (url.includes('firebasestorage.googleapis.com')) {
      const urlObj = new URL(url)
      const pathMatch = urlObj.pathname.match(/\/o\/(.+)/)
      if (pathMatch) {
        // Decode the path (handles %2F for slashes and other encoded characters)
        return decodeURIComponent(pathMatch[1])
      }
    }
    // Google Cloud Storage URL format: https://storage.googleapis.com/{bucket}/{path}
    else if (url.includes('storage.googleapis.com')) {
      const urlObj = new URL(url)
      const pathParts = urlObj.pathname.split('/').filter(p => p)
      // First part is bucket name, rest is the file path
      if (pathParts.length > 1) {
        return pathParts.slice(1).join('/')
      }
    }
  } catch (error) {
    console.error('Error extracting storage path from URL:', error)
  }
  return null
}

/**
 * Delete a file from Firebase Storage
 * @param pathOrUrl - Storage path or download URL to delete
 */
export async function deleteVideo(pathOrUrl: string): Promise<void> {
  const storage = getStorageInstance()

  // If it's a URL, extract the path first
  let storagePath: string
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    const extractedPath = extractStoragePathFromUrl(pathOrUrl)
    if (!extractedPath) {
      throw new Error(`Could not extract storage path from URL: ${pathOrUrl}`)
    }
    storagePath = extractedPath
  } else {
    // If it's already a path, use it directly
    storagePath = pathOrUrl
  }

  // Create reference and delete
  const storageRef = ref(storage, storagePath)
  await deleteObject(storageRef)
}

/**
 * Generate a thumbnail from a video file
 * @param videoFile - Video file
 * @param timeOffset - Time in seconds to capture thumbnail (default: 1 second)
 * @returns Blob of the thumbnail image
 */
export async function generateVideoThumbnail(
  videoFile: File,
  timeOffset: number = 1
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true

    video.onloadedmetadata = () => {
      video.currentTime = Math.min(timeOffset, video.duration / 2)
    }

    video.onseeked = () => {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Could not get canvas context'))
        return
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      canvas.toBlob(
        blob => {
          if (blob) {
            resolve(blob)
          } else {
            reject(new Error('Failed to generate thumbnail'))
          }
        },
        'image/jpeg',
        0.8
      )
    }

    video.onerror = error => {
      reject(error)
    }

    video.src = URL.createObjectURL(videoFile)
  })
}

/**
 * Get video duration from a video file
 * @param videoFile - Video file
 * @returns Duration in seconds
 */
export async function getVideoDuration(videoFile: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true

    video.onloadedmetadata = () => {
      URL.revokeObjectURL(video.src)
      resolve(video.duration)
    }

    video.onerror = error => {
      URL.revokeObjectURL(video.src)
      reject(error)
    }

    video.src = URL.createObjectURL(videoFile)
  })
}

/**
 * Validate video file
 * @param file - File to validate
 * @param maxSizeMB - Maximum file size in MB (default: 100MB)
 * @returns Validation result
 */
export function validateVideoFile(
  file: File,
  maxSizeMB: number = 100
): { valid: boolean; error?: string } {
  // Check file type
  const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo']
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: `Invalid file type. Allowed types: MP4, WebM, MOV, AVI`,
    }
  }

  // Check file size
  const maxSizeBytes = maxSizeMB * 1024 * 1024
  if (file.size > maxSizeBytes) {
    return {
      valid: false,
      error: `File size must be less than ${maxSizeMB}MB`,
    }
  }

  return { valid: true }
}

/**
 * Extract YouTube video ID from URL
 */
export function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /youtube\.com\/watch\?.*v=([^&\n?#]+)/,
  ]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match && match[1]) {
      return match[1]
    }
  }

  return null
}

/**
 * Extract Vimeo video ID from URL
 */
export function extractVimeoId(url: string): string | null {
  const patterns = [/(?:vimeo\.com\/)(\d+)/, /(?:player\.vimeo\.com\/video\/)(\d+)/]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match && match[1]) {
      return match[1]
    }
  }

  return null
}

/**
 * Check if URL is a YouTube or Vimeo URL
 */
export function isVideoPlatformUrl(url: string): {
  platform: 'youtube' | 'vimeo' | null
  id: string | null
} {
  const youtubeId = extractYouTubeId(url)
  if (youtubeId) {
    return { platform: 'youtube', id: youtubeId }
  }

  const vimeoId = extractVimeoId(url)
  if (vimeoId) {
    return { platform: 'vimeo', id: vimeoId }
  }

  return { platform: null, id: null }
}
