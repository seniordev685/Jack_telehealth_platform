import Stripe from 'stripe'

/**
 * Initialize Stripe with secret key from environment
 * Uses sandbox/test mode keys
 */
export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY

  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is not configured in environment variables')
  }

  return new Stripe(secretKey, {
    apiVersion: '2025-02-24.acacia',
  })
}

/**
 * Get Stripe publishable key from environment
 */
export function getStripePublishableKey(): string {
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY

  if (!publishableKey) {
    throw new Error('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not configured in environment variables')
  }

  return publishableKey
}

/**
 * Platform fee percentage (10%)
 */
export const PLATFORM_FEE_PERCENTAGE = 0.1

/**
 * Calculate platform fee amount
 */
export function calculatePlatformFee(amount: number): number {
  return Math.round(amount * PLATFORM_FEE_PERCENTAGE * 100) // Convert to cents
}
