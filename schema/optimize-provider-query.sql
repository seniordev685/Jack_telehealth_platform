-- Optimize the "next available" query for providers
-- This script ensures the necessary index exists and statistics are up to date

-- Create composite index for faster next available appointment lookup
CREATE INDEX IF NOT EXISTS idx_appointments_provider_next_available 
ON appointments(provider_id, scheduled_at, status) 
WHERE status IN ('booked', 'active') AND scheduled_at >= NOW();

-- Update table statistics for better query planning
ANALYZE appointments;

-- Verify the index exists
SELECT 
    indexname, 
    indexdef 
FROM 
    pg_indexes 
WHERE 
    tablename = 'appointments' 
    AND indexname LIKE '%provider%';

