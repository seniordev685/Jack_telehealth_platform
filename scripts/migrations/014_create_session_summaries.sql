-- Migration 014: Create session_summaries table
-- Stores AI-generated session summaries for provider (clinical) and patient (plain language)

CREATE TABLE IF NOT EXISTS session_summaries (
  id                SERIAL PRIMARY KEY,
  appointment_id    INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  provider_id       TEXT NOT NULL,
  patient_id        TEXT NOT NULL,
  clinical_summary  TEXT NOT NULL,   -- clinical language, for provider records
  patient_summary   TEXT NOT NULL,   -- plain language, shown in patient portal
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_summaries_provider ON session_summaries (provider_id);
CREATE INDEX IF NOT EXISTS idx_session_summaries_patient  ON session_summaries (patient_id);

COMMENT ON TABLE session_summaries IS 'AI-generated session summaries — clinical version for provider, plain-language version for patient portal';
COMMENT ON COLUMN session_summaries.clinical_summary IS 'Clinical language summary for provider records';
COMMENT ON COLUMN session_summaries.patient_summary  IS 'Plain-language summary shown to patient in their portal';
