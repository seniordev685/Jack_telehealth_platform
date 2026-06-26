-- Add unique constraint on cal_com_event_id to prevent duplicate appointments
-- This ensures that the same Cal.com booking can only create one appointment

-- First, remove any existing duplicates (keep the first one)
DELETE FROM appointments a1
USING appointments a2
WHERE a1.id > a2.id
  AND a1.cal_com_event_id = a2.cal_com_event_id
  AND a1.cal_com_event_id IS NOT NULL
  AND a2.cal_com_event_id IS NOT NULL;

-- Add unique constraint
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_cal_com_event_id_unique 
ON appointments(cal_com_event_id) 
WHERE cal_com_event_id IS NOT NULL;

