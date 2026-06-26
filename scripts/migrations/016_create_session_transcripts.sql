-- Migration 016: Create session_transcripts table
-- Stores Google Cloud Speech-to-Text transcripts of therapy session recordings

CREATE TABLE IF NOT EXISTS session_transcripts (
  id                SERIAL PRIMARY KEY,
  appointment_id    INTEGER NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  provider_id       TEXT NOT NULL,
  patient_id        TEXT NOT NULL,
  transcript        TEXT,                              -- formatted transcript with speaker labels (Therapist/Client)
  raw_results       JSONB,                             -- raw STT response for debugging/reprocessing
  duration_seconds  INTEGER,                           -- audio duration in seconds
  word_count        INTEGER,                           -- word count of transcript
  confidence        REAL,                              -- average word-level confidence 0.0–1.0
  language_code     VARCHAR(10) DEFAULT 'en-US',       -- BCP-47 language code
  status            VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  error_message     TEXT,                              -- error details if transcription failed
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at      TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_transcripts_provider  ON session_transcripts (provider_id);
CREATE INDEX IF NOT EXISTS idx_session_transcripts_patient   ON session_transcripts (patient_id);
CREATE INDEX IF NOT EXISTS idx_session_transcripts_status    ON session_transcripts (status);
CREATE INDEX IF NOT EXISTS idx_session_transcripts_created   ON session_transcripts (created_at DESC);

COMMENT ON TABLE session_transcripts
  IS 'Google Cloud Speech-to-Text transcripts of therapy session recordings';

COMMENT ON COLUMN session_transcripts.transcript
  IS 'Full formatted transcript with speaker diarization labels (Therapist/Client)';

COMMENT ON COLUMN session_transcripts.raw_results
  IS 'Raw Google Cloud STT response JSON for debugging and reprocessing';

COMMENT ON COLUMN session_transcripts.confidence
  IS 'Average word-level confidence score from STT (0.0 to 1.0)';
