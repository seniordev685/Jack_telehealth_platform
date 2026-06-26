/**
 * Next.js instrumentation hook — runs once on server startup (Node.js runtime only).
 * Used to validate required environment variables before the app begins serving traffic.
 * https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { validateEnv } = await import('@/lib/env-validation')
    validateEnv()
  }
}
