-- Migration: Add notification preferences and privacy settings to users table
-- Run this migration to add support for user settings in the Settings page

-- Add notification_preferences column (JSONB for flexibility)
ALTER TABLE users
ADD COLUMN IF NOT EXISTS notification_preferences JSONB DEFAULT 'true'::jsonb;

-- Add privacy_settings column (JSONB for flexibility)
ALTER TABLE users
ADD COLUMN IF NOT EXISTS privacy_settings JSONB DEFAULT '{
  "profileVisibility": true,
  "sessionRecording": false,
  "dataSharing": false,
  "showEmail": true,
  "showPhone": false
}'::jsonb;

-- Add timezone column for better timezone support
ALTER TABLE users
ADD COLUMN IF NOT EXISTS timezone VARCHAR(50) DEFAULT 'America/New_York';

-- Create index on notification_preferences for faster queries
CREATE INDEX IF NOT EXISTS idx_users_notification_prefs ON users USING GIN (notification_preferences);

-- Create index on privacy_settings for faster queries
CREATE INDEX IF NOT EXISTS idx_users_privacy_settings ON users USING GIN (privacy_settings);

