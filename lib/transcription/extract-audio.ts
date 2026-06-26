/**
 * Audio Extraction Utility
 * Extracts MP3 audio from an MP4 video file stored in GCS.
 * Used before sending video recordings to Google Cloud Speech-to-Text,
 * which cannot reliably process MP4 video containers.
 *
 * Pipeline: Download MP4 → ffmpeg extract audio → Upload MP3 → Return gs:// URI
 */

import * as path from 'path'
import * as fs from 'fs'
import ffmpegPath from 'ffmpeg-static'
import ffmpeg from 'fluent-ffmpeg'
import { getStorageInstance } from '@/lib/firebase/admin'

// Point fluent-ffmpeg at the bundled static binary
if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath)
}

/**
 * Given a gs:// URI of an MP4 video recording, downloads it, extracts the
 * audio track as MP3, uploads the MP3 back to GCS, and returns the new URI.
 *
 * @param mp4GcsUri     gs://bucket/path/to/recording.mp4
 * @param appointmentId used to namespace the output path
 * @returns             gs://bucket/transcription-audio/appointmentId/recording.mp3
 */
export async function extractAudioFromMp4(
  mp4GcsUri: string,
  appointmentId: string
): Promise<string> {
  const match = mp4GcsUri.match(/^gs:\/\/([^/]+)\/(.+)$/)
  if (!match) {
    throw new Error(`Invalid GCS URI: ${mp4GcsUri}`)
  }
  const [, bucketName, objectPath] = match

  const tmpDir = '/tmp'
  const uid = `${appointmentId}-${Date.now()}`
  const tmpMp4 = path.join(tmpDir, `${uid}-source.mp4`)
  const tmpMp3 = path.join(tmpDir, `${uid}-audio.mp3`)
  const outputObjectPath = `transcription-audio/${appointmentId}/${path.basename(objectPath, '.mp4')}.mp3`

  try {
    // 1. Download MP4 from GCS
    const storage = getStorageInstance()
    const bucket = storage.bucket(bucketName)

    console.log(`[AudioExtract] Downloading MP4: gs://${bucketName}/${objectPath}`)
    await bucket.file(objectPath).download({ destination: tmpMp4 })

    const mp4Size = fs.statSync(tmpMp4).size
    console.log(`[AudioExtract] Downloaded MP4: ${(mp4Size / 1024 / 1024).toFixed(1)} MB`)

    // 2. Extract audio using ffmpeg
    await new Promise<void>((resolve, reject) => {
      ffmpeg(tmpMp4)
        .noVideo()
        .audioCodec('libmp3lame')
        .audioBitrate(128)
        .audioFrequency(48000)
        .output(tmpMp3)
        .on('end', () => resolve())
        .on('error', (err: Error) => reject(err))
        .run()
    })

    const mp3Size = fs.statSync(tmpMp3).size
    console.log(`[AudioExtract] Extracted MP3: ${(mp3Size / 1024 / 1024).toFixed(1)} MB`)

    // 3. Upload MP3 back to GCS
    await bucket.upload(tmpMp3, {
      destination: outputObjectPath,
      metadata: { contentType: 'audio/mpeg' },
    })

    const mp3GcsUri = `gs://${bucketName}/${outputObjectPath}`
    console.log(`[AudioExtract] Uploaded MP3: ${mp3GcsUri}`)

    return mp3GcsUri
  } finally {
    // 4. Always clean up /tmp files
    for (const tmpFile of [tmpMp4, tmpMp3]) {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
