-- Migration 015: Create risk_flags table
-- Stores AI-detected risk indicators per session for provider review

CREATE TABLE IF NOT EXISTS risk_flags (
  id             SERIAL PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  provider_id    TEXT NOT NULL,
  patient_id     TEXT NOT NULL,
  flags          JSONB NOT NULL,         -- array of { category, severity, note }
  reviewed       BOOLEAN DEFAULT FALSE,  -- provider has acknowledged the flag
  reviewed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_flags_provider    ON risk_flags (provider_id, reviewed);
CREATE INDEX IF NOT EXISTS idx_risk_flags_patient     ON risk_flags (patient_id);
CREATE INDEX IF NOT EXISTS idx_risk_flags_appointment ON risk_flags (appointment_id);

COMMENT ON TABLE risk_flags IS 'AI-detected clinical risk indicators detected from session transcripts';
COMMENT ON COLUMN risk_flags.flags IS 'JSONB array: [{ category, severity, note }]';
COMMENT ON COLUMN risk_flags.reviewed IS 'True once provider has acknowledged the risk flag';
