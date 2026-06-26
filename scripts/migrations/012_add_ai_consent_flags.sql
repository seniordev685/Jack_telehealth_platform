-- Migration 012: Add AI consent flags to patient and provider profiles
-- Required for HIPAA-compliant AI-assisted session features (transcription, note generation)

ALTER TABLE patient_profiles
  ADD COLUMN IF NOT EXISTS ai_consent BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMPTZ;

ALTER TABLE provider_profiles
  ADD COLUMN IF NOT EXISTS ai_consent BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMPTZ;
