-- Migration: Add Stripe columns and update tier constraint
-- Run this against existing Railway PostgreSQL instance

-- Update tier check constraint for new tiers
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_tier_check;
ALTER TABLE users ADD CONSTRAINT users_tier_check
  CHECK (tier IN ('free', 'pro', 'professional'));

-- Add Stripe columns (if not exist)
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_ends_at TIMESTAMP WITH TIME ZONE;

-- Index for Stripe lookups
CREATE INDEX IF NOT EXISTS idx_users_stripe_customer ON users(stripe_customer_id);

-- Migrate existing 'paid' tier users to 'pro' (if any)
UPDATE users SET tier = 'pro' WHERE tier = 'paid';
