/**
 * STT Result Formatting
 * Converts diarized Google Cloud Speech-to-Text results
 * into human-readable transcripts with speaker labels.
 */

// Works with both V1 and V2 results — same shape (alternatives[].words[])
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechResult = any

/**
 * Formats diarized STT results into a readable transcript.
 *
 * Labels speakers as "Therapist" and "Client" based on speaker tags.
 * Speaker tag 1 is assumed to be the therapist (typically initiates the session).
 *
 * Output:
 *   Therapist: Hello, how are you feeling today?
 *   Client: I've been having a tough week...
 */
export function formatDiarizedTranscript(results: SpeechResult[]): string {
  if (!results || results.length === 0) return ''

  // Collect ALL words across all results (V2 batchRecognize spreads words across results)
  const allWords: { speakerTag: number; word: string }[] = []
  for (const result of results) {
    const words = result?.alternatives?.[0]?.words
    if (words && words.length > 0) {
      for (const w of words) {
        allWords.push({ speakerTag: w.speakerTag || 0, word: w.word || '' })
      }
    }
  }

  // Check if diarization is present (at least one word has a non-zero speaker tag)
  const hasDiarization = allWords.some(w => w.speakerTag > 0)

  if (allWords.length === 0 || !hasDiarization) {
    // No diarization — concatenate transcript text from all results
    const text = results
      .map(r => r.alternatives?.[0]?.transcript || '')
      .filter(Boolean)
      .join(' ')
      .trim()
    return text
  }

  // Group consecutive words by speaker tag
  const segments: { speakerTag: number; text: string }[] = []
  let currentSpeaker = -1
  let currentText = ''

  for (const { speakerTag: tag, word: wordStr } of allWords) {
    if (tag !== currentSpeaker && currentText) {
      segments.push({ speakerTag: currentSpeaker, text: currentText.trim() })
      currentText = ''
    }

    currentSpeaker = tag
    currentText += ` ${wordStr}`
  }

  // Push the last segment
  if (currentText.trim()) {
    segments.push({ speakerTag: currentSpeaker, text: currentText.trim() })
  }

  // Map speaker tags to labels
  // Speaker tag 1 = Therapist (typically speaks first in a therapy session)
  const speakerLabel = (tag: number): string => {
    if (tag === 1) return 'Therapist'
    if (tag === 2) return 'Client'
    return `Speaker ${tag}`
  }

  return segments.map(s => `${speakerLabel(s.speakerTag)}: ${s.text}`).join('\n\n')
}

/**
 * Calculates average word-level confidence across all results.
 */
export function calculateAverageConfidence(results: SpeechResult[]): number {
  let totalConfidence = 0
  let wordCount = 0

  for (const result of results) {
    const words = result.alternatives?.[0]?.words
    if (!words) continue

    for (const word of words) {
      if (word.confidence !== undefined && word.confidence !== null) {
        totalConfidence += word.confidence
        wordCount++
      }
    }
  }

  return wordCount > 0 ? totalConfidence / wordCount : 0
}

/**
 * Counts total words across all results.
 * Falls back to counting words in transcript text if word-level data is absent.
 */
export function countWords(results: SpeechResult[]): number {
  let count = 0
  for (const result of results) {
    const words = result.alternatives?.[0]?.words
    if (words && words.length > 0) {
      count += words.length
    } else {
      // Fallback: count whitespace-separated words in the transcript text
      const transcript = result.alternatives?.[0]?.transcript
      if (transcript) {
        count += transcript.trim().split(/\s+/).filter(Boolean).length
      }
    }
  }
  return count
}
