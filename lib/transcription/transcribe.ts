/**
 * Core Transcription Logic (V2 API)
 * Sends audio to Google Cloud Speech-to-Text V2 and returns a formatted transcript.
 * Uses batchRecognize with auto_decoding_config to support MP4/video containers.
 */

import { getSpeechClient, getProjectId } from './client'
import { TranscriptionContext, buildPhraseHints } from './context'
import { formatDiarizedTranscript, calculateAverageConfidence, countWords } from './format'

export interface TranscriptionResult {
  transcript: string
  rawResults: object
  durationSeconds: number
  wordCount: number
  averageConfidence: number
}

/**
 * Convert a Firebase Storage URL or signed URL to a gs:// URI.
 *
 * Handles:
 *   - Already gs:// URIs → pass through
 *   - https://storage.googleapis.com/bucket/path
 *   - https://firebasestorage.googleapis.com/v0/b/bucket/o/path?token=...
 *   - Signed URLs with query params
 *   - Relative GCS object paths (e.g., "recordings/appt_xxx/file.mp4")
 */
export function toGcsUri(url: string): string {
  // Already a gs:// URI
  if (url.startsWith('gs://')) return url

  try {
    const parsed = new URL(url)

    // https://storage.googleapis.com/bucket/path/to/file
    if (parsed.hostname === 'storage.googleapis.com') {
      const pathParts = parsed.pathname.split('/').filter(Boolean)
      const bucket = pathParts[0]
      const objectPath = pathParts.slice(1).join('/')
      return `gs://${bucket}/${objectPath}`
    }

    // https://firebasestorage.googleapis.com/v0/b/bucket/o/path%2Fto%2Ffile?...
    if (parsed.hostname === 'firebasestorage.googleapis.com') {
      const match = parsed.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)/)
      if (match) {
        const bucket = match[1]
        const objectPath = decodeURIComponent(match[2])
        return `gs://${bucket}/${objectPath}`
      }
    }

    // Signed URL from Google Cloud Storage
    if (parsed.hostname === 'storage.cloud.google.com') {
      const pathParts = parsed.pathname.split('/').filter(Boolean)
      const bucket = pathParts[0]
      const objectPath = pathParts.slice(1).join('/')
      return `gs://${bucket}/${objectPath}`
    }
  } catch {
    // URL parsing failed — might be a relative GCS object path
  }

  // Relative path (e.g., "recordings/appt_xxx/appt_xxx-123.mp4") — treat as GCS object path
  if (url.startsWith('recordings/') || url.includes('/recordings/')) {
    const bucket =
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'jack-teletherapy-app.firebasestorage.app'
    const objectPath = url.startsWith('/') ? url.slice(1) : url
    return `gs://${bucket}/${objectPath}`
  }

  throw new Error(`Cannot convert URL to GCS URI: ${url}`)
}

/**
 * Transcribes an audio/video file using Google Cloud Speech-to-Text V2.
 *
 * Uses batchRecognize with auto_decoding_config to support MP4 containers.
 * Enables speaker diarization to distinguish Therapist from Client.
 */
export async function transcribeAudio(
  gcsUri: string,
  context: TranscriptionContext | null
): Promise<TranscriptionResult> {
  const client = getSpeechClient()
  const projectId = getProjectId()

  const phraseHints = buildPhraseHints(context)

  // Build V2 recognition config with auto_decoding_config for MP4 support
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionConfig: any = {
    autoDecodingConfig: {}, // Auto-detect encoding — supports MP4, M4A, FLAC, WAV, etc.
    languageCodes: ['en-US'],
    model: 'long',
    features: {
      enableAutomaticPunctuation: true,
      enableWordTimeOffsets: true,
      enableWordConfidence: true,
      // Note: diarization is not supported with autoDecodingConfig in V2 batchRecognize.
      // Transcript will not have Therapist/Client labels but content is still usable for SOAP notes.
    },
  }

  if (phraseHints.length > 0) {
    recognitionConfig.adaptation = {
      phraseSets: [
        {
          inlinePhraseSet: {
            phrases: phraseHints.map((phrase: string) => ({ value: phrase, boost: 10 })),
          },
        },
      ],
    }
  }

  // V2 uses recognizer resource path — "_" means use inline config
  const recognizer = `projects/${projectId}/locations/global/recognizers/_`

  const request = {
    recognizer,
    config: recognitionConfig,
    files: [
      {
        uri: gcsUri,
      },
    ],
    recognitionOutputConfig: {
      inlineResponseConfig: {},
    },
  }

  console.log(`[Transcription] Starting V2 batchRecognize for: ${gcsUri}`)

  // Start batch recognition (long-running operation)
  const [operation] = await client.batchRecognize(request)

  console.log(`[Transcription] Operation started: ${operation.name}`)

  // Wait for completion
  const [response] = await operation.promise()

  // V2 batchRecognize returns results keyed by file URI
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fileResults = (response as any)?.results
  if (!fileResults) {
    throw new Error('No results returned from batchRecognize')
  }

  // Get results for our file — key is the GCS URI
  const fileKey = Object.keys(fileResults)[0]
  const fileResult = fileResults[fileKey]

  if (!fileResult) {
    throw new Error('No results for file in batchRecognize response')
  }

  // V2 returns transcript in fileResult.transcript.results[]
  const results = fileResult.transcript?.results || []

  // Check for error in the file result (e.g., unsupported format)
  if (fileResult.error) {
    const errorMsg = fileResult.error.message || JSON.stringify(fileResult.error)
    throw new Error(`Speech-to-Text error: ${errorMsg}`)
  }

  const transcript = formatDiarizedTranscript(results)
  const averageConfidence = calculateAverageConfidence(results)
  const wordCount = countWords(results)

  if (!transcript || transcript.trim() === '') {
    console.warn('[Transcription] No speech detected in audio — transcript is empty')
  }

  // Estimate duration from the last word's end time
  let durationSeconds = 0
  if (results.length > 0) {
    const lastResult = results[results.length - 1]
    const words = lastResult?.alternatives?.[0]?.words
    if (words && words.length > 0) {
      const lastWord = words[words.length - 1]
      const endTime = lastWord.endOffset || lastWord.endTime
      if (endTime) {
        // V2 uses Duration format (seconds string like "123.456s" or {seconds, nanos})
        if (typeof endTime === 'string') {
          durationSeconds = parseFloat(endTime.replace('s', ''))
        } else {
          durationSeconds =
            Number(endTime.seconds || 0) + Number(endTime.nanos || 0) / 1_000_000_000
        }
      }
    }
  }

  console.log(
    `[Transcription] Complete: ${wordCount} words, ${Math.round(durationSeconds)}s, confidence: ${(averageConfidence * 100).toFixed(1)}%`
  )

  return {
    transcript,
    rawResults: results,
    durationSeconds: Math.round(durationSeconds),
    wordCount,
    averageConfidence,
  }
}
