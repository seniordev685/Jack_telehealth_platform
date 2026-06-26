-- Migration 013: Add AI draft columns to clinical_notes
-- Tracks whether a note was AI-generated and whether it's still a draft

ALTER TABLE clinical_notes
  ADD COLUMN IF NOT EXISTS ai_generated BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_draft BOOLEAN DEFAULT FALSE;

-- Index for quickly finding AI drafts pending provider review
CREATE INDEX IF NOT EXISTS idx_clinical_notes_ai_draft
  ON clinical_notes (ai_draft, provider_id)
  WHERE ai_draft = true;

COMMENT ON COLUMN clinical_notes.ai_generated IS 'True if this note was initially drafted by Gemini AI';
COMMENT ON COLUMN clinical_notes.ai_draft IS 'True if the note is an unreviewed AI draft (cleared when provider saves/signs)';
