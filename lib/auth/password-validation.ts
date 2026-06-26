/**
 * Password validation matching Firebase Authentication password policy
 * Requirements:
 * - Minimum length: 6
 * - Maximum length: 4096
 * - Require uppercase character
 * - Require lowercase character
 * - Require special character
 * - Require numeric character
 */

export interface PasswordValidationResult {
  isValid: boolean
  errors: string[]
  strength: 'weak' | 'medium' | 'strong'
}

export function validatePassword(password: string): PasswordValidationResult {
  const errors: string[] = []
  const checks = {
    minLength: password.length >= 6,
    maxLength: password.length <= 4096,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
    hasNumeric: /[0-9]/.test(password),
  }

  if (!checks.minLength) {
    errors.push('Password must be at least 6 characters long')
  }
  if (!checks.maxLength) {
    errors.push('Password must be no more than 4096 characters long')
  }
  if (!checks.hasUppercase) {
    errors.push('Password must contain at least one uppercase letter')
  }
  if (!checks.hasLowercase) {
    errors.push('Password must contain at least one lowercase letter')
  }
  if (!checks.hasSpecial) {
    errors.push('Password must contain at least one special character')
  }
  if (!checks.hasNumeric) {
    errors.push('Password must contain at least one number')
  }

  // Calculate strength
  const passedChecks = Object.values(checks).filter(Boolean).length
  let strength: 'weak' | 'medium' | 'strong' = 'weak'
  if (passedChecks >= 5 && password.length >= 8) {
    strength = 'strong'
  } else if (passedChecks >= 4) {
    strength = 'medium'
  }

  return {
    isValid: errors.length === 0,
    errors,
    strength,
  }
}

export function getPasswordStrengthColor(strength: 'weak' | 'medium' | 'strong'): string {
  switch (strength) {
    case 'strong':
      return 'text-green-600'
    case 'medium':
      return 'text-yellow-600'
    case 'weak':
      return 'text-red-600'
  }
}
