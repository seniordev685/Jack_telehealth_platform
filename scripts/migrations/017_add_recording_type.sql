-- Migration 017: Add recording_type column to session_recordings
-- Tracks whether a recording is audio-only (MP3) or audio+video (MP4).
-- Default 'video' for existing rows (all historical recordings are MP4).

ALTER TABLE session_recordings
  ADD COLUMN IF NOT EXISTS recording_type VARCHAR(10) NOT NULL DEFAULT 'video'
    CHECK (recording_type IN ('audio', 'video'));

COMMENT ON COLUMN session_recordings.recording_type
  IS 'Type of recording: audio (MP3) or video (MP4). Determines transcription pre-processing.';
