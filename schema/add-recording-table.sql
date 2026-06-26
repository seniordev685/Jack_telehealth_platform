-- Add session recordings table for LiveKit egress tracking
CREATE TABLE IF NOT EXISTS session_recordings (
  id SERIAL PRIMARY KEY,
  appointment_id VARCHAR(100) UNIQUE NOT NULL,
  egress_id VARCHAR(255) NOT NULL,
  room_name VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('recording', 'completed', 'failed')) DEFAULT 'recording',
  started_at TIMESTAMP WITH TIME ZONE NOT NULL,
  ended_at TIMESTAMP WITH TIME ZONE,
  recording_url TEXT,
  file_size_bytes BIGINT,
  duration_seconds INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP),
  CONSTRAINT fk_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(appointment_id) ON DELETE CASCADE
);

-- Add index for faster queries
CREATE INDEX IF NOT EXISTS idx_session_recordings_appointment_id ON session_recordings(appointment_id);
CREATE INDEX IF NOT EXISTS idx_session_recordings_status ON session_recordings(status);

