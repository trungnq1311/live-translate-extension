import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { query } from '../db/pool.js';
import { getUserUsage } from '../services/usage.js';

const router = express.Router();

/**
 * Register new user with email/password
 * POST /auth/register
 */
router.post('/register', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Check if user exists
        const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
        if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'Email already registered' });
        }

        // Hash password and create user
        const passwordHash = await bcrypt.hash(password, 12);
        const result = await query(
            'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, tier, target_language',
            [email, passwordHash]
        );

        const user = result.rows[0];
        const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN });

        res.status(201).json({
            token,
            user: {
                id: user.id,
                email: user.email,
                tier: user.tier,
                targetLanguage: user.target_language,
            },
        });
    } catch (error) {
        console.error('[Auth] Register error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});

/**
 * Login with email/password
 * POST /auth/login
 */
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }

        // Find user
        const result = await query(
            'SELECT id, email, password_hash, tier, target_language FROM users WHERE email = $1',
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = result.rows[0];

        // Verify password
        if (!user.password_hash) {
            return res.status(401).json({ error: 'Please use social login for this account' });
        }

        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN });

        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                tier: user.tier,
                targetLanguage: user.target_language,
            },
        });
    } catch (error) {
        console.error('[Auth] Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

/**
 * Handle Auth0 callback - create or update user from Auth0 profile
 * POST /auth/auth0
 */
router.post('/auth0', async (req, res) => {
    try {
        const { auth0Id, email } = req.body;

        if (!auth0Id || !email) {
            return res.status(400).json({ error: 'Auth0 ID and email required' });
        }

        // Find or create user
        let result = await query('SELECT id, email, tier, target_language FROM users WHERE auth0_id = $1', [auth0Id]);

        if (result.rows.length === 0) {
            // Check if email exists (link accounts)
            result = await query('SELECT id, email, tier, target_language FROM users WHERE email = $1', [email]);

            if (result.rows.length > 0) {
                // Link Auth0 to existing account
                await query('UPDATE users SET auth0_id = $1 WHERE email = $2', [auth0Id, email]);
            } else {
                // Create new user
                result = await query(
                    'INSERT INTO users (email, auth0_id) VALUES ($1, $2) RETURNING id, email, tier, target_language',
                    [email, auth0Id]
                );
            }
        }

        const user = result.rows[0];
        const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN });

        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                tier: user.tier,
                targetLanguage: user.target_language,
            },
        });
    } catch (error) {
        console.error('[Auth] Auth0 error:', error);
        res.status(500).json({ error: 'Authentication failed' });
    }
});

/**
 * Get current user's usage stats
 * GET /auth/usage
 */
router.get('/usage', async (req, res) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const usage = await getUserUsage(decoded.userId);
        res.json(usage);
    } catch (error) {
        console.error('[Auth] Usage error:', error);
        res.status(401).json({ error: 'Unauthorized' });
    }
});

/**
 * Update user settings
 * PATCH /auth/settings
 */
router.patch('/settings', async (req, res) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const { targetLanguage } = req.body;

        if (targetLanguage) {
            await query('UPDATE users SET target_language = $1, updated_at = NOW() WHERE id = $2', [targetLanguage, decoded.userId]);
        }

        res.json({ success: true });
    } catch (error) {
        console.error('[Auth] Settings error:', error);
        res.status(500).json({ error: 'Failed to update settings' });
    }
});

/**
 * Get current user details
 * GET /auth/me
 */
router.get('/me', async (req, res) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const token = authHeader.split(' ')[1];

        // Try to decode as JWT (legacy or Auth0)
        let userId;
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            userId = decoded.userId;
        } catch {
            // May be Auth0 token - token validation handled by middleware in other routes
            // For /me, we need to handle it here
            return res.status(401).json({ error: 'Invalid token' });
        }

        const result = await query(
            `SELECT id, email, tier, target_language, stripe_customer_id, stripe_subscription_id, created_at
             FROM users WHERE id = $1`,
            [userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = result.rows[0];
        res.json({
            id: user.id,
            email: user.email,
            tier: user.tier,
            target_language: user.target_language,
            stripe_customer_id: user.stripe_customer_id,
            has_subscription: !!user.stripe_subscription_id,
            created_at: user.created_at,
        });
    } catch (error) {
        console.error('[Auth] Me error:', error);
        res.status(500).json({ error: 'Failed to get user' });
    }
});

export default router;

