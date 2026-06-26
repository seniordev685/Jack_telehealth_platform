-- Migration 018: Persist Stripe payout/dispute operations for admin visibility

ALTER TABLE patient_billing
ADD COLUMN IF NOT EXISTS stripe_charge_id TEXT,
ADD COLUMN IF NOT EXISTS failure_code TEXT,
ADD COLUMN IF NOT EXISTS failure_message TEXT;

CREATE INDEX IF NOT EXISTS idx_patient_billing_stripe_charge_id
ON patient_billing(stripe_charge_id)
WHERE stripe_charge_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS stripe_payouts (
  id BIGSERIAL PRIMARY KEY,
  stripe_payout_id TEXT UNIQUE NOT NULL,
  provider_id VARCHAR(255) NOT NULL REFERENCES provider_profiles(provider_id) ON DELETE CASCADE,
  ledger_entry_id VARCHAR(100) REFERENCES provider_ledger(ledger_entry_id) ON DELETE SET NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'usd',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  arrival_date TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  failure_code TEXT,
  failure_message TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stripe_payouts_status_check CHECK (
    status IN ('pending', 'in_transit', 'paid', 'failed', 'canceled', 'processing')
  )
);

CREATE INDEX IF NOT EXISTS idx_stripe_payouts_provider_status
ON stripe_payouts(provider_id, status);

CREATE INDEX IF NOT EXISTS idx_stripe_payouts_created_at
ON stripe_payouts(created_at DESC);

CREATE TABLE IF NOT EXISTS stripe_disputes (
  id BIGSERIAL PRIMARY KEY,
  stripe_dispute_id TEXT UNIQUE NOT NULL,
  stripe_charge_id TEXT,
  stripe_payment_intent_id TEXT,
  billing_id VARCHAR(100) REFERENCES patient_billing(billing_id) ON DELETE SET NULL,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  patient_id VARCHAR(255) REFERENCES users(uid) ON DELETE SET NULL,
  provider_id VARCHAR(255) REFERENCES users(uid) ON DELETE SET NULL,
  amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'usd',
  reason TEXT,
  status VARCHAR(40) NOT NULL,
  outcome VARCHAR(40),
  evidence_due_by TIMESTAMPTZ,
  is_charge_refundable BOOLEAN NOT NULL DEFAULT FALSE,
  livemode BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_stripe_disputes_status
ON stripe_disputes(status);

CREATE INDEX IF NOT EXISTS idx_stripe_disputes_provider
ON stripe_disputes(provider_id, status);

CREATE INDEX IF NOT EXISTS idx_stripe_disputes_billing
ON stripe_disputes(billing_id);
