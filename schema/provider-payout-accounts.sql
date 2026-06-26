-- Provider Payout Accounts
-- Stores bank account information for provider payouts
CREATE TABLE provider_payout_accounts (
    id SERIAL PRIMARY KEY,
    provider_id VARCHAR(255) NOT NULL REFERENCES provider_profiles(provider_id) ON DELETE CASCADE,
    bank_name VARCHAR(200) NOT NULL,
    account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('checking', 'savings')),
    last4 VARCHAR(4) NOT NULL,
    routing_number VARCHAR(9), -- Optional, for display purposes only
    is_verified BOOLEAN DEFAULT false,
    is_default BOOLEAN DEFAULT true,
    stripe_bank_account_id VARCHAR(255), -- Stripe bank account ID if using Stripe Connect
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(provider_id, last4, routing_number) -- Prevent duplicate accounts
);

CREATE INDEX idx_payout_accounts_provider ON provider_payout_accounts(provider_id);
CREATE INDEX idx_payout_accounts_default ON provider_payout_accounts(provider_id, is_default) WHERE is_default = true;

