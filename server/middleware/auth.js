/**
 * Authentication Middleware
 * Supports both legacy JWT tokens and Auth0 JWT tokens
 */

import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { query } from '../db/pool.js';

// JWKS client for Auth0 token verification
const client = jwksClient({
  jwksUri: `https://${process.env.AUTH0_DOMAIN}/.well-known/jwks.json`,
  cache: true,
  rateLimit: true,
});

/**
 * Get signing key from Auth0 JWKS
 */
function getAuth0Key(header, callback) {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err);
      return;
    }
    const signingKey = key?.publicKey || key?.rsaPublicKey;
    callback(null, signingKey);
  });
}

/**
 * Verify Auth0 JWT token
 */
function verifyAuth0Token(token) {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      getAuth0Key,
      {
        audience: process.env.AUTH0_AUDIENCE,
        issuer: `https://${process.env.AUTH0_DOMAIN}/`,
        algorithms: ['RS256'],
      },
      (err, decoded) => {
        if (err) reject(err);
        else resolve(decoded);
      }
    );
  });
}

/**
 * Verify legacy JWT token (self-issued)
 */
function verifyLegacyToken(token) {
  return new Promise((resolve, reject) => {
    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
      if (err) reject(err);
      else resolve(decoded);
    });
  });
}

/**
 * Authentication middleware
 * Tries Auth0 verification first, falls back to legacy JWT
 */
export async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }

  let decoded;
  let isAuth0 = false;

  try {
    // Try Auth0 token first (if Auth0 is configured)
    if (process.env.AUTH0_DOMAIN && process.env.AUTH0_AUDIENCE) {
      try {
        decoded = await verifyAuth0Token(token);
        isAuth0 = true;
      } catch (auth0Err) {
        // Not an Auth0 token, try legacy
        decoded = await verifyLegacyToken(token);
      }
    } else {
      // Auth0 not configured, use legacy only
      decoded = await verifyLegacyToken(token);
    }
  } catch (err) {
    console.error('[Auth] Token verification failed:', err.message);
    return res.status(403).json({ error: 'Invalid token' });
  }

  try {
    let user;

    if (isAuth0) {
      // Find user by Auth0 subject ID
      const result = await query(
        `SELECT id, email, tier, target_language, stripe_customer_id, stripe_subscription_id
         FROM users WHERE auth0_id = $1`,
        [decoded.sub]
      );

      if (result.rows.length === 0) {
        // Create user on first Auth0 login
        const email = decoded.email || `${decoded.sub}@auth0.user`;
        const newUser = await query(
          `INSERT INTO users (email, auth0_id)
           VALUES ($1, $2)
           RETURNING id, email, tier, target_language, stripe_customer_id, stripe_subscription_id`,
          [email, decoded.sub]
        );
        user = newUser.rows[0];
        console.log(`[Auth] Created new user from Auth0: ${user.email}`);
      } else {
        user = result.rows[0];
      }
    } else {
      // Legacy token - find by user ID
      const result = await query(
        `SELECT id, email, tier, target_language, stripe_customer_id, stripe_subscription_id
         FROM users WHERE id = $1`,
        [decoded.userId]
      );

      if (result.rows.length === 0) {
        return res.status(403).json({ error: 'User not found' });
      }
      user = result.rows[0];
    }

    req.user = user;
    next();
  } catch (err) {
    console.error('[Auth] Database error:', err);
    return res.status(500).json({ error: 'Authentication error' });
  }
}

/**
 * Optional authentication middleware
 * Attaches user to request if token is valid, but doesn't block
 */
export async function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.split(' ')[1];

  if (!token) {
    return next();
  }

  try {
    const decoded = await verifyLegacyToken(token);
    const result = await query(
      'SELECT id, email, tier, target_language FROM users WHERE id = $1',
      [decoded.userId]
    );
    if (result.rows.length > 0) {
      req.user = result.rows[0];
    }
  } catch (err) {
    // Token invalid, continue without user
  }

  next();
}
