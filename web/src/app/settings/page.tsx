'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';

const languages = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ru', name: 'Russian' },
  { code: 'zh', name: 'Chinese' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'ar', name: 'Arabic' },
  { code: 'hi', name: 'Hindi' },
  { code: 'vi', name: 'Vietnamese' },
  { code: 'th', name: 'Thai' },
  { code: 'id', name: 'Indonesian' },
];

type ExtensionStatus = 'checking' | 'connected' | 'not-installed';

interface User {
  email?: string;
  target_language?: string;
  tier?: string;
}

export default function Settings() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [saving, setSaving] = useState(false);
  const [extensionStatus, setExtensionStatus] = useState<ExtensionStatus>('checking');
  const [userTier, setUserTier] = useState<string | null>(null);

  useEffect(() => {
    async function fetchUser() {
      try {
        const res = await fetch('/api/user');
        if (res.ok) {
          const data = await res.json();
          if (data.email) {
            setUser(data);
            setTargetLanguage(data.target_language || 'en');
            setUserTier(data.tier);
          }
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
    if (user) {
      checkExtension();
    }
  }, [user]);

  function checkExtension() {
    const extensionId = process.env.NEXT_PUBLIC_EXTENSION_ID;

    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage || !extensionId) {
      setExtensionStatus('not-installed');
      return;
    }

    try {
      chrome.runtime.sendMessage(
        extensionId,
        { type: 'PING' },
        (response) => {
          if (chrome.runtime.lastError || !response) {
            setExtensionStatus('not-installed');
          } else {
            setExtensionStatus('connected');
          }
        }
      );
    } catch {
      setExtensionStatus('not-installed');
    }
  }

  async function syncWithExtension() {
    const extensionId = process.env.NEXT_PUBLIC_EXTENSION_ID;

    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage || !extensionId || !user) {
      return;
    }

    try {
      // Get access token from our API
      const tokenRes = await fetch('/api/token');
      if (!tokenRes.ok) return;

      const { accessToken } = await tokenRes.json();

      chrome.runtime.sendMessage(
        extensionId,
        {
          type: 'AUTH_HANDSHAKE',
          token: accessToken,
          email: user.email,
        },
        (response) => {
          if (response?.success) {
            setExtensionStatus('connected');
          }
        }
      );
    } catch (error) {
      console.error('Failed to sync with extension:', error);
    }
  }

  async function handleLanguageChange(language: string) {
    setTargetLanguage(language);
    setSaving(true);

    try {
      await fetch('/api/user', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLanguage: language }),
      });
    } catch (error) {
      console.error('Failed to save language:', error);
    } finally {
      setSaving(false);
    }
  }

  async function openBillingPortal() {
    try {
      const res = await fetch('/api/stripe/portal');
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || 'Failed to open billing portal');
      }
    } catch (error) {
      console.error('Portal error:', error);
      alert('Failed to open billing portal');
    }
  }

  function handleLogout(e: React.MouseEvent) {
    e.preventDefault();
    const extensionId = process.env.NEXT_PUBLIC_EXTENSION_ID;

    // Notify extension to clear auth
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage && extensionId) {
      try {
        chrome.runtime.sendMessage(extensionId, { type: 'LOGOUT' }, () => {
          // Continue to logout regardless of response
          window.location.href = '/auth/logout';
        });
        // Timeout fallback in case extension doesn't respond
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
              <Link href="/dashboard" className="text-gray-300 hover:text-white transition">
                Dashboard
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

      <main className="max-w-2xl mx-auto px-4 py-12">
        <h1 className="text-3xl font-bold text-white mb-8">Settings</h1>

        {/* Extension Connection */}
        <section className="bg-slate-800 rounded-2xl p-6 border border-white/10 mb-6">
          <h2 className="text-xl font-semibold text-white mb-4">Extension Connection</h2>

          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              {extensionStatus === 'checking' && (
                <>
                  <div className="w-3 h-3 bg-yellow-500 rounded-full animate-pulse" />
                  <span className="text-gray-300">Checking connection...</span>
                </>
              )}
              {extensionStatus === 'connected' && (
                <>
                  <div className="w-3 h-3 bg-green-500 rounded-full" />
                  <span className="text-green-400">Extension connected</span>
                </>
              )}
              {extensionStatus === 'not-installed' && (
                <>
                  <div className="w-3 h-3 bg-red-500 rounded-full" />
                  <span className="text-gray-300">Extension not detected</span>
                </>
              )}
            </div>

            {extensionStatus === 'not-installed' && (
              <a
                href="https://chrome.google.com/webstore"
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-violet-600 text-white rounded-lg text-sm hover:bg-violet-500 transition"
              >
                Install Extension
              </a>
            )}
            {extensionStatus === 'connected' && (
              <button
                onClick={syncWithExtension}
                className="px-4 py-2 bg-white/10 text-white rounded-lg text-sm hover:bg-white/20 transition"
              >
                Re-sync
              </button>
            )}
          </div>
        </section>

        {/* Language Preference */}
        <section className="bg-slate-800 rounded-2xl p-6 border border-white/10 mb-6">
          <h2 className="text-xl font-semibold text-white mb-4">Language Preference</h2>
          <p className="text-gray-400 text-sm mb-4">
            Select your preferred language for translated subtitles
          </p>

          <div className="relative">
            <select
              value={targetLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
              disabled={saving}
              className="w-full px-4 py-3 bg-slate-700 text-white rounded-lg border border-white/10 focus:border-violet-500 focus:ring-1 focus:ring-violet-500 outline-none appearance-none"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
              {saving ? (
                <svg className="animate-spin h-5 w-5 text-violet-500" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              ) : (
                <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              )}
            </div>
          </div>
        </section>

        {/* Billing */}
        <section className="bg-slate-800 rounded-2xl p-6 border border-white/10 mb-6">
          <h2 className="text-xl font-semibold text-white mb-4">Billing & Subscription</h2>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-300">
                Current plan: <span className="font-medium text-white capitalize">{userTier || 'Free'}</span>
              </p>
            </div>

            {userTier && userTier !== 'free' ? (
              <button
                onClick={openBillingPortal}
                className="px-4 py-2 bg-white/10 text-white rounded-lg text-sm hover:bg-white/20 transition"
              >
                Manage Subscription
              </button>
            ) : (
              <Link
                href="/pricing"
                className="px-4 py-2 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white rounded-lg text-sm hover:opacity-90 transition"
              >
                Upgrade Plan
              </Link>
            )}
          </div>
        </section>

        {/* Account */}
        <section className="bg-slate-800 rounded-2xl p-6 border border-white/10">
          <h2 className="text-xl font-semibold text-white mb-4">Account</h2>

          <div className="space-y-4">
            <div>
              <label className="text-sm text-gray-400">Email</label>
              <p className="text-white">{user.email}</p>
            </div>

            <div className="pt-4 border-t border-white/10">
              <a
                href="/auth/logout"
                onClick={handleLogout}
                className="text-red-400 hover:text-red-300 transition"
              >
                Sign out
              </a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
