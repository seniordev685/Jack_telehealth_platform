-- ==========================================
-- VERIFICATION SCRIPT: Patient Billing Data
-- ==========================================
-- This script verifies that patient billing data exists
-- and is correctly linked to appointments

SELECT '🔍 Checking Patient Billing Data...' AS status;
SELECT '';

-- Check if demo-patient-001 exists
SELECT 'Demo Patient Exists:' AS metric, 
  COUNT(*) AS count
FROM users
WHERE uid = 'demo-patient-001';

SELECT '';

-- Check appointments for demo-patient-001
SELECT 'Appointments for Patient:' AS metric, 
  COUNT(*) AS count,
  SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
FROM appointments
WHERE patient_id = 'demo-patient-001';

SELECT '';

-- Check patient_billing records for demo-patient-001
SELECT 'Billing Records for Patient:' AS metric,
  COUNT(*) AS count,
  SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
  SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
FROM patient_billing
WHERE patient_id = 'demo-patient-001';

SELECT '';

-- Show all billing records with details
SELECT 'All Billing Records:' AS heading;
SELECT
  pb.billing_id,
  pb.patient_id,
  pb.appointment_id AS appt_id_ref,
  a.appointment_id AS appt_cal_id,
  pb.amount,
  pb.copay_amount,
  pb.status,
  pb.insurance_provider,
  pb.created_at,
  u.display_name AS provider_name
FROM patient_billing pb
LEFT JOIN appointments a ON pb.appointment_id = a.id
LEFT JOIN users u ON a.provider_id = u.uid
WHERE pb.patient_id = 'demo-patient-001'
ORDER BY pb.created_at DESC
LIMIT 10;

SELECT '';

-- Check for missing billing records (appointments without billing)
SELECT 'Appointments WITHOUT Billing Records:' AS heading;
SELECT
  a.appointment_id,
  a.scheduled_at,
  a.status,
  a.copay_amount,
  u.display_name AS provider_name
FROM appointments a
LEFT JOIN patient_billing pb ON a.id = pb.appointment_id AND pb.patient_id = 'demo-patient-001'
LEFT JOIN users u ON a.provider_id = u.uid
WHERE a.patient_id = 'demo-patient-001'
  AND pb.billing_id IS NULL
ORDER BY a.scheduled_at DESC;

SELECT '';
SELECT '✅ Verification complete!' AS status;

