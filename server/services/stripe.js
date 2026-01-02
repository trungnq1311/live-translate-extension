/**
 * Stripe Service
 * Handles Stripe checkout, portal, and webhook processing
 */

import Stripe from 'stripe';
import pool from '../db/pool.js';
import { TIERS, getTierByPriceId } from '../config/tiers.js';

// Lazy-load Stripe client to avoid crash when env var not set during build
let _stripe = null;
function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set');
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

/**
 * Create a Stripe Checkout session for subscription upgrade
 * @param {string} userId - User UUID
 * @param {string} tier - Target tier (pro or professional)
 * @returns {Promise<Stripe.Checkout.Session>}
 */
export async function createCheckoutSession(userId, tier) {
  const tierConfig = TIERS[tier];
  if (!tierConfig?.stripePriceId) {
    throw new Error(`Invalid tier: ${tier}`);
  }

  // Get or create Stripe customer
  const userResult = await pool.query(
    'SELECT email, stripe_customer_id FROM users WHERE id = $1',
    [userId]
  );

  if (userResult.rows.length === 0) {
    throw new Error('User not found');
  }

  const user = userResult.rows[0];

  let customerId = user.stripe_customer_id;
  if (!customerId) {
    const customer = await getStripe().customers.create({
      email: user.email,
      metadata: { userId },
    });
    customerId = customer.id;

    await pool.query(
      'UPDATE users SET stripe_customer_id = $1, updated_at = NOW() WHERE id = $2',
      [customerId, userId]
    );
  }

  const session = await getStripe().checkout.sessions.create({
    customer: customerId,
    payment_method_types: ['card'],
    line_items: [{
      price: tierConfig.stripePriceId,
      quantity: 1,
    }],
    mode: 'subscription',
    success_url: `${process.env.DASHBOARD_URL}/dashboard?upgraded=true`,
    cancel_url: `${process.env.DASHBOARD_URL}/pricing`,
    metadata: { userId, tier },
    subscription_data: {
      metadata: { userId, tier },
    },
  });

  return session;
}

/**
 * Create a Stripe Customer Portal session for billing management
 * @param {string} stripeCustomerId - Stripe customer ID
 * @returns {Promise<Stripe.BillingPortal.Session>}
 */
export async function createPortalSession(stripeCustomerId) {
  if (!stripeCustomerId) {
    throw new Error('No Stripe customer ID');
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${process.env.DASHBOARD_URL}/settings`,
  });

  return session;
}

/**
 * Handle Stripe webhook events
 * @param {Buffer} payload - Raw request body
 * @param {string} signature - Stripe signature header
 */
export async function handleWebhook(payload, signature) {
  let event;

  try {
    event = getStripe().webhooks.constructEvent(
      payload,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('[Stripe] Webhook signature verification failed:', err.message);
    throw new Error(`Webhook signature verification failed: ${err.message}`);
  }

  console.log(`[Stripe] Received event: ${event.type}`);

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const { userId, tier } = session.metadata;

      if (!userId || !tier) {
        console.error('[Stripe] Missing metadata in checkout session');
        break;
      }

      await pool.query(
        `UPDATE users
         SET tier = $1, stripe_subscription_id = $2, updated_at = NOW()
         WHERE id = $3`,
        [tier, session.subscription, userId]
      );

      console.log(`[Stripe] User ${userId} upgraded to ${tier}`);
      break;
    }

    case 'customer.subscription.updated': {
      const subscription = event.data.object;
      const priceId = subscription.items.data[0]?.price?.id;

      if (priceId) {
        const tierInfo = getTierByPriceId(priceId);
        if (tierInfo) {
          await pool.query(
            `UPDATE users
             SET tier = $1, subscription_ends_at = to_timestamp($2), updated_at = NOW()
             WHERE stripe_subscription_id = $3`,
            [tierInfo.tier, subscription.current_period_end, subscription.id]
          );
          console.log(`[Stripe] Subscription ${subscription.id} updated to ${tierInfo.tier}`);
        }
      }
      break;
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object;

      await pool.query(
        `UPDATE users
         SET tier = 'free', stripe_subscription_id = NULL, subscription_ends_at = NULL, updated_at = NOW()
         WHERE stripe_subscription_id = $1`,
        [subscription.id]
      );

      console.log(`[Stripe] Subscription ${subscription.id} cancelled, user reverted to free`);
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object;
      console.warn(`[Stripe] Payment failed for customer ${invoice.customer}`);
      // TODO: Send email notification to user
      break;
    }

    default:
      console.log(`[Stripe] Unhandled event type: ${event.type}`);
  }
}
