-- Add indexes for dashboard patient queries to improve performance
-- These indexes will speed up the dashboard API queries significantly

-- Index for appointments queries by patient_id and status
CREATE INDEX IF NOT EXISTS idx_appointments_patient_status_scheduled 
ON appointments(patient_id, status, scheduled_at) 
WHERE status IN ('booked', 'active', 'needs_note', 'completed', 'no_show');

-- Index for appointments queries by patient_id and scheduled_at (for upcoming sessions)
CREATE INDEX IF NOT EXISTS idx_appointments_patient_scheduled 
ON appointments(patient_id, scheduled_at) 
WHERE status IN ('booked', 'active') AND scheduled_at >= NOW();

-- Index for care_coordination_messages by patient_id and is_read
CREATE INDEX IF NOT EXISTS idx_messages_patient_read 
ON care_coordination_messages(patient_id, is_read, created_at);

-- Index for care_coordination_messages by patient_id and created_at (for recent messages)
CREATE INDEX IF NOT EXISTS idx_messages_patient_created 
ON care_coordination_messages(patient_id, created_at DESC);

-- Index for patient_billing by patient_id and status
CREATE INDEX IF NOT EXISTS idx_billing_patient_status 
ON patient_billing(patient_id, status, created_at);

-- Index for patient_billing by appointment_id (for JOINs)
CREATE INDEX IF NOT EXISTS idx_billing_appointment_id 
ON patient_billing(appointment_id);

-- Index for appointments by provider_id (for JOINs in billing queries)
CREATE INDEX IF NOT EXISTS idx_appointments_provider_id 
ON appointments(provider_id);

-- Index for provider_profiles by provider_id (for JOINs)
CREATE INDEX IF NOT EXISTS idx_provider_profiles_provider_id 
ON provider_profiles(provider_id);

-- Index for users by uid (for JOINs)
CREATE INDEX IF NOT EXISTS idx_users_uid 
ON users(uid);

-- Indexes for providers queries
-- Index for provider_profiles by provider_id (for JOINs)
CREATE INDEX IF NOT EXISTS idx_provider_profiles_provider_id 
ON provider_profiles(provider_id);

-- Index for provider_specialties by provider_id
CREATE INDEX IF NOT EXISTS idx_provider_specialties_provider_id 
ON provider_specialties(provider_id);

-- Index for provider_identity_badges by provider_id and badge_type
CREATE INDEX IF NOT EXISTS idx_provider_identity_badges_provider_badge 
ON provider_identity_badges(provider_id, badge_type);

-- Index for provider_insurance_panels by provider_id and is_enabled
CREATE INDEX IF NOT EXISTS idx_provider_insurance_panels_provider_enabled 
ON provider_insurance_panels(provider_id, is_enabled);

-- Index for users by uid, is_active, user_type, onboarding_completed
CREATE INDEX IF NOT EXISTS idx_users_provider_filters 
ON users(uid, is_active, user_type, onboarding_completed) 
WHERE user_type = 'provider' AND is_active = TRUE;

-- Index for appointments by provider_id and scheduled_at (for next available)
CREATE INDEX IF NOT EXISTS idx_appointments_provider_scheduled 
ON appointments(provider_id, scheduled_at) 
WHERE status IN ('booked', 'active') AND scheduled_at >= NOW();

-- Analyze tables to update statistics
ANALYZE appointments;
ANALYZE care_coordination_messages;
ANALYZE patient_billing;
ANALYZE provider_profiles;
ANALYZE provider_specialties;
ANALYZE provider_identity_badges;
ANALYZE provider_insurance_panels;
ANALYZE users;

