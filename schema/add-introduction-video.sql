-- Add introduction_video_url column to provider_profiles table
-- This allows providers to upload an introduction video that patients can watch

ALTER TABLE provider_profiles
ADD COLUMN IF NOT EXISTS introduction_video_url TEXT;

COMMENT ON COLUMN provider_profiles.introduction_video_url IS 'URL to provider introduction video (YouTube, Vimeo, or direct video URL)';

