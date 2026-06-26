-- Migration 021: Seed default value for admin alert email recipients
--
-- Adds the admin_alert_email_to system setting so it appears
-- in the Admin Settings UI. Default is empty (no email alerts sent until configured).

INSERT INTO system_settings (setting_key, setting_value, setting_type, description, updated_at)
VALUES (
  'admin_alert_email_to',
  '',
  'string',
  'Comma-separated email addresses to receive system alert emails (requires RESEND_API_KEY).',
  NOW()
)
ON CONFLICT (setting_key) DO NOTHING;
