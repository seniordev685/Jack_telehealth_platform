import { NextRequest, NextResponse } from 'next/server'
import {
  getInsuranceRate,
  getAllInsuranceProviders,
  InsuranceProvider,
} from '@/lib/insurance/shadow-claim'

/**
 * GET - Get insurance rates for a provider
 * This queries the insurance provider for rates (currently using hardcoded mapping)
 * In production, this would call the actual insurance API
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const insuranceProvider = url.searchParams.get('provider')
  const _providerType = url.searchParams.get('providerType') || 'psychologist' // 'psychologist' or 'psychiatrist'

  if (!insuranceProvider) {
    // Return all available insurance providers
    const allProviders = getAllInsuranceProviders()
    return NextResponse.json({
      providers: allProviders.map(p => ({
        id: p.provider,
        name: p.providerName,
        baseRate: p.baseRate,
        tiers: p.tiers,
      })),
    })
  }

  // Get rate for specific insurance provider
  const normalizedProvider = insuranceProvider.toLowerCase() as InsuranceProvider
  const rate = getInsuranceRate(normalizedProvider)

  if (!rate) {
    return NextResponse.json(
      { error: `Insurance provider "${insuranceProvider}" not found` },
      { status: 404 }
    )
  }

  // In production, this would query the insurance API based on:
  // - Insurance provider
  // - Provider type (psychologist vs psychiatrist)
  // - Provider credentials/NPI
  // - Service type (therapy session, evaluation, etc.)

  // For now, return the hardcoded rate structure
  // The actual rate per session would be determined by the insurance provider
  return NextResponse.json({
    provider: rate.provider,
    providerName: rate.providerName,
    baseRate: rate.baseRate, // This is the insurance's base rate, not provider's rate
    tiers: rate.tiers,
    // Note: The actual rate per session is determined by the insurance provider
    // based on the provider's credentials, service type, and patient's tier
  })
}
