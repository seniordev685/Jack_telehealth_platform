-- Migration 011: Create audit_logs table for HIPAA-compliant PHI access tracking
-- Every read/write of Protected Health Information must be recorded here.

CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     TEXT        NOT NULL,          -- Firebase UID of the actor, or 'system' for automated actions
  action      TEXT        NOT NULL,          -- READ | WRITE | DELETE | ACCESS | EXPORT
  resource_type TEXT      NOT NULL,          -- e.g. appointment, clinical_note, patient_profile, session, recording, payment
  resource_id TEXT,                          -- The primary identifier of the affected record
  metadata    JSONB,                         -- Additional context (e.g. fields changed, query params)
  ip_address  TEXT,                          -- Client IP for access logs
  user_agent  TEXT,                          -- Browser/client user-agent
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id    ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource   ON audit_logs(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
