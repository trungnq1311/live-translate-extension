/**
 * Tier Configuration
 * Defines subscription tiers and their limits
 */

export const TIERS = {
  free: {
    name: 'Free',
    minutes: 180,        // 3 hours
    priceMonthly: 0,
    stripePriceId: null,
  },
  pro: {
    name: 'Pro',
    minutes: 720,        // 12 hours
    priceMonthly: 499,   // $4.99 in cents
    stripePriceId: process.env.STRIPE_PRO_PRICE_ID,
  },
  professional: {
    name: 'Professional',
    minutes: 3600,       // 60 hours
    priceMonthly: 999,   // $9.99 in cents
    stripePriceId: process.env.STRIPE_PROFESSIONAL_PRICE_ID,
  },
};

/**
 * Get the minute limit for a tier
 * @param {string} tier - The tier name
 * @returns {number} - Minutes allowed per month
 */
export function getTierLimit(tier) {
  return TIERS[tier]?.minutes || TIERS.free.minutes;
}

/**
 * Get tier config by Stripe Price ID
 * @param {string} priceId - Stripe Price ID
 * @returns {object|null} - Tier config or null
 */
export function getTierByPriceId(priceId) {
  for (const [key, config] of Object.entries(TIERS)) {
    if (config.stripePriceId === priceId) {
      return { tier: key, ...config };
    }
  }
  return null;
}
