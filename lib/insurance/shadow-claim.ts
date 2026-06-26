/**
 * Shadow Claim Calculation Logic
 * Hardcoded JSON mapping for 5 major payers to generic rate tiers
 * This simulates insurance co-pay calculation without actual API calls
 */

export type InsuranceProvider = 'aetna' | 'bcbs' | 'cigna' | 'united' | 'humana'

export interface RateTier {
  tier: 'basic' | 'standard' | 'premium'
  copay: number
  description: string
}

export interface InsuranceRate {
  provider: InsuranceProvider
  providerName: string
  baseRate: number // Provider's base rate per session
  tiers: RateTier[]
}

// Hardcoded insurance rate mapping
const INSURANCE_RATES: Record<InsuranceProvider, InsuranceRate> = {
  aetna: {
    provider: 'aetna',
    providerName: 'Aetna',
    baseRate: 180,
    tiers: [
      { tier: 'basic', copay: 35, description: 'Standard Plan' },
      { tier: 'standard', copay: 25, description: 'Preferred Plan' },
      { tier: 'premium', copay: 15, description: 'Premium Plan' },
    ],
  },
  bcbs: {
    provider: 'bcbs',
    providerName: 'Blue Cross Blue Shield',
    baseRate: 175,
    tiers: [
      { tier: 'basic', copay: 40, description: 'Blue Basic' },
      { tier: 'standard', copay: 30, description: 'Blue Select' },
      { tier: 'premium', copay: 20, description: 'Blue Premier' },
    ],
  },
  cigna: {
    provider: 'cigna',
    providerName: 'Cigna',
    baseRate: 170,
    tiers: [
      { tier: 'basic', copay: 35, description: 'Open Access' },
      { tier: 'standard', copay: 25, description: 'HMO' },
      { tier: 'premium', copay: 20, description: 'PPO' },
    ],
  },
  united: {
    provider: 'united',
    providerName: 'United Healthcare',
    baseRate: 185,
    tiers: [
      { tier: 'basic', copay: 40, description: 'Choice Plus' },
      { tier: 'standard', copay: 30, description: 'Select Plus' },
      { tier: 'premium', copay: 25, description: 'Navigator' },
    ],
  },
  humana: {
    provider: 'humana',
    providerName: 'Humana',
    baseRate: 165,
    tiers: [
      { tier: 'basic', copay: 30, description: 'HumanaOne' },
      { tier: 'standard', copay: 25, description: 'HumanaChoice' },
      { tier: 'premium', copay: 20, description: 'HumanaGold' },
    ],
  },
}

/**
 * Calculate shadow claim (co-pay) for a patient based on their insurance
 * @param insuranceProvider - The insurance provider name
 * @param providerBaseRate - The provider's base rate per session
 * @param patientTier - Optional patient tier (defaults to "basic")
 * @returns The calculated co-pay amount
 */
export function calculateShadowClaim(
  insuranceProvider: InsuranceProvider | string,
  providerBaseRate: number,
  patientTier: 'basic' | 'standard' | 'premium' = 'basic'
): number {
  const normalizedProvider = insuranceProvider.toLowerCase() as InsuranceProvider

  if (!INSURANCE_RATES[normalizedProvider]) {
    // Default fallback if insurance not in our mapping
    return Math.round(providerBaseRate * 0.2) // 20% co-pay default
  }

  const insuranceRate = INSURANCE_RATES[normalizedProvider]
  const tier = insuranceRate.tiers.find(t => t.tier === patientTier) || insuranceRate.tiers[0]

  return tier.copay
}

/**
 * Get insurance rate information
 */
export function getInsuranceRate(
  insuranceProvider: InsuranceProvider | string
): InsuranceRate | null {
  const normalizedProvider = insuranceProvider.toLowerCase() as InsuranceProvider
  return INSURANCE_RATES[normalizedProvider] || null
}

/**
 * Get all available insurance providers
 */
export function getAllInsuranceProviders(): InsuranceRate[] {
  return Object.values(INSURANCE_RATES)
}

/**
 * Format co-pay for display
 */
export function formatCopay(amount: number): string {
  return `$${amount.toFixed(2)}`
}
