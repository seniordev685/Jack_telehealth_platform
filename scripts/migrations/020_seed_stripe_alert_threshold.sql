-- Migration 020: Seed default value for Stripe capture failure rate alert threshold
--
-- Adds the alert_stripe_failure_rate_threshold_pct system setting so it appears
-- in the Admin Settings UI. Default is 5% (alert when >5% of captures fail).

INSERT INTO system_settings (setting_key, setting_value, setting_type, description, updated_at)
VALUES (
  'alert_stripe_failure_rate_threshold_pct',
  '5',
  'number',
  'Stripe capture failure rate threshold (%). Alert triggers when failure rate exceeds this value.',
  NOW()
)
ON CONFLICT (setting_key) DO NOTHING;
