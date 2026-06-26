-- Add Stripe Connect support for per-provider payment processing
-- This allows each provider to have their own Stripe account while the platform facilitates payments

-- Add Stripe Connect fields to provider_profiles
ALTER TABLE provider_profiles 
ADD COLUMN IF NOT EXISTS stripe_connect_account_id VARCHAR(255) UNIQUE,
ADD COLUMN IF NOT EXISTS stripe_connect_status VARCHAR(50) DEFAULT 'not_connected',
ADD COLUMN IF NOT EXISTS stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS stripe_charges_enabled BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS stripe_payouts_enabled BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS stripe_connected_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS stripe_details_submitted BOOLEAN DEFAULT FALSE;

-- Add index for faster Stripe account lookups
CREATE INDEX IF NOT EXISTS idx_provider_profiles_stripe_account 
ON provider_profiles(stripe_connect_account_id) 
WHERE stripe_connect_account_id IS NOT NULL;

-- Add index for filtering by Stripe status
CREATE INDEX IF NOT EXISTS idx_provider_profiles_stripe_status 
ON provider_profiles(stripe_connect_status);

-- Add comments for documentation
COMMENT ON COLUMN provider_profiles.stripe_connect_account_id IS 'Stripe Connect account ID (acct_xxx)';
COMMENT ON COLUMN provider_profiles.stripe_connect_status IS 'Status: not_connected, pending, active, restricted, disabled';
COMMENT ON COLUMN provider_profiles.stripe_onboarding_complete IS 'Whether provider completed Stripe onboarding';
COMMENT ON COLUMN provider_profiles.stripe_charges_enabled IS 'Whether provider can accept charges';
COMMENT ON COLUMN provider_profiles.stripe_payouts_enabled IS 'Whether provider can receive payouts';

-- Update existing rows to have default values
UPDATE provider_profiles 
SET 
  stripe_connect_status = 'not_connected',
  stripe_onboarding_complete = FALSE,
  stripe_charges_enabled = FALSE,
  stripe_payouts_enabled = FALSE
WHERE stripe_connect_account_id IS NULL;

