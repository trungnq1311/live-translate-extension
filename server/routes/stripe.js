/**
 * Stripe Routes
 * Handles checkout, portal, and webhook endpoints
 */

import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import * as stripeService from '../services/stripe.js';

const router = express.Router();

/**
 * POST /stripe/create-checkout
 * Create a Stripe Checkout session for subscription upgrade
 */
router.post('/create-checkout', authenticateToken, async (req, res) => {
  try {
    const { tier } = req.body;

    if (!tier || !['pro', 'professional'].includes(tier)) {
      return res.status(400).json({ error: 'Invalid tier. Must be "pro" or "professional"' });
    }

    const session = await stripeService.createCheckoutSession(req.user.id, tier);
    res.json({ url: session.url });
  } catch (error) {
    console.error('[Stripe] Checkout error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /stripe/portal
 * Redirect to Stripe Customer Portal for billing management
 */
router.get('/portal', authenticateToken, async (req, res) => {
  try {
    if (!req.user.stripe_customer_id) {
      return res.status(400).json({ error: 'No billing account found. Please subscribe first.' });
    }

    const session = await stripeService.createPortalSession(req.user.stripe_customer_id);
    res.json({ url: session.url });
  } catch (error) {
    console.error('[Stripe] Portal error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /stripe/webhook
 * Handle Stripe webhook events
 * Note: This endpoint uses raw body parsing, configured in server.js
 */
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const signature = req.headers['stripe-signature'];

    if (!signature) {
      return res.status(400).json({ error: 'Missing stripe-signature header' });
    }

    await stripeService.handleWebhook(req.body, signature);
    res.json({ received: true });
  } catch (error) {
    console.error('[Stripe] Webhook error:', error);
    res.status(400).json({ error: error.message });
  }
});

export default router;
