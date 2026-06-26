-- Add timezone column to provider_profiles table
-- This allows providers to set their timezone for availability and scheduling

-- Add timezone column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_name = 'provider_profiles' 
    AND column_name = 'timezone'
  ) THEN
    ALTER TABLE provider_profiles 
    ADD COLUMN timezone VARCHAR(100) DEFAULT 'America/New_York';
    
    RAISE NOTICE 'Added timezone column to provider_profiles table';
  ELSE
    RAISE NOTICE 'timezone column already exists in provider_profiles table';
  END IF;
END $$;

-- Add comment
COMMENT ON COLUMN provider_profiles.timezone IS 'Provider timezone for availability and scheduling (IANA timezone format)';

