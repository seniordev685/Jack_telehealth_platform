import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { getAuthInstance, getStorageInstance } from '@/lib/firebase/admin'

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
 * POST /api/provider/introduction-video
 * Upload introduction video for a provider
 * Supports both direct file upload and URL input (YouTube/Vimeo)
 */
export async function POST(request: NextRequest) {
  try {
    const url = new URL(request.url)
    const providerId = url.searchParams.get('providerId')

    if (!providerId) {
      return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
    }

    // Verify authentication
    const authHeader = request.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    let decodedToken
    try {
      const auth = getAuthInstance()
      decodedToken = await auth.verifyIdToken(token)
    } catch (error) {
      console.error('Token verification error:', error)
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 })
    }

    // Verify user is the provider
    if (decodedToken.uid !== providerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const formData = await request.formData()
    const videoFile = formData.get('video') as File | null
    const inputVideoUrl = formData.get('videoUrl') as string | null

    if (!videoFile && !inputVideoUrl) {
      return NextResponse.json({ error: 'Missing video file or video URL' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // If video URL is provided (YouTube/Vimeo), save it directly
    if (inputVideoUrl) {
      // Validate URL format
      try {
        new URL(inputVideoUrl)
      } catch {
        return NextResponse.json({ error: 'Invalid video URL format' }, { status: 400 })
      }

      // Validate that URL is from YouTube, Vimeo, or Firebase Storage
      const trimmedUrl = inputVideoUrl.trim().toLowerCase()
      const isYouTube = trimmedUrl.includes('youtube.com') || trimmedUrl.includes('youtu.be')
      const isVimeo = trimmedUrl.includes('vimeo.com')
      const isFirebaseStorage =
        trimmedUrl.includes('firebasestorage.googleapis.com') ||
        trimmedUrl.includes('storage.googleapis.com')

      // Only validate if it's not a Firebase Storage URL (uploaded files)
      if (!isFirebaseStorage && !isYouTube && !isVimeo) {
        return NextResponse.json(
          { error: 'Only YouTube and Vimeo URLs are supported' },
          { status: 400 }
        )
      }

      // Check if column exists
      const columnCheck = await db.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'provider_profiles' 
        AND column_name = 'introduction_video_url'
      `)

      if (columnCheck.rows.length === 0) {
        // Add column if it doesn't exist
        await db.query(`
          ALTER TABLE provider_profiles
          ADD COLUMN IF NOT EXISTS introduction_video_url TEXT
        `)
      }

      // Update provider profile with video URL
      const updateResult = await db.query(
        `
        UPDATE provider_profiles
        SET introduction_video_url = $1, updated_at = NOW()
        WHERE provider_id = $2
        RETURNING introduction_video_url
      `,
        [inputVideoUrl, providerId]
      )

      // Verify the update was successful
      if (updateResult.rows.length === 0) {
        return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
      }

      const savedUrl = updateResult.rows[0].introduction_video_url

      return NextResponse.json({
        success: true,
        videoUrl: savedUrl,
        message: 'Introduction video URL saved successfully',
      })
    }

    // Handle file upload
    if (!videoFile) {
      return NextResponse.json({ error: 'No video file provided' }, { status: 400 })
    }

    // Validate file
    const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo']
    if (!allowedTypes.includes(videoFile.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Allowed types: MP4, WebM, MOV, AVI' },
        { status: 400 }
      )
    }

    const maxSizeMB = 100
    const maxSizeBytes = maxSizeMB * 1024 * 1024
    if (videoFile.size > maxSizeBytes) {
      return NextResponse.json(
        { error: `File size must be less than ${maxSizeMB}MB` },
        { status: 400 }
      )
    }

    // Upload to Firebase Storage
    const storage = getStorageInstance()
    const bucket = storage.bucket()
    const fileName = `providers/${providerId}/introduction-video-${Date.now()}.${videoFile.name.split('.').pop()}`
    const file = bucket.file(fileName)

    // Convert File to Buffer
    const arrayBuffer = await videoFile.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Upload file
    await file.save(buffer, {
      metadata: {
        contentType: videoFile.type,
        metadata: {
          uploadedBy: providerId,
          uploadedAt: new Date().toISOString(),
        },
      },
    })

    // Make file publicly accessible
    await file.makePublic()

    // Get public URL
    const storageVideoUrl = `https://storage.googleapis.com/${bucket.name}/${fileName}`

    // Check if column exists
    const columnCheck = await db.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'provider_profiles' 
      AND column_name = 'introduction_video_url'
    `)

    if (columnCheck.rows.length === 0) {
      // Add column if it doesn't exist
      await db.query(`
        ALTER TABLE provider_profiles
        ADD COLUMN introduction_video_url TEXT
      `)
    }

    // Update provider profile with video URL
    await db.query(
      `
      UPDATE provider_profiles
      SET introduction_video_url = $1, updated_at = NOW()
      WHERE provider_id = $2
    `,
      [storageVideoUrl, providerId]
    )

    return NextResponse.json({
      success: true,
      videoUrl: storageVideoUrl,
      message: 'Introduction video uploaded successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error uploading introduction video:', err)
    return NextResponse.json(
      {
        error: 'Failed to upload introduction video',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/provider/introduction-video
 * Delete introduction video for a provider
 */
export async function DELETE(request: NextRequest) {
  try {
    const url = new URL(request.url)
    const providerId = url.searchParams.get('providerId')

    if (!providerId) {
      return NextResponse.json({ error: 'Missing providerId parameter' }, { status: 400 })
    }

    // Verify authentication
    const authHeader = request.headers.get('authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    let decodedToken
    try {
      const auth = getAuthInstance()
      decodedToken = await auth.verifyIdToken(token)
    } catch (_error) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 })
    }

    // Verify user is the provider
    if (decodedToken.uid !== providerId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Get current video URL
    const result = await db.query(
      `
      SELECT introduction_video_url
      FROM provider_profiles
      WHERE provider_id = $1
    `,
      [providerId]
    )

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Provider not found' }, { status: 404 })
    }

    const videoUrl = result.rows[0].introduction_video_url

    // If video is stored in Firebase Storage, delete it
    if (
      videoUrl &&
      (videoUrl.includes('firebasestorage.googleapis.com') ||
        videoUrl.includes('storage.googleapis.com'))
    ) {
      try {
        const storage = getStorageInstance()
        const bucket = storage.bucket()

        // Extract file path from URL
        let fileName = ''

        if (videoUrl.includes('firebasestorage.googleapis.com')) {
          // Firebase Storage URL format: https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encodedPath}?alt=media
          const urlObj = new URL(videoUrl)
          const pathMatch = urlObj.pathname.match(/\/o\/(.+)/)
          if (pathMatch) {
            // Decode the path (handles %2F for slashes)
            fileName = decodeURIComponent(pathMatch[1].replace(/%2F/g, '/'))
          }
        } else if (videoUrl.includes('storage.googleapis.com')) {
          // Google Cloud Storage URL format: https://storage.googleapis.com/{bucket}/{path}
          const urlObj = new URL(videoUrl)
          const pathParts = urlObj.pathname.split('/').filter(p => p)
          // First part is bucket name, rest is the file path
          if (pathParts.length > 1) {
            fileName = pathParts.slice(1).join('/')
          }
        }

        if (fileName) {
          const file = bucket.file(fileName)
          await file.delete()
          console.log(`Successfully deleted video file: ${fileName}`)
        } else {
          console.warn('Could not extract file path from URL:', videoUrl)
        }
      } catch (error: unknown) {
        const err = error instanceof Error ? error : { message: String(error) }
        console.warn('Error deleting video from Firebase Storage:', err.message || String(error))
        // Continue even if deletion fails - client-side deletion may have already handled it
      }
    }

    // Remove video URL from database
    await db.query(
      `
      UPDATE provider_profiles
      SET introduction_video_url = NULL, updated_at = NOW()
      WHERE provider_id = $1
    `,
      [providerId]
    )

    return NextResponse.json({
      success: true,
      message: 'Introduction video deleted successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error deleting introduction video:', err)
    return NextResponse.json(
      {
        error: 'Failed to delete introduction video',
        details: err.message || 'Unknown error',
      },
      { status: 500 }
    )
  }
}
