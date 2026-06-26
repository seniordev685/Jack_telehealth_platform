-- Payment Methods Table
-- Stores payment method metadata (last4, type, expiry) for patients
-- Full card numbers should NEVER be stored - use Stripe Payment Methods API in production

CREATE TABLE IF NOT EXISTS "patient_payment_methods" (
  "id" SERIAL PRIMARY KEY,
  "payment_method_id" VARCHAR(100) UNIQUE NOT NULL,
  "patient_id" VARCHAR(255) NOT NULL,
  "card_type" VARCHAR(50) NOT NULL, -- 'Visa', 'Mastercard', 'American Express', 'Discover'
  "last4" VARCHAR(4) NOT NULL,
  "expiry_month" INTEGER NOT NULL CHECK (expiry_month >= 1 AND expiry_month <= 12),
  "expiry_year" INTEGER NOT NULL CHECK (expiry_year >= 2024),
  "cardholder_name" VARCHAR(200),
  "is_default" BOOLEAN DEFAULT false,
  "stripe_payment_method_id" VARCHAR(255), -- Stripe Payment Method ID (if using Stripe)
  "created_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" TIMESTAMP DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY ("patient_id") REFERENCES "users"("uid") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_payment_methods_patient" ON "patient_payment_methods" ("patient_id");
CREATE INDEX IF NOT EXISTS "idx_payment_methods_default" ON "patient_payment_methods" ("patient_id", "is_default") WHERE "is_default" = true;

