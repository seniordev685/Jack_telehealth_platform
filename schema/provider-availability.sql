-- Provider Availability Table
-- Stores recurring weekly availability for providers
CREATE TABLE IF NOT EXISTS "provider_availability" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  "day_of_week" INTEGER NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6), -- 0 = Sunday, 6 = Saturday
  "start_time" TIME NOT NULL,
  "end_time" TIME NOT NULL,
  "is_recurring" BOOLEAN DEFAULT true,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(provider_id, day_of_week, start_time, end_time)
);

CREATE INDEX IF NOT EXISTS "idx_provider_availability_provider" ON "provider_availability" ("provider_id");
CREATE INDEX IF NOT EXISTS "idx_provider_availability_day" ON "provider_availability" ("day_of_week");

-- Provider Blocked Time Table
-- Stores one-time or recurring blocked time slots when provider is unavailable
CREATE TABLE IF NOT EXISTS "provider_blocked_time" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  "start_time" TIMESTAMP NOT NULL,
  "end_time" TIMESTAMP NOT NULL,
  "reason" TEXT,
  "is_recurring" BOOLEAN DEFAULT false,
  "recurrence_pattern" VARCHAR(50), -- 'daily', 'weekly', 'monthly', 'yearly'
  "recurrence_end_date" TIMESTAMP, -- When recurring block ends
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS "idx_provider_blocked_time_provider" ON "provider_blocked_time" ("provider_id");
CREATE INDEX IF NOT EXISTS "idx_provider_blocked_time_start" ON "provider_blocked_time" ("start_time");
CREATE INDEX IF NOT EXISTS "idx_provider_blocked_time_end" ON "provider_blocked_time" ("end_time");

