-- Enhance session_recordings table with additional fields
-- This migration adds metadata, error tracking, and improved status handling

-- Add metadata column for recording configuration
ALTER TABLE session_recordings 
ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- Add error tracking columns
ALTER TABLE session_recordings 
ADD COLUMN IF NOT EXISTS error_message TEXT,
ADD COLUMN IF NOT EXISTS error_code VARCHAR(50);

-- Add upload tracking
ALTER TABLE session_recordings 
ADD COLUMN IF NOT EXISTS uploaded_to_storage BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS storage_path TEXT;

-- Add quality/resolution tracking
ALTER TABLE session_recordings 
ADD COLUMN IF NOT EXISTS quality_preset VARCHAR(20),
ADD COLUMN IF NOT EXISTS resolution VARCHAR(20),
ADD COLUMN IF NOT EXISTS framerate INTEGER;

-- Update status constraint to include new statuses
ALTER TABLE session_recordings 
DROP CONSTRAINT IF EXISTS session_recordings_status_check;

ALTER TABLE session_recordings 
ADD CONSTRAINT session_recordings_status_check 
CHECK (status IN ('recording', 'processing', 'completed', 'failed', 'deleted'));

-- Add index on metadata for faster JSON queries
CREATE INDEX IF NOT EXISTS idx_session_recordings_metadata 
ON session_recordings USING gin(metadata);

-- Add index for uploaded_to_storage queries
CREATE INDEX IF NOT EXISTS idx_session_recordings_uploaded 
ON session_recordings(uploaded_to_storage) 
WHERE uploaded_to_storage = true;

-- Add index for quality preset
CREATE INDEX IF NOT EXISTS idx_session_recordings_quality 
ON session_recordings(quality_preset);

-- Add composite index for common queries
CREATE INDEX IF NOT EXISTS idx_session_recordings_status_created 
ON session_recordings(status, created_at DESC);

-- Update existing records to set uploaded_to_storage if recording_url contains firebase
UPDATE session_recordings 
SET uploaded_to_storage = true,
    storage_path = recording_url
WHERE recording_url LIKE '%firebase%' 
  AND uploaded_to_storage = false;

-- Add comment on table
COMMENT ON TABLE session_recordings IS 'Stores session recording metadata and tracking information for LiveKit egress recordings';

-- Add comments on new columns
COMMENT ON COLUMN session_recordings.metadata IS 'JSON metadata including quality settings, layout, resolution, etc.';
COMMENT ON COLUMN session_recordings.error_message IS 'Error message if recording failed';
COMMENT ON COLUMN session_recordings.error_code IS 'Error code for programmatic error handling';
COMMENT ON COLUMN session_recordings.uploaded_to_storage IS 'Whether recording has been uploaded to Firebase Storage';
COMMENT ON COLUMN session_recordings.storage_path IS 'Full path in Firebase Storage';
COMMENT ON COLUMN session_recordings.quality_preset IS 'Quality preset used (low, medium, high, ultra)';
COMMENT ON COLUMN session_recordings.resolution IS 'Video resolution (e.g., 1920x1080)';
COMMENT ON COLUMN session_recordings.framerate IS 'Video framerate (fps)';

-- Create function to automatically update uploaded_to_storage
CREATE OR REPLACE FUNCTION update_recording_storage_status()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.recording_url IS NOT NULL AND NEW.recording_url LIKE '%firebase%' THEN
    NEW.uploaded_to_storage := true;
    NEW.storage_path := NEW.recording_url;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for automatic storage status update
DROP TRIGGER IF EXISTS trg_update_recording_storage ON session_recordings;
CREATE TRIGGER trg_update_recording_storage
BEFORE INSERT OR UPDATE OF recording_url ON session_recordings
FOR EACH ROW
EXECUTE FUNCTION update_recording_storage_status();

-- Create view for recording statistics
CREATE OR REPLACE VIEW recording_stats AS
SELECT 
  COUNT(*) as total_recordings,
  COUNT(*) FILTER (WHERE status = 'completed') as completed_recordings,
  COUNT(*) FILTER (WHERE status = 'recording') as active_recordings,
  COUNT(*) FILTER (WHERE status = 'failed') as failed_recordings,
  COUNT(*) FILTER (WHERE uploaded_to_storage = true) as uploaded_recordings,
  SUM(file_size_bytes) FILTER (WHERE status = 'completed') as total_size_bytes,
  SUM(duration_seconds) FILTER (WHERE status = 'completed') as total_duration_seconds,
  AVG(duration_seconds) FILTER (WHERE status = 'completed') as avg_duration_seconds,
  COUNT(DISTINCT DATE(created_at)) as recording_days,
  quality_preset,
  COUNT(*) as count_by_quality
FROM session_recordings
GROUP BY quality_preset;

COMMENT ON VIEW recording_stats IS 'Statistical view of session recordings by quality and status';

