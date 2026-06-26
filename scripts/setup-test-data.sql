-- Setup Test Data for Meeting System Testing
-- This script creates test users and appointments for QA testing

-- Clean up existing test data (optional - uncomment if needed)
-- DELETE FROM session_chat_messages WHERE appointment_id IN (SELECT appointment_id FROM appointments WHERE patient_id LIKE 'test-%' OR provider_id LIKE 'test-%');
-- DELETE FROM notifications WHERE user_id LIKE 'test-%';
-- DELETE FROM appointments WHERE patient_id LIKE 'test-%' OR provider_id LIKE 'test-%';
-- DELETE FROM provider_profiles WHERE user_id LIKE 'test-%';
-- DELETE FROM users WHERE user_id LIKE 'test-%';

-- Create test patient user
INSERT INTO users (
    user_id,
    email,
    display_name,
    role,
    avatar_url,
    created_at,
    updated_at
) VALUES (
    'test-patient-001',
    'patient@test.com',
    'Test Patient',
    'patient',
    NULL,
    NOW(),
    NOW()
) ON CONFLICT (user_id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    updated_at = NOW();

-- Create test provider user
INSERT INTO users (
    user_id,
    email,
    display_name,
    role,
    avatar_url,
    created_at,
    updated_at
) VALUES (
    'test-provider-001',
    'provider@test.com',
    'Dr. Test Provider',
    'provider',
    NULL,
    NOW(),
    NOW()
) ON CONFLICT (user_id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    updated_at = NOW();

-- Create test provider profile
INSERT INTO provider_profiles (
    user_id,
    specialization,
    license_number,
    bio,
    years_of_experience,
    education,
    languages,
    certifications,
    hourly_rate,
    availability_status,
    cal_com_username,
    cal_com_event_type_id,
    created_at,
    updated_at
) VALUES (
    'test-provider-001',
    'Clinical Psychology',
    'PSY123456',
    'Experienced therapist specializing in cognitive behavioral therapy and mindfulness-based approaches.',
    10,
    ARRAY['Ph.D. in Clinical Psychology - Stanford University', 'M.A. in Counseling Psychology - UCLA'],
    ARRAY['English', 'Spanish'],
    ARRAY['Licensed Clinical Psychologist', 'Certified CBT Therapist'],
    150.00,
    'available',
    NULL, -- Set this to actual Cal.com username if testing Cal.com integration
    NULL,
    NOW(),
    NOW()
) ON CONFLICT (user_id) DO UPDATE SET
    specialization = EXCLUDED.specialization,
    bio = EXCLUDED.bio,
    updated_at = NOW();

-- Create test appointments at different times for various test scenarios

-- Appointment 1: Current time (for immediate testing)
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    'test-appt-current',
    'test-patient-001',
    'test-provider-001',
    NOW(), -- Right now
    60,
    'scheduled',
    'video',
    'Test appointment for immediate testing',
    NOW(),
    NOW()
) ON CONFLICT (appointment_id) DO UPDATE SET
    scheduled_at = EXCLUDED.scheduled_at,
    status = 'scheduled',
    updated_at = NOW();

-- Appointment 2: 2 minutes from now (for join timing tests)
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    'test-appt-soon',
    'test-patient-001',
    'test-provider-001',
    NOW() + INTERVAL '2 minutes',
    60,
    'scheduled',
    'video',
    'Test appointment starting in 2 minutes',
    NOW(),
    NOW()
) ON CONFLICT (appointment_id) DO UPDATE SET
    scheduled_at = EXCLUDED.scheduled_at,
    status = 'scheduled',
    updated_at = NOW();

-- Appointment 3: 30 minutes from now (for reminder testing)
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    'test-appt-reminder',
    'test-patient-001',
    'test-provider-001',
    NOW() + INTERVAL '30 minutes',
    60,
    'scheduled',
    'video',
    'Test appointment for reminder testing',
    NOW(),
    NOW()
) ON CONFLICT (appointment_id) DO UPDATE SET
    scheduled_at = EXCLUDED.scheduled_at,
    status = 'scheduled',
    updated_at = NOW();

-- Appointment 4: Tomorrow (for schedule view testing)
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    'test-appt-tomorrow',
    'test-patient-001',
    'test-provider-001',
    NOW() + INTERVAL '1 day',
    60,
    'scheduled',
    'video',
    'Test appointment for tomorrow',
    NOW(),
    NOW()
) ON CONFLICT (appointment_id) DO UPDATE SET
    scheduled_at = EXCLUDED.scheduled_at,
    status = 'scheduled',
    updated_at = NOW();

-- Appointment 5: 10 minutes ago (for late join testing)
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    'test-appt-ongoing',
    'test-patient-001',
    'test-provider-001',
    NOW() - INTERVAL '10 minutes',
    60,
    'active',
    'video',
    'Test appointment started 10 minutes ago',
    NOW(),
    NOW()
) ON CONFLICT (appointment_id) DO UPDATE SET
    scheduled_at = EXCLUDED.scheduled_at,
    status = 'active',
    updated_at = NOW();

-- Display created test data
SELECT 
    'Users' as table_name,
    COUNT(*) as count
FROM users
WHERE user_id LIKE 'test-%'

UNION ALL

SELECT 
    'Provider Profiles' as table_name,
    COUNT(*) as count
FROM provider_profiles
WHERE user_id LIKE 'test-%'

UNION ALL

SELECT 
    'Appointments' as table_name,
    COUNT(*) as count
FROM appointments
WHERE appointment_id LIKE 'test-%';

-- Display upcoming test appointments
SELECT 
    appointment_id,
    scheduled_at,
    scheduled_at - NOW() as time_until_appointment,
    duration_minutes,
    status,
    notes
FROM appointments
WHERE appointment_id LIKE 'test-%'
ORDER BY scheduled_at;

-- Instructions for testing
DO $$
BEGIN
    RAISE NOTICE '';
    RAISE NOTICE '╔════════════════════════════════════════╗';
    RAISE NOTICE '║  Test Data Created Successfully       ║';
    RAISE NOTICE '╚════════════════════════════════════════╝';
    RAISE NOTICE '';
    RAISE NOTICE 'Test Accounts:';
    RAISE NOTICE '  Patient: patient@test.com';
    RAISE NOTICE '  Provider: provider@test.com';
    RAISE NOTICE '';
    RAISE NOTICE 'Test Appointments Created:';
    RAISE NOTICE '  - test-appt-current: Right now (for immediate testing)';
    RAISE NOTICE '  - test-appt-soon: In 2 minutes (for timing tests)';
    RAISE NOTICE '  - test-appt-reminder: In 30 minutes (for reminders)';
    RAISE NOTICE '  - test-appt-tomorrow: Tomorrow (for schedule view)';
    RAISE NOTICE '  - test-appt-ongoing: Started 10 min ago (for late join)';
    RAISE NOTICE '';
    RAISE NOTICE 'Next Steps:';
    RAISE NOTICE '  1. Create Firebase Auth accounts with same emails';
    RAISE NOTICE '  2. Sign in as patient and provider';
    RAISE NOTICE '  3. Run through test scenarios';
    RAISE NOTICE '  4. Check TESTING_QUICK_START.md for test cases';
    RAISE NOTICE '';
    RAISE NOTICE 'Firebase Auth UIDs must match:';
    RAISE NOTICE '  - test-patient-001';
    RAISE NOTICE '  - test-provider-001';
    RAISE NOTICE '';
END $$;

