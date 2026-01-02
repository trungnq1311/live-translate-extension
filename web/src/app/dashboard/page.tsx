'use client';

import Link from 'next/link';
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

interface Usage {
  minutesUsed: number;
  limit: number;
  tier: string;
}

interface User {
  name?: string;
  email?: string;
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [showUpgradeSuccess, setShowUpgradeSuccess] = useState(false);

  useEffect(() => {
    async function fetchUser() {
      try {
        const res = await fetch('/api/user');
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        }
      } catch (error) {
        console.error('Failed to fetch user:', error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchUser();
  }, []);

  useEffect(() => {
    if (searchParams.get('upgraded') === 'true') {
      setShowUpgradeSuccess(true);
      setTimeout(() => setShowUpgradeSuccess(false), 5000);
    }
  }, [searchParams]);

  useEffect(() => {
    async function fetchUsage() {
      try {
        const res = await fetch('/api/usage');
        if (res.ok) {
          const data = await res.json();
          setUsage(data);
        }
      } catch (error) {
        console.error('Failed to fetch usage:', error);
      }
    }

    if (user) {
      fetchUsage();
    }
  }, [user]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white mb-4">Please log in</h1>
          <a
            href="/auth/login"
            className="px-6 py-3 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white rounded-lg font-medium"
          >
            Log In
          </a>
        </div>
      </div>
    );
  }

  function handleLogout(e: React.MouseEvent) {
    e.preventDefault();
    const extensionId = process.env.NEXT_PUBLIC_EXTENSION_ID;

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage && extensionId) {
      try {
        chrome.runtime.sendMessage(extensionId, { type: 'LOGOUT' }, () => {
          window.location.href = '/auth/logout';
        });
        setTimeout(() => {
          window.location.href = '/auth/logout';
        }, 500);
      } catch {
        window.location.href = '/auth/logout';
      }
    } else {
      window.location.href = '/auth/logout';
    }
  }

  const usagePercentage = usage ? Math.min(100, (usage.minutesUsed / usage.limit) * 100) : 0;
  const tierColors: Record<string, string> = {
    free: 'bg-gray-500',
    pro: 'bg-violet-500',
    professional: 'bg-fuchsia-500',
  };

  return (
    <div className="min-h-screen bg-slate-900">
      {/* Navigation */}
      <nav className="bg-slate-800 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 flex items-center justify-center">
                <span className="text-white font-bold text-sm">👁</span>
              </div>
              <span className="text-white font-semibold text-xl">Iris</span>
            </Link>
            <div className="flex items-center space-x-4">
              <Link href="/settings" className="text-gray-300 hover:text-white transition">
                Settings
              </Link>
              <a
                href="/auth/logout"
                onClick={handleLogout}
                className="text-gray-300 hover:text-white transition"
              >
                Logout
              </a>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-4 py-12">
        {/* Upgrade Success Banner */}
        {showUpgradeSuccess && (
          <div className="mb-8 p-4 bg-green-500/20 border border-green-500/50 rounded-lg text-green-400">
            🎉 Congratulations! Your account has been upgraded successfully.
          </div>
        )}

        {/* Welcome */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-white">
            Welcome back, {user.name || user.email}
          </h1>
          <p className="text-gray-400 mt-2">Manage your translation usage and settings</p>
        </div>

        {/* Usage Card */}
        <div className="bg-slate-800 rounded-2xl p-6 border border-white/10 mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-white">Usage This Month</h2>
            <span className={`px-3 py-1 rounded-full text-white text-sm ${tierColors[usage?.tier || 'free']}`}>
              {usage?.tier?.charAt(0).toUpperCase()}{usage?.tier?.slice(1) || 'Free'}
            </span>
          </div>

          {usage ? (
            <>
              <div className="flex items-end justify-between mb-2">
                <span className="text-4xl font-bold text-white">
                  {Math.floor(usage.minutesUsed / 60)}h {usage.minutesUsed % 60}m
                </span>
                <span className="text-gray-400">
                  of {Math.floor(usage.limit / 60)} hours
                </span>
              </div>
              <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usagePercentage > 90 ? 'bg-red-500' : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'
                  }`}
                  style={{ width: `${usagePercentage}%` }}
                />
              </div>
              {usagePercentage > 80 && (
                <p className="text-amber-400 text-sm mt-3">
                  ⚠️ You&apos;re running low on translation time. Consider upgrading!
                </p>
              )}
            </>
          ) : (
            <div className="h-20 bg-slate-700 rounded animate-pulse" />
          )}
        </div>

        {/* Quick Actions */}
        <div className="grid md:grid-cols-2 gap-6">
          {usage?.tier === 'free' && (
            <Link
              href="/pricing"
              className="p-6 bg-gradient-to-r from-violet-600 to-fuchsia-600 rounded-2xl text-white hover:opacity-90 transition"
            >
              <h3 className="text-xl font-semibold mb-2">Upgrade Your Plan</h3>
              <p className="text-white/80">Get more translation time starting at $4.99/month</p>
            </Link>
          )}

          <a
            href="https://chrome.google.com/webstore"
            target="_blank"
            rel="noopener noreferrer"
            className="p-6 bg-slate-800 rounded-2xl border border-white/10 hover:bg-slate-700 transition"
          >
            <h3 className="text-xl font-semibold text-white mb-2">Get the Extension</h3>
            <p className="text-gray-400">Install Iris on Chrome to start translating</p>
          </a>

          <Link
            href="/settings"
            className="p-6 bg-slate-800 rounded-2xl border border-white/10 hover:bg-slate-700 transition"
          >
            <h3 className="text-xl font-semibold text-white mb-2">Settings</h3>
            <p className="text-gray-400">Manage your language preferences and account</p>
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}
