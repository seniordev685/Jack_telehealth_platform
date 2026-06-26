/**
 * Environment variable validation for production deployments.
 * Call validateEnv() at server startup or from key route initializers.
 * Never throws — logs errors and warnings so operators can diagnose misconfiguration.
 */

const CRITICAL = [
  'DATABASE_URL',
  'FIREBASE_SERVICE_ACCOUNT_KEY',
  'STRIPE_SECRET_KEY',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'GEMINI_API_KEY',
] as const

const HIGH = [
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'LIVEKIT_URL',
  'CALCOM_CLIENT_ID',
  'CALCOM_CLIENT_SECRET',
  'CALCOM_REDIRECT_URI',
  'TRANSCRIPTION_INTERNAL_SECRET',
  'CAL_COM_WEBHOOK_SECRET',
  'RESEND_API_KEY',
] as const

export function validateEnv(): { ok: boolean; missing: string[]; warnings: string[] } {
  const missing: string[] = []
  const warnings: string[] = []

  for (const key of CRITICAL) {
    if (!process.env[key]) {
      missing.push(key)
    }
  }

  for (const key of HIGH) {
    if (!process.env[key]) {
      warnings.push(key)
    }
  }

  if (missing.length > 0) {
    console.error(
      `[Env] CRITICAL: The following required environment variables are not set:\n  ${missing.join('\n  ')}\n  The application will not function correctly.`
    )
  }

  if (warnings.length > 0) {
    console.warn(
      `[Env] WARNING: The following environment variables are not set (some features may be unavailable):\n  ${warnings.join('\n  ')}`
    )
  }

  if (missing.length === 0 && warnings.length === 0) {
    console.log('[Env] All required environment variables are configured.')
  }

  return { ok: missing.length === 0, missing, warnings }
}
