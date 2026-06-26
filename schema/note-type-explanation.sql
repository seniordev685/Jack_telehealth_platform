-- Update note_type default to better reflect its purpose
-- The note_type field is used to categorize different types of clinical notes

-- Add comment to explain note_type
COMMENT ON COLUMN clinical_notes.note_type IS 
'Type of clinical note: soap (default), initial_assessment, progress, crisis, discharge. Used for categorization and filtering.';

-- The default value of "soap" is appropriate because:
-- 1. SOAP notes are the most common type in mental health practice
-- 2. It provides a consistent default for all notes
-- 3. Providers can change it if needed for specific use cases

