-- Migration 010: Add Cal.com OAuth tokens to provider_profiles
-- This replaces the manual API key approach with OAuth 2.0 tokens

-- Add OAuth columns to provider_profiles
ALTER TABLE provider_profiles 
  ADD COLUMN IF NOT EXISTS cal_com_access_token TEXT,
  ADD COLUMN IF NOT EXISTS cal_com_refresh_token TEXT,
  ADD COLUMN IF NOT EXISTS cal_com_token_expires_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS cal_com_user_id VARCHAR(100),
  ADD COLUMN IF NOT EXISTS cal_com_connected_at TIMESTAMP;

-- Add index for OAuth token lookups
CREATE INDEX IF NOT EXISTS idx_provider_calcom_user ON provider_profiles(cal_com_user_id);

-- Note: We're keeping cal_com_username for backward compatibility
-- The cal_com_api_key column will be deprecated in favor of OAuth tokens

