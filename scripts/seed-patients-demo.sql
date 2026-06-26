-- Jack Teletherapy Demo Patient Data Seeding Script
-- This script creates patient profiles with professional photos for the demo
--
-- Run this script with: psql $DATABASE_URL -f scripts/seed-patients-demo.sql

BEGIN;

-- Create Patient Users with Professional Photos
INSERT INTO users (uid, email, user_type, first_name, last_name, display_name, phone, avatar_url, onboarding_completed, is_active, created_at, updated_at)
VALUES
  (
    'demo-patient-001',
    'john.martinez@example.com',
    'patient',
    'John',
    'Martinez',
    'John Martinez',
    '+1-555-0201',
    '/man-patient-portrait.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-patient-002',
    'sarah.johnson@example.com',
    'patient',
    'Sarah',
    'Johnson',
    'Sarah Johnson',
    '+1-555-0202',
    '/woman-patient-smiling.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-patient-003',
    'michael.brown@example.com',
    'patient',
    'Michael',
    'Brown',
    'Michael Brown',
    '+1-555-0203',
    '/young-man-patient-portrait.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-patient-004',
    'emily.davis@example.com',
    'patient',
    'Emily',
    'Davis',
    'Emily Davis',
    '+1-555-0204',
    '/woman-patient-portrait.png',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-patient-005',
    'robert.wilson@example.com',
    'patient',
    'Robert',
    'Wilson',
    'Robert Wilson',
    '+1-555-0205',
    '/older-man-patient.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  )
ON CONFLICT (uid) DO UPDATE SET
  avatar_url = EXCLUDED.avatar_url,
  display_name = EXCLUDED.display_name,
  onboarding_completed = EXCLUDED.onboarding_completed,
  updated_at = NOW();

-- Create Patient Profiles
INSERT INTO patient_profiles (
  patient_id,
  date_of_birth,
  primary_insurance,
  insurance_member_id,
  insurance_tier,
  emergency_contact_name,
  emergency_contact_phone,
  created_at,
  updated_at
)
VALUES
  (
    'demo-patient-001',
    '1988-03-15',
    'aetna',
    'AET123456789',
    'standard',
    'Maria Martinez',
    '+1-555-0301',
    NOW(),
    NOW()
  ),
  (
    'demo-patient-002',
    '1992-07-22',
    'bcbs',
    'BCBS987654321',
    'premium',
    'David Johnson',
    '+1-555-0302',
    NOW(),
    NOW()
  ),
  (
    'demo-patient-003',
    '1995-11-08',
    'cigna',
    'CIG456789012',
    'standard',
    'Lisa Brown',
    '+1-555-0303',
    NOW(),
    NOW()
  ),
  (
    'demo-patient-004',
    '1990-05-30',
    'unitedhealthcare',
    'UHC789012345',
    'premium',
    'James Davis',
    '+1-555-0304',
    NOW(),
    NOW()
  ),
  (
    'demo-patient-005',
    '1968-09-12',
    'medicare',
    'MED321654987',
    'standard',
    'Dorothy Wilson',
    '+1-555-0305',
    NOW(),
    NOW()
  )
ON CONFLICT (patient_id) DO UPDATE SET
  primary_insurance = EXCLUDED.primary_insurance,
  insurance_member_id = EXCLUDED.insurance_member_id,
  emergency_contact_name = EXCLUDED.emergency_contact_name,
  emergency_contact_phone = EXCLUDED.emergency_contact_phone,
  updated_at = NOW();

COMMIT;

-- Summary
SELECT 'Demo patient data seeded successfully!' AS message;
SELECT COUNT(*) AS patient_count FROM users WHERE uid LIKE 'demo-patient-%';
SELECT COUNT(*) AS patient_profile_count FROM patient_profiles WHERE patient_id LIKE 'demo-patient-%';

