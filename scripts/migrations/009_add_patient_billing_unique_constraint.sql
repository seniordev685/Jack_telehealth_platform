-- Migration 009: Add UNIQUE constraint to patient_billing.appointment_id
-- This ensures each appointment can only have one billing record
-- Date: 2026-02-04

-- Add UNIQUE constraint to appointment_id if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'patient_billing_appointment_id_key'
    ) THEN
        ALTER TABLE patient_billing
        ADD CONSTRAINT patient_billing_appointment_id_key UNIQUE (appointment_id);
        
        RAISE NOTICE 'Added UNIQUE constraint to patient_billing.appointment_id';
    ELSE
        RAISE NOTICE 'UNIQUE constraint on patient_billing.appointment_id already exists';
    END IF;
END $$;

-- Verify the constraint was added
SELECT 
    conname AS constraint_name,
    conrelid::regclass AS table_name
FROM pg_constraint
WHERE conname = 'patient_billing_appointment_id_key';

