-- Add cal_com_api_key column to provider_profiles table
-- This allows each provider to have their own Cal.com API key stored in the database

ALTER TABLE provider_profiles
ADD COLUMN IF NOT EXISTS cal_com_api_key TEXT;

-- Add comment
COMMENT ON COLUMN provider_profiles.cal_com_api_key IS 'Cal.com API key for the provider, used for syncing availability and managing appointments';

