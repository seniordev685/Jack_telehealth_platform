/**
 * Recording Configuration
 * Centralized configuration for video recording settings
 */

export interface RecordingConfig {
  // Video settings
  width: number
  height: number
  framerate: number
  videoBitrate: number
  videoCodec: 'H264' | 'VP8' | 'VP9'

  // Audio settings
  audioBitrate: number
  audioCodec: 'OPUS' | 'AAC'
  audioChannels: number

  // Output settings
  fileType: 'MP4' | 'WebM' | 'OGG'
  layout: 'grid' | 'speaker' | 'single-speaker'

  // Storage settings
  uploadToStorage: boolean
  deleteLocalAfterUpload: boolean

  // Quality presets
  preset?: 'low' | 'medium' | 'high' | 'ultra'
}

/**
 * Predefined quality presets
 */
export const RECORDING_PRESETS: Record<string, Partial<RecordingConfig>> = {
  low: {
    width: 640,
    height: 480,
    framerate: 15,
    videoBitrate: 500_000, // 500 kbps
    audioBitrate: 64_000, // 64 kbps
    videoCodec: 'H264',
    audioCodec: 'OPUS',
  },
  medium: {
    width: 1280,
    height: 720,
    framerate: 24,
    videoBitrate: 1_500_000, // 1.5 Mbps
    audioBitrate: 128_000, // 128 kbps
    videoCodec: 'H264',
    audioCodec: 'OPUS',
  },
  high: {
    width: 1920,
    height: 1080,
    framerate: 30,
    videoBitrate: 3_000_000, // 3 Mbps
    audioBitrate: 192_000, // 192 kbps
    videoCodec: 'H264',
    audioCodec: 'AAC',
  },
  ultra: {
    width: 2560,
    height: 1440,
    framerate: 60,
    videoBitrate: 8_000_000, // 8 Mbps
    audioBitrate: 256_000, // 256 kbps
    videoCodec: 'H264',
    audioCodec: 'AAC',
  },
}

/**
 * Default recording configuration
 */
export const DEFAULT_RECORDING_CONFIG: RecordingConfig = {
  width: 1280,
  height: 720,
  framerate: 30,
  videoBitrate: 2_000_000, // 2 Mbps
  videoCodec: 'H264',
  audioBitrate: 128_000, // 128 kbps
  audioCodec: 'OPUS',
  audioChannels: 2,
  fileType: 'MP4',
  layout: 'grid',
  uploadToStorage: true,
  deleteLocalAfterUpload: true,
  preset: 'high',
}

/**
 * Get recording configuration with optional preset
 */
export function getRecordingConfig(
  preset?: string,
  overrides?: Partial<RecordingConfig>
): RecordingConfig {
  let baseConfig = { ...DEFAULT_RECORDING_CONFIG }

  if (preset && RECORDING_PRESETS[preset]) {
    baseConfig = {
      ...baseConfig,
      ...RECORDING_PRESETS[preset],
      preset: preset as 'low' | 'medium' | 'high' | 'ultra',
    }
  }

  if (overrides) {
    baseConfig = { ...baseConfig, ...overrides }
  }

  return baseConfig
}

/**
 * Validate recording configuration
 */
export function validateRecordingConfig(config: Partial<RecordingConfig>): string[] {
  const errors: string[] = []

  if (config.width && (config.width < 320 || config.width > 3840)) {
    errors.push('Width must be between 320 and 3840')
  }

  if (config.height && (config.height < 240 || config.height > 2160)) {
    errors.push('Height must be between 240 and 2160')
  }

  if (config.framerate && (config.framerate < 1 || config.framerate > 60)) {
    errors.push('Framerate must be between 1 and 60')
  }

  if (config.videoBitrate && config.videoBitrate < 100_000) {
    errors.push('Video bitrate must be at least 100 kbps')
  }

  if (config.audioBitrate && config.audioBitrate < 32_000) {
    errors.push('Audio bitrate must be at least 32 kbps')
  }

  return errors
}

/**
 * Get estimated file size per minute
 */
export function estimateFileSizePerMinute(config: RecordingConfig): number {
  // Rough estimation: (video bitrate + audio bitrate) * 60 seconds / 8 bits per byte
  const bitsPerSecond = config.videoBitrate + config.audioBitrate
  const bytesPerSecond = bitsPerSecond / 8
  const bytesPerMinute = bytesPerSecond * 60

  // Add 10% overhead for container format
  return Math.round(bytesPerMinute * 1.1)
}

/**
 * Get LiveKit egress options from config
 */
export function getLiveKitEgressOptions(config: RecordingConfig) {
  return {
    fileType: config.fileType,
    width: config.width,
    height: config.height,
    videoCodec: config.videoCodec,
    audioBitrate: config.audioBitrate,
    videoBitrate: config.videoBitrate,
    audioFrequency: 48000, // Standard audio frequency
  }
}

/**
 * Environment-specific configuration
 */
export function getEnvironmentConfig(): {
  livekitHost: string
  apiKey: string
  apiSecret: string
  recordingsPath: string
} {
  const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || ''
  const livekitHost = livekitUrl.replace('wss://', 'https://').replace('ws://', 'http://')

  return {
    livekitHost,
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || '',
    recordingsPath: process.env.RECORDINGS_PATH || '/tmp/recordings',
  }
}
