-- Migration 019: Preserve Stripe payout/dispute event history for admin drill-downs

CREATE TABLE IF NOT EXISTS stripe_payout_events (
  id BIGSERIAL PRIMARY KEY,
  stripe_payout_id TEXT NOT NULL REFERENCES stripe_payouts(stripe_payout_id) ON DELETE CASCADE,
  stripe_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status VARCHAR(30),
  amount DECIMAL(10,2),
  currency VARCHAR(10),
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stripe_payout_id, stripe_event_id)
);

CREATE INDEX IF NOT EXISTS idx_stripe_payout_events_payout_created_at
ON stripe_payout_events(stripe_payout_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stripe_dispute_events (
  id BIGSERIAL PRIMARY KEY,
  stripe_dispute_id TEXT NOT NULL REFERENCES stripe_disputes(stripe_dispute_id) ON DELETE CASCADE,
  stripe_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status VARCHAR(40),
  outcome VARCHAR(40),
  amount DECIMAL(10,2),
  currency VARCHAR(10),
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stripe_dispute_id, stripe_event_id)
);

CREATE INDEX IF NOT EXISTS idx_stripe_dispute_events_dispute_created_at
ON stripe_dispute_events(stripe_dispute_id, created_at DESC);
