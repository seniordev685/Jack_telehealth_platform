-- Jack Teletherapy Demo Earnings Data Seeding Script
-- This script creates realistic earnings data (appointments, provider ledger, billing)
-- that matches the earnings shown on the provider dashboard
--
-- Run this script AFTER seed-providers-demo.sql and seed-patients-demo.sql
-- Run with: psql $DATABASE_URL -f scripts/seed-earnings-demo.sql

BEGIN;

-- ==========================================
-- PART 1: Create Completed Appointments for January 2026
-- ==========================================

-- These appointments will be linked to provider demo-provider-001 (Dr. Sarah Chen)
-- and various demo patients

INSERT INTO appointments (
  appointment_id,
  patient_id,
  provider_id,
  scheduled_at,
  duration_minutes,
  status,
  started_at,
  ended_at,
  room_id,
  payment_status,
  copay_amount,
  created_at,
  updated_at
)
VALUES
  -- Session 1: Sarah Johnson - Jan 30, 2026
  (
    'cal-appt-2026-01-30-001',
    'demo-patient-002',
    'demo-provider-001',
    '2026-01-30 10:00:00-05',
    50,
    'completed',
    '2026-01-30 10:00:00-05',
    '2026-01-30 10:50:00-05',
    'room-2026-01-30-001',
    'paid',
    30.00,
    '2026-01-25 08:00:00-05',
    '2026-01-30 11:00:00-05'
  ),
  
  -- Session 2: Sarah Johnson - Jan 28, 2026
  (
    'cal-appt-2026-01-28-001',
    'demo-patient-002',
    'demo-provider-001',
    '2026-01-28 14:00:00-05',
    50,
    'completed',
    '2026-01-28 14:00:00-05',
    '2026-01-28 14:50:00-05',
    'room-2026-01-28-001',
    'paid',
    30.00,
    '2026-01-23 08:00:00-05',
    '2026-01-28 15:00:00-05'
  ),
  
  -- Session 3: John Martinez - Jan 27, 2026
  (
    'cal-appt-2026-01-27-001',
    'demo-patient-001',
    'demo-provider-001',
    '2026-01-27 11:00:00-05',
    50,
    'completed',
    '2026-01-27 11:00:00-05',
    '2026-01-27 11:50:00-05',
    'room-2026-01-27-001',
    'paid',
    35.00,
    '2026-01-22 08:00:00-05',
    '2026-01-27 12:00:00-05'
  ),
  
  -- Session 4: Michael Brown - Jan 25, 2026
  (
    'cal-appt-2026-01-25-001',
    'demo-patient-003',
    'demo-provider-001',
    '2026-01-25 09:00:00-05',
    50,
    'completed',
    '2026-01-25 09:00:00-05',
    '2026-01-25 09:50:00-05',
    'room-2026-01-25-001',
    'paid',
    25.00,
    '2026-01-20 08:00:00-05',
    '2026-01-25 10:00:00-05'
  ),
  
  -- Session 5: Emily Davis - Jan 24, 2026
  (
    'cal-appt-2026-01-24-001',
    'demo-patient-004',
    'demo-provider-001',
    '2026-01-24 15:00:00-05',
    50,
    'completed',
    '2026-01-24 15:00:00-05',
    '2026-01-24 15:50:00-05',
    'room-2026-01-24-001',
    'paid',
    40.00,
    '2026-01-19 08:00:00-05',
    '2026-01-24 16:00:00-05'
  ),
  
  -- Session 6: Robert Wilson - Jan 23, 2026
  (
    'cal-appt-2026-01-23-001',
    'demo-patient-005',
    'demo-provider-001',
    '2026-01-23 13:00:00-05',
    50,
    'completed',
    '2026-01-23 13:00:00-05',
    '2026-01-23 13:50:00-05',
    'room-2026-01-23-001',
    'paid',
    50.00,
    '2026-01-18 08:00:00-05',
    '2026-01-23 14:00:00-05'
  ),
  
  -- Session 7: Sarah Johnson - Jan 21, 2026
  (
    'cal-appt-2026-01-21-001',
    'demo-patient-002',
    'demo-provider-001',
    '2026-01-21 10:00:00-05',
    50,
    'completed',
    '2026-01-21 10:00:00-05',
    '2026-01-21 10:50:00-05',
    'room-2026-01-21-001',
    'paid',
    30.00,
    '2026-01-16 08:00:00-05',
    '2026-01-21 11:00:00-05'
  ),
  
  -- Session 8: John Martinez - Jan 20, 2026
  (
    'cal-appt-2026-01-20-001',
    'demo-patient-001',
    'demo-provider-001',
    '2026-01-20 11:00:00-05',
    50,
    'completed',
    '2026-01-20 11:00:00-05',
    '2026-01-20 11:50:00-05',
    'room-2026-01-20-001',
    'paid',
    35.00,
    '2026-01-15 08:00:00-05',
    '2026-01-20 12:00:00-05'
  ),
  
  -- Session 9: Michael Brown - Jan 18, 2026
  (
    'cal-appt-2026-01-18-001',
    'demo-patient-003',
    'demo-provider-001',
    '2026-01-18 09:00:00-05',
    50,
    'completed',
    '2026-01-18 09:00:00-05',
    '2026-01-18 09:50:00-05',
    'room-2026-01-18-001',
    'paid',
    25.00,
    '2026-01-13 08:00:00-05',
    '2026-01-18 10:00:00-05'
  ),
  
  -- Session 10: Emily Davis - Jan 17, 2026
  (
    'cal-appt-2026-01-17-001',
    'demo-patient-004',
    'demo-provider-001',
    '2026-01-17 15:00:00-05',
    50,
    'completed',
    '2026-01-17 15:00:00-05',
    '2026-01-17 15:50:00-05',
    'room-2026-01-17-001',
    'paid',
    40.00,
    '2026-01-12 08:00:00-05',
    '2026-01-17 16:00:00-05'
  ),
  
  -- Session 11: Robert Wilson - Jan 16, 2026
  (
    'cal-appt-2026-01-16-001',
    'demo-patient-005',
    'demo-provider-001',
    '2026-01-16 13:00:00-05',
    50,
    'completed',
    '2026-01-16 13:00:00-05',
    '2026-01-16 13:50:00-05',
    'room-2026-01-16-001',
    'paid',
    50.00,
    '2026-01-11 08:00:00-05',
    '2026-01-16 14:00:00-05'
  ),
  
  -- Session 12: Sarah Johnson - Jan 14, 2026
  (
    'cal-appt-2026-01-14-001',
    'demo-patient-002',
    'demo-provider-001',
    '2026-01-14 10:00:00-05',
    50,
    'completed',
    '2026-01-14 10:00:00-05',
    '2026-01-14 10:50:00-05',
    'room-2026-01-14-001',
    'paid',
    30.00,
    '2026-01-09 08:00:00-05',
    '2026-01-14 11:00:00-05'
  ),
  
  -- Session 13: John Martinez - Jan 13, 2026
  (
    'cal-appt-2026-01-13-001',
    'demo-patient-001',
    'demo-provider-001',
    '2026-01-13 11:00:00-05',
    50,
    'completed',
    '2026-01-13 11:00:00-05',
    '2026-01-13 11:50:00-05',
    'room-2026-01-13-001',
    'paid',
    35.00,
    '2026-01-08 08:00:00-05',
    '2026-01-13 12:00:00-05'
  ),
  
  -- Session 14: Michael Brown - Jan 11, 2026
  (
    'cal-appt-2026-01-11-001',
    'demo-patient-003',
    'demo-provider-001',
    '2026-01-11 09:00:00-05',
    50,
    'completed',
    '2026-01-11 09:00:00-05',
    '2026-01-11 09:50:00-05',
    'room-2026-01-11-001',
    'paid',
    25.00,
    '2026-01-06 08:00:00-05',
    '2026-01-11 10:00:00-05'
  ),
  
  -- Session 15: Emily Davis - Jan 10, 2026
  (
    'cal-appt-2026-01-10-001',
    'demo-patient-004',
    'demo-provider-001',
    '2026-01-10 15:00:00-05',
    50,
    'completed',
    '2026-01-10 15:00:00-05',
    '2026-01-10 15:50:00-05',
    'room-2026-01-10-001',
    'paid',
    40.00,
    '2026-01-05 08:00:00-05',
    '2026-01-10 16:00:00-05'
  ),
  
  -- Session 16: Robert Wilson - Jan 9, 2026
  (
    'cal-appt-2026-01-09-001',
    'demo-patient-005',
    'demo-provider-001',
    '2026-01-09 13:00:00-05',
    50,
    'completed',
    '2026-01-09 13:00:00-05',
    '2026-01-09 13:50:00-05',
    'room-2026-01-09-001',
    'paid',
    50.00,
    '2026-01-04 08:00:00-05',
    '2026-01-09 14:00:00-05'
  ),
  
  -- Session 17: John Martinez - Jan 6, 2026
  (
    'cal-appt-2026-01-06-001',
    'demo-patient-001',
    'demo-provider-001',
    '2026-01-06 11:00:00-05',
    50,
    'completed',
    '2026-01-06 11:00:00-05',
    '2026-01-06 11:50:00-05',
    'room-2026-01-06-001',
    'paid',
    35.00,
    '2026-01-01 08:00:00-05',
    '2026-01-06 12:00:00-05'
  ),
  
  -- Session 18: Michael Brown - Jan 4, 2026
  (
    'cal-appt-2026-01-04-001',
    'demo-patient-003',
    'demo-provider-001',
    '2026-01-04 09:00:00-05',
    50,
    'completed',
    '2026-01-04 09:00:00-05',
    '2026-01-04 09:50:00-05',
    'room-2026-01-04-001',
    'paid',
    25.00,
    '2025-12-30 08:00:00-05',
    '2026-01-04 10:00:00-05'
  )
ON CONFLICT (appointment_id) DO UPDATE SET
  payment_status = EXCLUDED.payment_status,
  status = EXCLUDED.status,
  ended_at = EXCLUDED.ended_at,
  updated_at = EXCLUDED.updated_at;

-- ==========================================
-- PART 2: Create Provider Ledger Entries (Session Earnings)
-- ==========================================

-- Provider earns $150 per session (base rate)
-- After insurance, provider receives varying amounts

INSERT INTO provider_ledger (
  ledger_entry_id,
  provider_id,
  appointment_id,
  amount,
  entry_type,
  status,
  created_at,
  updated_at
)
SELECT
  'ledger-' || a.appointment_id,
  a.provider_id,
  a.id,
  -- Provider earns their base rate minus copay (insurance pays the rest)
  -- For demo purposes, we'll use: base_rate (150) - copay = provider earnings
  -- In reality, this would be based on insurance contracts
  CASE 
    WHEN a.copay_amount = 30.00 THEN 120.00  -- Insurance pays $120
    WHEN a.copay_amount = 35.00 THEN 115.00  -- Insurance pays $115
    WHEN a.copay_amount = 25.00 THEN 125.00  -- Insurance pays $125
    WHEN a.copay_amount = 40.00 THEN 110.00  -- Insurance pays $110
    WHEN a.copay_amount = 50.00 THEN 100.00  -- Insurance pays $100
    ELSE 120.00
  END,
  'session',
  'cleared',  -- Cleared means ready for payout
  a.ended_at,
  a.ended_at
FROM appointments a
WHERE a.appointment_id IN (
  'cal-appt-2026-01-30-001', 'cal-appt-2026-01-28-001', 'cal-appt-2026-01-27-001',
  'cal-appt-2026-01-25-001', 'cal-appt-2026-01-24-001', 'cal-appt-2026-01-23-001',
  'cal-appt-2026-01-21-001', 'cal-appt-2026-01-20-001', 'cal-appt-2026-01-18-001',
  'cal-appt-2026-01-17-001', 'cal-appt-2026-01-16-001', 'cal-appt-2026-01-14-001',
  'cal-appt-2026-01-13-001', 'cal-appt-2026-01-11-001', 'cal-appt-2026-01-10-001',
  'cal-appt-2026-01-09-001', 'cal-appt-2026-01-06-001', 'cal-appt-2026-01-04-001'
)
ON CONFLICT (ledger_entry_id) DO UPDATE SET
  amount = EXCLUDED.amount,
  status = EXCLUDED.status,
  updated_at = EXCLUDED.updated_at;

-- ==========================================
-- PART 3: Create Past Payout Entries
-- ==========================================

-- Create 2 past payouts that were completed
INSERT INTO provider_ledger (
  ledger_entry_id,
  provider_id,
  appointment_id,
  amount,
  entry_type,
  status,
  payout_id,
  payout_date,
  created_at,
  updated_at
)
SELECT
  'payout-2025-12-15',
  'demo-provider-001',
  (SELECT id FROM appointments WHERE provider_id = 'demo-provider-001' LIMIT 1),  -- Just need a valid appointment_id
  2890.00,  -- December payout
  'payout',
  'paid_out',
  'PAY-20251215',
  '2025-12-15 09:00:00-05',
  '2025-12-10 09:00:00-05',
  '2025-12-15 09:00:00-05'
WHERE EXISTS (SELECT 1 FROM appointments WHERE provider_id = 'demo-provider-001' LIMIT 1)
ON CONFLICT (ledger_entry_id) DO UPDATE SET
  amount = EXCLUDED.amount,
  status = EXCLUDED.status,
  payout_date = EXCLUDED.payout_date,
  updated_at = EXCLUDED.updated_at;

INSERT INTO provider_ledger (
  ledger_entry_id,
  provider_id,
  appointment_id,
  amount,
  entry_type,
  status,
  payout_id,
  payout_date,
  created_at,
  updated_at
)
SELECT
  'payout-2025-11-15',
  'demo-provider-001',
  (SELECT id FROM appointments WHERE provider_id = 'demo-provider-001' LIMIT 1),
  3240.00,  -- November payout
  'payout',
  'paid_out',
  'PAY-20251115',
  '2025-11-15 09:00:00-05',
  '2025-11-10 09:00:00-05',
  '2025-11-15 09:00:00-05'
WHERE EXISTS (SELECT 1 FROM appointments WHERE provider_id = 'demo-provider-001' LIMIT 1)
ON CONFLICT (ledger_entry_id) DO UPDATE SET
  amount = EXCLUDED.amount,
  status = EXCLUDED.status,
  payout_date = EXCLUDED.payout_date,
  updated_at = EXCLUDED.updated_at;

-- ==========================================
-- PART 4: Create Patient Billing Entries
-- ==========================================

-- Create billing records for patients that match the appointments
INSERT INTO patient_billing (
  billing_id,
  patient_id,
  appointment_id,
  amount,
  copay_amount,
  insurance_provider,
  status,
  paid_at,
  created_at
)
SELECT
  'bill-' || a.appointment_id,
  a.patient_id,
  a.id,
  150.00,  -- Full session amount (base rate)
  a.copay_amount,
  pp.primary_insurance,
  'paid',
  a.ended_at,
  a.created_at
FROM appointments a
INNER JOIN patient_profiles pp ON a.patient_id = pp.patient_id
WHERE a.appointment_id IN (
  'cal-appt-2026-01-30-001', 'cal-appt-2026-01-28-001', 'cal-appt-2026-01-27-001',
  'cal-appt-2026-01-25-001', 'cal-appt-2026-01-24-001', 'cal-appt-2026-01-23-001',
  'cal-appt-2026-01-21-001', 'cal-appt-2026-01-20-001', 'cal-appt-2026-01-18-001',
  'cal-appt-2026-01-17-001', 'cal-appt-2026-01-16-001', 'cal-appt-2026-01-14-001',
  'cal-appt-2026-01-13-001', 'cal-appt-2026-01-11-001', 'cal-appt-2026-01-10-001',
  'cal-appt-2026-01-09-001', 'cal-appt-2026-01-06-001', 'cal-appt-2026-01-04-001'
)
ON CONFLICT (billing_id) DO UPDATE SET
  status = EXCLUDED.status,
  paid_at = EXCLUDED.paid_at;

COMMIT;

-- ==========================================
-- SUMMARY & VERIFICATION
-- ==========================================

SELECT '✅ Demo earnings data seeded successfully!' AS message;
SELECT '';
SELECT 'Appointments Created:' AS metric, COUNT(*) AS count 
FROM appointments 
WHERE appointment_id LIKE 'cal-appt-2026-01-%' 
  AND provider_id = 'demo-provider-001';

SELECT 'Provider Ledger Entries (Sessions):' AS metric, COUNT(*) AS count 
FROM provider_ledger 
WHERE provider_id = 'demo-provider-001' 
  AND entry_type = 'session';

SELECT 'Provider Ledger Entries (Payouts):' AS metric, COUNT(*) AS count 
FROM provider_ledger 
WHERE provider_id = 'demo-provider-001' 
  AND entry_type = 'payout';

SELECT 'Patient Billing Records:' AS metric, COUNT(*) AS count 
FROM patient_billing pb
INNER JOIN appointments a ON pb.appointment_id = a.id
WHERE a.provider_id = 'demo-provider-001'
  AND a.appointment_id LIKE 'cal-appt-2026-01-%';

SELECT '';
SELECT 'Total Session Earnings (Cleared):' AS metric, 
  '$' || SUM(amount)::TEXT AS amount
FROM provider_ledger 
WHERE provider_id = 'demo-provider-001' 
  AND entry_type = 'session'
  AND status = 'cleared';

SELECT 'Total Payouts (Completed):' AS metric,
  '$' || SUM(amount)::TEXT AS amount
FROM provider_ledger 
WHERE provider_id = 'demo-provider-001' 
  AND entry_type = 'payout'
  AND status = 'paid_out';

