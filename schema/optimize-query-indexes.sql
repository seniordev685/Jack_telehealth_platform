-- Additional indexes to optimize slow queries
-- Run this after the main schema is set up

-- CRITICAL: Composite index for appointments by patient_id with scheduled_at (for appointments query)
-- This is the most important index for the patient appointments query
-- It allows fast lookups by patient_id and ordering by scheduled_at
CREATE INDEX IF NOT EXISTS idx_appointments_patient_scheduled_desc 
ON appointments(patient_id, scheduled_at DESC);

-- Alternative index if the above doesn't work (some PostgreSQL versions)
CREATE INDEX IF NOT EXISTS idx_appointments_patient_scheduled 
ON appointments(patient_id, scheduled_at);

-- Composite index for appointments by provider_id with scheduled_at (for provider patients query)
-- This helps the stats query that groups by patient_id
CREATE INDEX IF NOT EXISTS idx_appointments_provider_patient_scheduled 
ON appointments(provider_id, patient_id, scheduled_at) 
WHERE provider_id IS NOT NULL;

-- CRITICAL: Composite index for provider dashboard appointments query
-- This is the most important index for the provider dashboard
CREATE INDEX IF NOT EXISTS idx_appointments_provider_scheduled_desc 
ON appointments(provider_id, scheduled_at DESC);

-- Index for clinical_notes by provider_id and appointment_id (for note status lookup)
CREATE INDEX IF NOT EXISTS idx_clinical_notes_provider_appointment 
ON clinical_notes(provider_id, appointment_id);

-- Index for provider_specialties by provider_id (for specialties lookup)
-- This should already exist, but ensuring it's there
CREATE INDEX IF NOT EXISTS idx_provider_specialties_provider_id 
ON provider_specialties(provider_id);

-- Index for patient_profiles by patient_id (for JOINs)
CREATE INDEX IF NOT EXISTS idx_patient_profiles_patient_id 
ON patient_profiles(patient_id);

-- Index for users by uid (should already exist, but ensuring)
CREATE INDEX IF NOT EXISTS idx_users_uid 
ON users(uid);

-- Analyze tables to update query planner statistics
ANALYZE appointments;
ANALYZE provider_specialties;
ANALYZE patient_profiles;
ANALYZE users;

