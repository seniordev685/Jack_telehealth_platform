/**
 * Stripe Connect Service
 * Handles per-provider Stripe Connect account management
 */

import Stripe from 'stripe'

// Lazy initialization to avoid build-time errors
let stripeInstance: Stripe | null = null

function getStripe(): Stripe {
  if (!stripeInstance) {
    const secretKey = process.env.STRIPE_SECRET_KEY
    if (!secretKey) {
      throw new Error('STRIPE_SECRET_KEY is not set in environment variables')
    }
    stripeInstance = new Stripe(secretKey, {
      apiVersion: '2025-02-24.acacia' as const,
      typescript: true,
    })
  }
  return stripeInstance
}

/**
 * Create a Stripe Connect account for a provider
 */
export async function createConnectAccount(email: string, providerName: string) {
  try {
    const stripe = getStripe()
    const account = await stripe.accounts.create({
      type: 'express', // Express accounts are easier for providers
      email: email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      business_type: 'individual',
      business_profile: {
        name: providerName,
        product_description: 'Teletherapy services',
      },
    })

    return {
      success: true,
      accountId: account.id,
      account,
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error creating Stripe Connect account:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

/**
 * Create an onboarding link for a provider to complete Stripe Connect setup
 */
export async function createOnboardingLink(
  accountId: string,
  refreshUrl: string,
  returnUrl: string
) {
  try {
    const stripe = getStripe()
    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: refreshUrl,
      return_url: returnUrl,
      type: 'account_onboarding',
    })

    return {
      success: true,
      url: accountLink.url,
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error creating onboarding link:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

/**
 * Get Stripe Connect account status
 */
export async function getAccountStatus(accountId: string) {
  try {
    const stripe = getStripe()
    const account = await stripe.accounts.retrieve(accountId)

    return {
      success: true,
      status: {
        id: account.id,
        charges_enabled: account.charges_enabled,
        payouts_enabled: account.payouts_enabled,
        details_submitted: account.details_submitted,
        requirements: account.requirements,
        email: account.email,
      },
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error getting account status:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

/**
 * Create a payment intent with application fee (platform fee)
 * This charges the patient and automatically splits payment to provider
 */
export async function createPaymentIntentWithFee(
  amount: number, // in cents
  currency: string,
  connectedAccountId: string,
  applicationFeeAmount: number, // platform fee in cents
  metadata: Record<string, string>
) {
  try {
    const stripe = getStripe()
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency,
        application_fee_amount: applicationFeeAmount,
        metadata,
        automatic_payment_methods: {
          enabled: true,
        },
      },
      {
        stripeAccount: connectedAccountId, // This makes it a Connect payment
      }
    )

    return {
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error creating payment intent:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

/**
 * Create a login link for provider to access their Stripe dashboard
 */
export async function createDashboardLink(accountId: string) {
  try {
    const stripe = getStripe()
    const loginLink = await stripe.accounts.createLoginLink(accountId)

    return {
      success: true,
      url: loginLink.url,
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error creating dashboard link:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

/**
 * Calculate platform fee (10% default)
 */
export function calculatePlatformFee(amount: number, feePercentage: number = 10): number {
  return Math.round((amount * feePercentage) / 100)
}

/**
 * Delete a Stripe Connect account (use with caution)
 */
export async function deleteConnectAccount(accountId: string) {
  try {
    const stripe = getStripe()
    await stripe.accounts.del(accountId)

    return {
      success: true,
    }
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    console.error('Error deleting account:', error)
    return {
      success: false,
      error: err.message,
    }
  }
}

// Export getter function for backward compatibility
export function getStripeInstance(): Stripe {
  return getStripe()
}
