CREATE TABLE "users" (
  "uid" VARCHAR(255) PRIMARY KEY,
  "email" VARCHAR(255) UNIQUE NOT NULL,
  "user_type" VARCHAR(20) NOT NULL CHECK (user_type IN ('patient', 'provider')),
  "first_name" VARCHAR(100),
  "last_name" VARCHAR(100),
  "display_name" VARCHAR(200),
  "phone" VARCHAR(20),
  "avatar_url" TEXT,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "onboarding_completed" BOOLEAN DEFAULT false,
  "is_active" BOOLEAN DEFAULT true
);

CREATE TABLE "provider_profiles" (
  "provider_id" VARCHAR(255) PRIMARY KEY,
  "npi" VARCHAR(10) UNIQUE,
  "credentials" VARCHAR(50),
  "bio" TEXT,
  "base_rate" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "session_length_minutes" INTEGER DEFAULT 50,
  "timezone" VARCHAR(50) DEFAULT 'America/New_York',
  "practice_name" VARCHAR(200),
  "cal_com_username" VARCHAR(100),
  "stripe_account_id" VARCHAR(255),
  "video_sessions_enabled" BOOLEAN DEFAULT true,
  "voice_sessions_enabled" BOOLEAN DEFAULT true,
  "text_sessions_enabled" BOOLEAN DEFAULT false,
  "session_recording_enabled" BOOLEAN DEFAULT false,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "provider_specialties" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL,
  "specialty" VARCHAR(100) NOT NULL,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "provider_identity_badges" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL,
  "badge_type" VARCHAR(50) NOT NULL,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "provider_insurance_panels" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL,
  "insurance_provider" VARCHAR(50) NOT NULL,
  "is_enabled" BOOLEAN DEFAULT false,
  "rate_per_session" DECIMAL(10,2),
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "patient_profiles" (
  "patient_id" VARCHAR(255) PRIMARY KEY,
  "date_of_birth" DATE,
  "primary_insurance" VARCHAR(50),
  "insurance_member_id" VARCHAR(100),
  "insurance_tier" VARCHAR(20) DEFAULT 'basic',
  "stripe_customer_id" VARCHAR(255),
  "emergency_contact_name" VARCHAR(200),
  "emergency_contact_phone" VARCHAR(20),
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "appointments" (
  "id" SERIAL PRIMARY KEY,
  "appointment_id" VARCHAR(100) UNIQUE NOT NULL,
  "patient_id" VARCHAR(255) NOT NULL,
  "provider_id" VARCHAR(255) NOT NULL,
  "scheduled_at" TIMESTAMP WITH TIME ZONE NOT NULL,
  "duration_minutes" INTEGER NOT NULL DEFAULT 50,
  "status" VARCHAR(20) NOT NULL CHECK (status IN ('booked', 'active', 'needs_note', 'completed', 'cancelled', 'no_show')) DEFAULT 'booked',
  "started_at" TIMESTAMP WITH TIME ZONE,
  "ended_at" TIMESTAMP WITH TIME ZONE,
  "hold_expires_at" TIMESTAMP WITH TIME ZONE,
  "room_id" VARCHAR(255),
  "livekit_token" TEXT,
  "cal_com_event_id" VARCHAR(255),
  "stripe_payment_intent_id" VARCHAR(255),
  "payment_status" VARCHAR(20) CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')) DEFAULT 'pending',
  "copay_amount" DECIMAL(10,2),
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "appointment_cancellations" (
  "id" SERIAL PRIMARY KEY,
  "appointment_id" INTEGER NOT NULL,
  "cancelled_by" VARCHAR(255) NOT NULL,
  "cancellation_reason" TEXT,
  "cancelled_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "clinical_notes" (
  "id" SERIAL PRIMARY KEY,
  "note_id" VARCHAR(100) UNIQUE NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "provider_id" VARCHAR(255) NOT NULL,
  "patient_id" VARCHAR(255) NOT NULL,
  "subjective" TEXT,
  "objective" TEXT,
  "assessment" TEXT,
  "plan" TEXT,
  "note_type" VARCHAR(50) DEFAULT 'soap',
  "is_signed" BOOLEAN DEFAULT false,
  "signed_at" TIMESTAMP,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "note_templates" (
  "id" SERIAL PRIMARY KEY,
  "provider_id" VARCHAR(255) NOT NULL,
  "template_name" VARCHAR(100) NOT NULL,
  "template_type" VARCHAR(50) DEFAULT 'soap',
  "subjective_template" TEXT,
  "objective_template" TEXT,
  "assessment_template" TEXT,
  "plan_template" TEXT,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "provider_ledger" (
  "id" SERIAL PRIMARY KEY,
  "ledger_entry_id" VARCHAR(100) UNIQUE NOT NULL,
  "provider_id" VARCHAR(255) NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "entry_type" VARCHAR(20) NOT NULL CHECK (entry_type IN ('session', 'payout', 'adjustment', 'refund')) DEFAULT 'session',
  "status" VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'cleared', 'paid_out', 'cancelled')) DEFAULT 'pending',
  "payout_id" VARCHAR(255),
  "payout_date" TIMESTAMP,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "patient_billing" (
  "id" SERIAL PRIMARY KEY,
  "billing_id" VARCHAR(100) UNIQUE NOT NULL,
  "patient_id" VARCHAR(255) NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "copay_amount" DECIMAL(10,2) NOT NULL,
  "insurance_provider" VARCHAR(50),
  "stripe_payment_intent_id" VARCHAR(255),
  "receipt_url" TEXT,
  "status" VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'refunded')) DEFAULT 'pending',
  "paid_at" TIMESTAMP,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "session_chat_messages" (
  "id" SERIAL PRIMARY KEY,
  "message_id" VARCHAR(100) UNIQUE NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "sender_id" VARCHAR(255) NOT NULL,
  "message_text" TEXT NOT NULL,
  "message_type" VARCHAR(20) CHECK (message_type IN ('text', 'file', 'link')) DEFAULT 'text',
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "care_coordination_messages" (
  "id" SERIAL PRIMARY KEY,
  "message_id" VARCHAR(100) UNIQUE NOT NULL,
  "patient_id" VARCHAR(255) NOT NULL,
  "provider_id" VARCHAR(255) NOT NULL,
  "sender_id" VARCHAR(255) NOT NULL,
  "message_text" TEXT NOT NULL,
  "is_read" BOOLEAN DEFAULT false,
  "read_at" TIMESTAMP,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "session_recordings" (
  "id" SERIAL PRIMARY KEY,
  "recording_id" VARCHAR(100) UNIQUE NOT NULL,
  "appointment_id" INTEGER NOT NULL,
  "livekit_recording_id" VARCHAR(255) NOT NULL,
  "recording_url" TEXT,
  "duration_seconds" INTEGER,
  "file_size_bytes" BIGINT,
  "recording_status" VARCHAR(20) CHECK (recording_status IN ('processing', 'completed', 'failed')) DEFAULT 'processing',
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "completed_at" TIMESTAMP
);

CREATE TABLE "notifications" (
  "id" SERIAL PRIMARY KEY,
  "notification_id" VARCHAR(100) UNIQUE NOT NULL,
  "user_id" VARCHAR(255) NOT NULL,
  "notification_type" VARCHAR(50) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "message" TEXT NOT NULL,
  "is_read" BOOLEAN DEFAULT false,
  "read_at" TIMESTAMP,
  "action_url" TEXT,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "admin_users" (
  "admin_id" VARCHAR(255) PRIMARY KEY,
  "role" VARCHAR(50) CHECK (role IN ('admin', 'super_admin', 'support')) DEFAULT 'admin',
  "permissions" JSONB,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "system_settings" (
  "setting_key" VARCHAR(100) PRIMARY KEY,
  "setting_value" TEXT,
  "setting_type" VARCHAR(50) DEFAULT 'string',
  "description" TEXT,
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "audit_log" (
  "id" SERIAL PRIMARY KEY,
  "log_id" VARCHAR(100) UNIQUE NOT NULL,
  "user_id" VARCHAR(255),
  "action_type" VARCHAR(50) NOT NULL,
  "resource_type" VARCHAR(50) NOT NULL,
  "resource_id" VARCHAR(255),
  "changes" JSONB,
  "ip_address" VARCHAR(45),
  "user_agent" TEXT,
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP)
);

CREATE INDEX "idx_users_email" ON "users" ("email");

CREATE INDEX "idx_users_type" ON "users" ("user_type");

CREATE INDEX "idx_users_active" ON "users" ("is_active");

CREATE INDEX "idx_provider_npi" ON "provider_profiles" ("npi");

CREATE INDEX "idx_provider_stripe" ON "provider_profiles" ("stripe_account_id");

CREATE UNIQUE INDEX ON "provider_specialties" ("provider_id", "specialty");

CREATE INDEX "idx_provider_specialties_provider" ON "provider_specialties" ("provider_id");

CREATE INDEX "idx_provider_specialties_specialty" ON "provider_specialties" ("specialty");

CREATE UNIQUE INDEX ON "provider_identity_badges" ("provider_id", "badge_type");

CREATE INDEX "idx_provider_badges_provider" ON "provider_identity_badges" ("provider_id");

CREATE INDEX "idx_provider_badges_type" ON "provider_identity_badges" ("badge_type");

CREATE UNIQUE INDEX ON "provider_insurance_panels" ("provider_id", "insurance_provider");

CREATE INDEX "idx_insurance_panels_provider" ON "provider_insurance_panels" ("provider_id");

CREATE INDEX "idx_insurance_panels_enabled" ON "provider_insurance_panels" ("is_enabled");

CREATE INDEX "idx_patient_insurance" ON "patient_profiles" ("primary_insurance");

CREATE INDEX "idx_patient_stripe" ON "patient_profiles" ("stripe_customer_id");

CREATE INDEX "idx_appointments_patient" ON "appointments" ("patient_id");

CREATE INDEX "idx_appointments_provider" ON "appointments" ("provider_id");

CREATE INDEX "idx_appointments_status" ON "appointments" ("status");

CREATE INDEX "idx_appointments_scheduled" ON "appointments" ("scheduled_at");

CREATE INDEX "idx_appointments_hold_expires" ON "appointments" ("hold_expires_at");

CREATE INDEX "idx_cancellations_appointment" ON "appointment_cancellations" ("appointment_id");

CREATE INDEX "idx_notes_appointment" ON "clinical_notes" ("appointment_id");

CREATE INDEX "idx_notes_provider" ON "clinical_notes" ("provider_id");

CREATE INDEX "idx_notes_patient" ON "clinical_notes" ("patient_id");

CREATE INDEX "idx_notes_signed" ON "clinical_notes" ("is_signed");

CREATE INDEX "idx_notes_created" ON "clinical_notes" ("created_at");

CREATE INDEX "idx_templates_provider" ON "note_templates" ("provider_id");

CREATE INDEX "idx_ledger_provider" ON "provider_ledger" ("provider_id");

CREATE INDEX "idx_ledger_status" ON "provider_ledger" ("status");

CREATE INDEX "idx_ledger_appointment" ON "provider_ledger" ("appointment_id");

CREATE INDEX "idx_ledger_created" ON "provider_ledger" ("created_at");

CREATE INDEX "idx_billing_patient" ON "patient_billing" ("patient_id");

CREATE INDEX "idx_billing_appointment" ON "patient_billing" ("appointment_id");

CREATE INDEX "idx_billing_status" ON "patient_billing" ("status");

CREATE INDEX "idx_messages_appointment" ON "session_chat_messages" ("appointment_id");

CREATE INDEX "idx_messages_sender" ON "session_chat_messages" ("sender_id");

CREATE INDEX "idx_messages_created" ON "session_chat_messages" ("created_at");

CREATE INDEX "idx_coordination_patient" ON "care_coordination_messages" ("patient_id");

CREATE INDEX "idx_coordination_provider" ON "care_coordination_messages" ("provider_id");

CREATE INDEX "idx_coordination_unread" ON "care_coordination_messages" ("is_read");

CREATE INDEX "idx_recordings_appointment" ON "session_recordings" ("appointment_id");

CREATE INDEX "idx_recordings_status" ON "session_recordings" ("recording_status");

CREATE INDEX "idx_notifications_user" ON "notifications" ("user_id");

CREATE INDEX "idx_notifications_unread" ON "notifications" ("is_read");

CREATE INDEX "idx_notifications_created" ON "notifications" ("created_at");

CREATE INDEX "idx_audit_user" ON "audit_log" ("user_id");

CREATE INDEX "idx_audit_resource" ON "audit_log" ("resource_type", "resource_id");

CREATE INDEX "idx_audit_created" ON "audit_log" ("created_at");

COMMENT ON TABLE "appointments" IS 'Core appointment table with state machine: booked → active → needs_note → completed';

COMMENT ON COLUMN "appointments"."status" IS 'State machine: booked → active → needs_note → completed';

COMMENT ON COLUMN "appointments"."hold_expires_at" IS '10-minute expiration for appointment holds during booking';

COMMENT ON TABLE "clinical_notes" IS 'SOAP notes with transactional integrity - must be completed before appointment marked completed';

COMMENT ON TABLE "provider_ledger" IS 'Provider earnings ledger - updated when appointment completed with note';

ALTER TABLE "provider_profiles" ADD FOREIGN KEY ("provider_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "provider_specialties" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "provider_identity_badges" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "provider_insurance_panels" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "patient_profiles" ADD FOREIGN KEY ("patient_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("patient_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "appointment_cancellations" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "clinical_notes" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "clinical_notes" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "clinical_notes" ADD FOREIGN KEY ("patient_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "note_templates" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "provider_ledger" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "provider_ledger" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "patient_billing" ADD FOREIGN KEY ("patient_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "patient_billing" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "session_chat_messages" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "session_chat_messages" ADD FOREIGN KEY ("sender_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "care_coordination_messages" ADD FOREIGN KEY ("patient_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "care_coordination_messages" ADD FOREIGN KEY ("provider_id") REFERENCES "provider_profiles" ("provider_id") ON DELETE CASCADE;

ALTER TABLE "care_coordination_messages" ADD FOREIGN KEY ("sender_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "session_recordings" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE;

ALTER TABLE "notifications" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "admin_users" ADD FOREIGN KEY ("admin_id") REFERENCES "users" ("uid") ON DELETE CASCADE;

ALTER TABLE "audit_log" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("uid") ON DELETE SET NULL;