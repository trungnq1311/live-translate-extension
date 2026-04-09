import { query } from '../db/pool.js';

const FREE_TIER_MINUTES = parseInt(process.env.FREE_TIER_MINUTES || '180', 10);

/**
 * Get current month in YYYY-MM format
 * @returns {string}
 */
function getCurrentMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Get user's current usage for the month
 * @param {string} userId - User UUID
 * @returns {Promise<{minutesUsed: number, limit: number, remaining: number}>}
 */
export async function getUserUsage(userId) {
    const month = getCurrentMonth();

    try {
        // Get user tier
        const userResult = await query('SELECT tier FROM users WHERE id = $1', [userId]);
        if (userResult.rows.length === 0) {
            throw new Error('User not found');
        }

        const tier = userResult.rows[0].tier;
        const limit = tier === 'paid' ? Infinity : FREE_TIER_MINUTES;

        // Get current usage
        const usageResult = await query(
            'SELECT minutes_used FROM usage WHERE user_id = $1 AND month = $2',
            [userId, month]
        );

        const minutesUsed = usageResult.rows.length > 0 ? usageResult.rows[0].minutes_used : 0;

        return {
            minutesUsed,
            limit,
            remaining: Math.max(0, limit - minutesUsed),
        };
    } catch (error) {
        console.error('[Usage] Error fetching user usage:', error.message);
        throw error;
    }
}

/**
 * Check if user has remaining quota
 * @param {string} userId - User UUID
 * @returns {Promise<boolean>}
 */
export async function hasQuota(userId) {
    try {
        const usage = await getUserUsage(userId);
        return usage.remaining > 0;
    } catch (error) {
        console.error('[Usage] Error checking quota, denying access:', error.message);
        return false;
    }
}

/**
 * Increment user's usage by specified minutes
 * @param {string} userId - User UUID
 * @param {number} minutes - Minutes to add (default 1)
 * @returns {Promise<{minutesUsed: number, remaining: number}>}
 */
export async function incrementUsage(userId, minutes = 1) {
    const month = getCurrentMonth();

    // Upsert usage record
    const result = await query(`
        INSERT INTO usage (user_id, month, minutes_used, updated_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (user_id, month)
        DO UPDATE SET
            minutes_used = usage.minutes_used + $3,
            updated_at = NOW()
        RETURNING minutes_used
    `, [userId, month, minutes]);

    const minutesUsed = result.rows[0].minutes_used;

    // Get limit for response
    const userResult = await query('SELECT tier FROM users WHERE id = $1', [userId]);
    const tier = userResult.rows[0].tier;
    const limit = tier === 'paid' ? Infinity : FREE_TIER_MINUTES;

    return {
        minutesUsed,
        remaining: Math.max(0, limit - minutesUsed),
    };
}

/**
 * Start a new session and return session ID
 * @param {string} userId - User UUID
 * @param {string} targetLanguage - Target language code
 * @returns {Promise<string>} Session UUID
 */
export async function startSession(userId, targetLanguage) {
    const result = await query(`
        INSERT INTO sessions (user_id, target_language, started_at)
        VALUES ($1, $2, NOW())
        RETURNING id
    `, [userId, targetLanguage]);

    return result.rows[0].id;
}

/**
 * End a session and record duration
 * @param {string} sessionId - Session UUID
 * @param {number} minutes - Total minutes used
 * @param {string} [sourceLanguage] - Detected source language
 */
export async function endSession(sessionId, minutes, sourceLanguage = null) {
    await query(`
        UPDATE sessions
        SET ended_at = NOW(), minutes = $2, source_language = $3
        WHERE id = $1
    `, [sessionId, minutes, sourceLanguage]);
}
