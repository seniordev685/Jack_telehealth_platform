export const VERIFIED_PROVIDER_BADGE_TYPES = [
  'npi_verified',
  'verified',
  'identity_verified',
] as const

export type AdminAccountStatus = 'active' | 'inactive' | 'onboarding'

export function getAdminAccountStatus(input: {
  is_active?: boolean | null
  onboarding_completed?: boolean | null
}): AdminAccountStatus {
  if (!input.is_active) {
    return 'inactive'
  }

  if (!input.onboarding_completed) {
    return 'onboarding'
  }

  return 'active'
}

export type ProviderNpiState = 'verified' | 'on_file' | 'missing'

export function getProviderNpiState(
  input?: {
    npi_verified?: boolean | null
    npi_on_file?: boolean | null
  } | null
): ProviderNpiState {
  if (input?.npi_verified) {
    return 'verified'
  }

  if (input?.npi_on_file) {
    return 'on_file'
  }

  return 'missing'
}

export function getProviderPaymentIssueCount(
  input?: {
    failed_charges?: number | null
    active_disputes?: number | null
  } | null
): number {
  const failedCharges = Number(input?.failed_charges ?? 0)
  const activeDisputes = Number(input?.active_disputes ?? 0)

  return Math.max(failedCharges, 0) + Math.max(activeDisputes, 0)
}
