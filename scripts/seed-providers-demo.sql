-- Jack Teletherapy Demo Data Seeding Script
-- This script creates comprehensive provider profiles with professional photos
-- for the client demo
--
-- Run this script with: psql $DATABASE_URL -f scripts/seed-providers-demo.sql

-- Clean up existing demo providers (optional)
-- DELETE FROM provider_identity_badges WHERE provider_id LIKE 'demo-%';
-- DELETE FROM provider_specialties WHERE provider_id LIKE 'demo-%';
-- DELETE FROM provider_insurance_panels WHERE provider_id LIKE 'demo-%';
-- DELETE FROM provider_profiles WHERE provider_id LIKE 'demo-%';
-- DELETE FROM users WHERE uid LIKE 'demo-%';

BEGIN;

-- Create Provider Users with Professional Photos
INSERT INTO users (uid, email, user_type, first_name, last_name, display_name, phone, avatar_url, onboarding_completed, is_active, created_at, updated_at)
VALUES
  (
    'demo-provider-001',
    'dr.sarah.chen@jackteletherapy.com',
    'provider',
    'Sarah',
    'Chen',
    'Dr. Sarah Chen',
    '+1-555-0101',
    '/asian-woman-doctor-portrait.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-002',
    'dr.marcus.williams@jackteletherapy.com',
    'provider',
    'Marcus',
    'Williams',
    'Dr. Marcus Williams',
    '+1-555-0102',
    '/black-man-doctor.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-003',
    'dr.maria.rodriguez@jackteletherapy.com',
    'provider',
    'Maria',
    'Rodriguez',
    'Dr. Maria Rodriguez',
    '+1-555-0103',
    '/latina-woman-therapist-professional.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-004',
    'dr.james.thompson@jackteletherapy.com',
    'provider',
    'James',
    'Thompson',
    'Dr. James Thompson',
    '+1-555-0104',
    '/white-man-therapist-professional.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-005',
    'dr.amara.jones@jackteletherapy.com',
    'provider',
    'Amara',
    'Jones',
    'Dr. Amara Jones',
    '+1-555-0105',
    '/black-woman-therapist-professional.jpg',
    TRUE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-006',
    'dr.david.kim@jackteletherapy.com',
    'provider',
    'David',
    'Kim',
    'Dr. David Kim',
    '+1-555-0106',
    '/asian-therapist-professional.png',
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

-- Create Provider Profiles with Complete Information
INSERT INTO provider_profiles (
  provider_id,
  user_id,
  npi,
  credentials,
  bio,
  base_rate,
  session_length_minutes,
  timezone,
  practice_name,
  cal_com_username,
  video_sessions_enabled,
  voice_sessions_enabled,
  text_sessions_enabled,
  session_recording_enabled,
  created_at,
  updated_at
)
VALUES
  (
    'demo-provider-001',
    'demo-provider-001',
    '1234567890',
    'PhD, LMFT, LPCC',
    'Dr. Sarah Chen is a licensed therapist with over 12 years of experience specializing in anxiety, depression, and PTSD. She uses evidence-based approaches including CBT and mindfulness techniques to help clients achieve lasting change. Fluent in English and Mandarin.',
    150.00,
    50,
    'America/New_York',
    'MindfulCare Therapy',
    'dr-sarah-chen',
    TRUE,
    TRUE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-002',
    'demo-provider-002',
    '0987654321',
    'PsyD, ABPP',
    'Dr. Marcus Williams is a board-certified clinical psychologist specializing in trauma recovery and PTSD treatment. With 15 years of experience, he helps clients heal from past trauma and build resilience. He is passionate about culturally-competent care and serves diverse communities.',
    175.00,
    50,
    'America/Chicago',
    'Healing Path Psychology',
    'dr-marcus-williams',
    TRUE,
    TRUE,
    FALSE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-003',
    'demo-provider-003',
    '1122334455',
    'LCSW, MSW',
    'Dr. Maria Rodriguez is a bilingual therapist (English/Spanish) with 10 years of experience working with families and couples. She specializes in relationship counseling, immigration stress, and cultural identity issues. Her warm, compassionate approach creates a safe space for healing.',
    140.00,
    50,
    'America/Los_Angeles',
    'Familia Counseling Center',
    'dr-maria-rodriguez',
    TRUE,
    TRUE,
    TRUE,
    FALSE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-004',
    'demo-provider-004',
    '5566778899',
    'MD, MPH',
    'Dr. James Thompson is a psychiatrist specializing in medication management and holistic mental health care. With 18 years of experience, he takes an integrative approach combining medication, therapy, and lifestyle changes. He treats anxiety, depression, bipolar disorder, and ADHD.',
    200.00,
    30,
    'America/New_York',
    'Integrated Psychiatry',
    'dr-james-thompson',
    TRUE,
    TRUE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-005',
    'demo-provider-005',
    '9988776655',
    'PhD, LPC',
    'Dr. Amara Jones is a licensed professional counselor specializing in substance abuse recovery and trauma-informed care. With 11 years of experience, she helps clients overcome addiction and build healthy coping mechanisms. She is committed to serving marginalized communities.',
    160.00,
    50,
    'America/Denver',
    'Recovery & Renewal Counseling',
    'dr-amara-jones',
    TRUE,
    TRUE,
    FALSE,
    TRUE,
    NOW(),
    NOW()
  ),
  (
    'demo-provider-006',
    'demo-provider-006',
    '4433221100',
    'PsyD, LMHC',
    'Dr. David Kim is a licensed mental health counselor with 8 years of experience specializing in adolescent and young adult mental health. He helps clients navigate life transitions, academic stress, and identity development. He uses a strengths-based, culturally-sensitive approach.',
    135.00,
    50,
    'America/Los_Angeles',
    'NextGen Therapy',
    'dr-david-kim',
    TRUE,
    TRUE,
    FALSE,
    FALSE,
    NOW(),
    NOW()
  )
ON CONFLICT (provider_id) DO UPDATE SET
  user_id = EXCLUDED.user_id,
  credentials = EXCLUDED.credentials,
  bio = EXCLUDED.bio,
  base_rate = EXCLUDED.base_rate,
  practice_name = EXCLUDED.practice_name,
  cal_com_username = EXCLUDED.cal_com_username,
  video_sessions_enabled = EXCLUDED.video_sessions_enabled,
  voice_sessions_enabled = EXCLUDED.voice_sessions_enabled,
  text_sessions_enabled = EXCLUDED.text_sessions_enabled,
  session_recording_enabled = EXCLUDED.session_recording_enabled,
  updated_at = NOW();

-- Add Provider Specialties
INSERT INTO provider_specialties (provider_id, specialty, created_at)
VALUES
  -- Dr. Sarah Chen
  ('demo-provider-001', 'Anxiety', NOW()),
  ('demo-provider-001', 'Depression', NOW()),
  ('demo-provider-001', 'PTSD & Trauma', NOW()),
  ('demo-provider-001', 'Mindfulness-Based Therapy', NOW()),
  
  -- Dr. Marcus Williams
  ('demo-provider-002', 'PTSD & Trauma', NOW()),
  ('demo-provider-002', 'Racial Trauma', NOW()),
  ('demo-provider-002', 'Anxiety', NOW()),
  ('demo-provider-002', 'Depression', NOW()),
  
  -- Dr. Maria Rodriguez
  ('demo-provider-003', 'Relationship Counseling', NOW()),
  ('demo-provider-003', 'Family Therapy', NOW()),
  ('demo-provider-003', 'Cultural Identity', NOW()),
  ('demo-provider-003', 'Immigration Stress', NOW()),
  
  -- Dr. James Thompson
  ('demo-provider-004', 'Medication Management', NOW()),
  ('demo-provider-004', 'Bipolar Disorder', NOW()),
  ('demo-provider-004', 'ADHD', NOW()),
  ('demo-provider-004', 'Anxiety', NOW()),
  
  -- Dr. Amara Jones
  ('demo-provider-005', 'Substance Abuse', NOW()),
  ('demo-provider-005', 'Addiction Recovery', NOW()),
  ('demo-provider-005', 'PTSD & Trauma', NOW()),
  ('demo-provider-005', 'Dual Diagnosis', NOW()),
  
  -- Dr. David Kim
  ('demo-provider-006', 'Adolescent Therapy', NOW()),
  ('demo-provider-006', 'Young Adult Counseling', NOW()),
  ('demo-provider-006', 'Academic Stress', NOW()),
  ('demo-provider-006', 'Life Transitions', NOW())
ON CONFLICT DO NOTHING;

-- Add Provider Identity Badges
INSERT INTO provider_identity_badges (provider_id, badge_type, created_at)
VALUES
  -- Dr. Sarah Chen
  ('demo-provider-001', 'AAPI', NOW()),
  ('demo-provider-001', 'Woman', NOW()),
  ('demo-provider-001', 'LGBTQ+ Affirming', NOW()),
  
  -- Dr. Marcus Williams
  ('demo-provider-002', 'Black/African American', NOW()),
  ('demo-provider-002', 'Man', NOW()),
  ('demo-provider-002', 'LGBTQ+ Affirming', NOW()),
  ('demo-provider-002', 'Veteran-Friendly', NOW()),
  
  -- Dr. Maria Rodriguez
  ('demo-provider-003', 'Latinx/Hispanic', NOW()),
  ('demo-provider-003', 'Woman', NOW()),
  ('demo-provider-003', 'Bilingual (Spanish)', NOW()),
  ('demo-provider-003', 'Immigrant-Friendly', NOW()),
  
  -- Dr. James Thompson
  ('demo-provider-004', 'White/Caucasian', NOW()),
  ('demo-provider-004', 'Man', NOW()),
  ('demo-provider-004', 'LGBTQ+ Affirming', NOW()),
  
  -- Dr. Amara Jones
  ('demo-provider-005', 'Black/African American', NOW()),
  ('demo-provider-005', 'Woman', NOW()),
  ('demo-provider-005', 'LGBTQ+', NOW()),
  ('demo-provider-005', 'Neurodiversity-Affirming', NOW()),
  
  -- Dr. David Kim
  ('demo-provider-006', 'AAPI', NOW()),
  ('demo-provider-006', 'Man', NOW()),
  ('demo-provider-006', 'LGBTQ+ Affirming', NOW())
ON CONFLICT DO NOTHING;

-- Add Provider Insurance Panels
INSERT INTO provider_insurance_panels (provider_id, insurance_provider, is_enabled, rate_per_session, created_at, updated_at)
VALUES
  -- Dr. Sarah Chen
  ('demo-provider-001', 'aetna', TRUE, 120.00, NOW(), NOW()),
  ('demo-provider-001', 'bcbs', TRUE, 125.00, NOW(), NOW()),
  ('demo-provider-001', 'cigna', TRUE, 120.00, NOW(), NOW()),
  ('demo-provider-001', 'unitedhealthcare', TRUE, 130.00, NOW(), NOW()),
  
  -- Dr. Marcus Williams
  ('demo-provider-002', 'aetna', TRUE, 140.00, NOW(), NOW()),
  ('demo-provider-002', 'bcbs', TRUE, 145.00, NOW(), NOW()),
  ('demo-provider-002', 'cigna', TRUE, 140.00, NOW(), NOW()),
  ('demo-provider-002', 'medicaid', TRUE, 100.00, NOW(), NOW()),
  
  -- Dr. Maria Rodriguez
  ('demo-provider-003', 'aetna', TRUE, 110.00, NOW(), NOW()),
  ('demo-provider-003', 'bcbs', TRUE, 115.00, NOW(), NOW()),
  ('demo-provider-003', 'medicaid', TRUE, 95.00, NOW(), NOW()),
  ('demo-provider-003', 'unitedhealthcare', TRUE, 110.00, NOW(), NOW()),
  
  -- Dr. James Thompson
  ('demo-provider-004', 'aetna', TRUE, 160.00, NOW(), NOW()),
  ('demo-provider-004', 'bcbs', TRUE, 165.00, NOW(), NOW()),
  ('demo-provider-004', 'cigna', TRUE, 160.00, NOW(), NOW()),
  ('demo-provider-004', 'unitedhealthcare', TRUE, 170.00, NOW(), NOW()),
  ('demo-provider-004', 'medicare', TRUE, 140.00, NOW(), NOW()),
  
  -- Dr. Amara Jones
  ('demo-provider-005', 'aetna', TRUE, 130.00, NOW(), NOW()),
  ('demo-provider-005', 'bcbs', TRUE, 135.00, NOW(), NOW()),
  ('demo-provider-005', 'medicaid', TRUE, 105.00, NOW(), NOW()),
  ('demo-provider-005', 'unitedhealthcare', TRUE, 130.00, NOW(), NOW()),
  
  -- Dr. David Kim
  ('demo-provider-006', 'aetna', TRUE, 105.00, NOW(), NOW()),
  ('demo-provider-006', 'bcbs', TRUE, 110.00, NOW(), NOW()),
  ('demo-provider-006', 'cigna', TRUE, 105.00, NOW(), NOW()),
  ('demo-provider-006', 'medicaid', TRUE, 90.00, NOW(), NOW())
ON CONFLICT DO NOTHING;

COMMIT;

-- Summary
SELECT 'Demo provider data seeded successfully!' AS message;
SELECT COUNT(*) AS provider_count FROM users WHERE uid LIKE 'demo-provider-%';
SELECT COUNT(*) AS specialty_count FROM provider_specialties WHERE provider_id LIKE 'demo-provider-%';
SELECT COUNT(*) AS identity_badge_count FROM provider_identity_badges WHERE provider_id LIKE 'demo-provider-%';
SELECT COUNT(*) AS insurance_panel_count FROM provider_insurance_panels WHERE provider_id LIKE 'demo-provider-%';

