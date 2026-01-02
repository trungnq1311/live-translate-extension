'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';

const tiers = [
  {
    name: 'Free',
    id: 'free',
    price: 0,
    hours: 3,
    features: [
      '3 hours/month',
      '40+ languages',
      'Real-time subtitles',
      'Works on any website',
    ],
    cta: 'Current Plan',
    highlighted: false,
  },
  {
    name: 'Pro',
    id: 'pro',
    price: 4.99,
    hours: 12,
    features: [
      '12 hours/month',
      '40+ languages',
      'Real-time subtitles',
      'Works on any website',
      'Priority support',
    ],
    cta: 'Upgrade to Pro',
    highlighted: true,
  },
  {
    name: 'Professional',
    id: 'professional',
    price: 9.99,
    hours: 60,
    features: [
      '60 hours/month',
      '40+ languages',
      'Real-time subtitles',
      'Works on any website',
      'Priority support',
      'Early access to new features',
    ],
    cta: 'Upgrade to Professional',
    highlighted: false,
  },
];

export default function Pricing() {
  const [user, setUser] = useState<{ email?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingTier, setLoadingTier] = useState<string | null>(null);

  useEffect(() => {
    async function checkUser() {
      try {
        const res = await fetch('/api/user');
        if (res.ok) {
          const data = await res.json();
          if (data.email) setUser(data);
        }
      } catch {
        // Not logged in
      } finally {
        setIsLoading(false);
      }
    }
    checkUser();
  }, []);

  async function handleUpgrade(tier: string) {
    if (!user) {
      window.location.href = '/auth/login';
      return;
    }

    setLoadingTier(tier);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }),
      });

      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || 'Failed to start checkout');
      }
    } catch (error) {
      console.error('Checkout error:', error);
      alert('Failed to start checkout');
    } finally {
      setLoadingTier(null);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 bg-slate-900/80 backdrop-blur-lg border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 flex items-center justify-center">
                <span className="text-white font-bold text-sm">👁</span>
              </div>
              <span className="text-white font-semibold text-xl">Iris</span>
            </Link>
            <div className="flex items-center space-x-4">
              {isLoading ? (
                <div className="w-20 h-10 bg-white/10 rounded-lg animate-pulse" />
              ) : user ? (
                <Link
                  href="/dashboard"
                  className="px-4 py-2 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white rounded-lg font-medium hover:opacity-90 transition"
                >
                  Dashboard
                </Link>
              ) : (
                <a
                  href="/auth/login"
                  className="px-4 py-2 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white rounded-lg font-medium hover:opacity-90 transition"
                >
                  Get Started
                </a>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="pt-32 pb-20 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Simple, Transparent Pricing
            </h1>
            <p className="text-xl text-gray-400">
              Choose the plan that fits your translation needs
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {tiers.map((tier) => (
              <div
                key={tier.id}
                className={`relative rounded-2xl p-8 ${
                  tier.highlighted
                    ? 'bg-gradient-to-b from-violet-600/20 to-fuchsia-600/20 border-2 border-violet-500'
                    : 'bg-white/5 border border-white/10'
                }`}
              >
                {tier.highlighted && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-violet-500 to-fuchsia-500 rounded-full text-white text-sm font-medium">
                    Most Popular
                  </div>
                )}

                <div className="mb-6">
                  <h3 className="text-xl font-semibold text-white">{tier.name}</h3>
                  <div className="mt-2">
                    <span className="text-4xl font-bold text-white">
                      ${tier.price}
                    </span>
                    {tier.price > 0 && (
                      <span className="text-gray-400">/month</span>
                    )}
                  </div>
                  <p className="text-gray-400 mt-2">{tier.hours} hours/month</p>
                </div>

                <ul className="space-y-3 mb-8">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-center text-gray-300">
                      <svg
                        className="w-5 h-5 text-green-400 mr-3 flex-shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      {feature}
                    </li>
                  ))}
                </ul>

                {tier.id === 'free' ? (
                  <button
                    disabled
                    className="w-full py-3 px-4 bg-white/10 text-gray-400 rounded-lg font-medium cursor-not-allowed"
                  >
                    {tier.cta}
                  </button>
                ) : (
                  <button
                    onClick={() => handleUpgrade(tier.id)}
                    disabled={loadingTier === tier.id}
                    className={`w-full py-3 px-4 rounded-lg font-medium transition ${
                      tier.highlighted
                        ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white hover:opacity-90'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    } disabled:opacity-50`}
                  >
                    {loadingTier === tier.id ? (
                      <span className="flex items-center justify-center">
                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Processing...
                      </span>
                    ) : (
                      tier.cta
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-16 text-center">
            <p className="text-gray-400">
              All plans include a 7-day money-back guarantee.{' '}
              <a href="#" className="text-violet-400 hover:underline">
                Questions? Contact us
              </a>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
