-- Add notification_preferences column to users table if it doesn't exist
-- This column stores user notification preferences as JSONB

-- Check if column exists, if not add it
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'users' 
        AND column_name = 'notification_preferences'
    ) THEN
        ALTER TABLE users 
        ADD COLUMN notification_preferences JSONB DEFAULT '{
            "email": true,
            "sms": false,
            "appointmentReminders": true,
            "noteReminders": true,
            "paymentNotifications": true,
            "marketingUpdates": false
        }'::jsonb;
        
        COMMENT ON COLUMN users.notification_preferences IS 'User notification preferences stored as JSONB';
    END IF;
END $$;

