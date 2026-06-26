-- Make appointment_id nullable in clinical_notes table
-- This allows standalone notes that are not tied to a specific appointment

-- Alter the column to allow NULL values
ALTER TABLE clinical_notes 
ALTER COLUMN appointment_id DROP NOT NULL;

-- Add a check to ensure that if appointment_id is provided, it exists
-- This maintains referential integrity while allowing standalone notes
DO $$ 
BEGIN
  -- Add foreign key constraint if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.table_constraints 
    WHERE constraint_name = 'fk_clinical_notes_appointment_id'
      AND table_name = 'clinical_notes'
  ) THEN
    ALTER TABLE clinical_notes
    ADD CONSTRAINT fk_clinical_notes_appointment_id
    FOREIGN KEY (appointment_id)
    REFERENCES appointments(id)
    ON DELETE SET NULL;
    
    RAISE NOTICE 'Added foreign key constraint for appointment_id';
  ELSE
    RAISE NOTICE 'Foreign key constraint already exists';
  END IF;
END $$;

-- Add comment to clarify the nullable appointment_id
COMMENT ON COLUMN clinical_notes.appointment_id IS 'Optional reference to appointment. NULL for standalone notes not tied to a specific session.';

