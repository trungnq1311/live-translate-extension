-- Live Translate Database Schema
-- Run this against your Railway PostgreSQL instance

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),  -- NULL for OAuth-only users
    auth0_id VARCHAR(255) UNIQUE,  -- Auth0 subject ID for social logins
    tier VARCHAR(20) NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'pro', 'professional')),
    target_language VARCHAR(10) NOT NULL DEFAULT 'en',  -- ISO 639-1 code
    stripe_customer_id VARCHAR(255),  -- Stripe customer ID
    stripe_subscription_id VARCHAR(255),  -- Active subscription ID
    subscription_ends_at TIMESTAMP WITH TIME ZONE,  -- When current subscription period ends
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Usage tracking (per month)
CREATE TABLE IF NOT EXISTS usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month VARCHAR(7) NOT NULL,  -- Format: YYYY-MM
    minutes_used INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, month)
);

-- Session logs (for analytics and debugging)
CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    minutes INTEGER DEFAULT 0,
    source_language VARCHAR(10),  -- Detected source language
    target_language VARCHAR(10) NOT NULL
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_usage_user_month ON usage(user_id, month);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_users_auth0 ON users(auth0_id);
CREATE INDEX IF NOT EXISTS idx_users_stripe_customer ON users(stripe_customer_id);

