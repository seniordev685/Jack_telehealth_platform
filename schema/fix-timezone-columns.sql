-- Migration to fix timezone handling in appointments table
-- This ensures all timestamp columns use TIMESTAMP WITH TIME ZONE

-- First, check if columns need to be updated
DO $$
BEGIN
    -- Update scheduled_at to TIMESTAMP WITH TIME ZONE if it's not already
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'scheduled_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN scheduled_at TYPE TIMESTAMP WITH TIME ZONE 
        USING scheduled_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated scheduled_at to TIMESTAMP WITH TIME ZONE';
    END IF;

    -- Update started_at
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'started_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN started_at TYPE TIMESTAMP WITH TIME ZONE 
        USING started_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated started_at to TIMESTAMP WITH TIME ZONE';
    END IF;

    -- Update ended_at
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'ended_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN ended_at TYPE TIMESTAMP WITH TIME ZONE 
        USING ended_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated ended_at to TIMESTAMP WITH TIME ZONE';
    END IF;

    -- Update hold_expires_at
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'hold_expires_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN hold_expires_at TYPE TIMESTAMP WITH TIME ZONE 
        USING hold_expires_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated hold_expires_at to TIMESTAMP WITH TIME ZONE';
    END IF;

    -- Update created_at
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'created_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN created_at TYPE TIMESTAMP WITH TIME ZONE 
        USING created_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated created_at to TIMESTAMP WITH TIME ZONE';
    END IF;

    -- Update updated_at
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'appointments' 
        AND column_name = 'updated_at'
        AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments 
        ALTER COLUMN updated_at TYPE TIMESTAMP WITH TIME ZONE 
        USING updated_at AT TIME ZONE 'UTC';
        
        RAISE NOTICE 'Updated updated_at to TIMESTAMP WITH TIME ZONE';
    END IF;
END $$;

