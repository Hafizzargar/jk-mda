'use client';

import { useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { DEFAULT_INSTAGRAM_HASHTAGS } from '@/lib/social/constants';

interface InstagramFormState {
  account_id: string;
  access_token: string;
  auto_post_enabled: boolean;
  default_hashtags: string;
  include_link_in_caption: boolean;
  has_token?: boolean;
  masked_token?: string;
  account_username?: string | null;
  last_tested_at?: string | null;
}

export default function InstagramSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [connectedAccount, setConnectedAccount] = useState<{
    username?: string;
    name?: string;
    profile_picture_url?: string;
    followers_count?: number;
  } | null>(null);

  const [tokenMeta, setTokenMeta] = useState<{
    is_never_expiring?: boolean;
    expires_in_hours?: number | null;
    warning?: string;
  } | null>(null);

  const [form, setForm] = useState<InstagramFormState>({
    account_id: '',
    access_token: '',
    auto_post_enabled: false,
    default_hashtags: DEFAULT_INSTAGRAM_HASHTAGS,
    include_link_in_caption: true,
  });

  useEffect(() => {
    async function loadSettings() {
      try {
        setLoading(true);
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !sessionData.session) {
          router.push('/login');
          return;
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('role_key')
          .eq('id', sessionData.session.user.id)
          .single();

        const role = profile?.role_key || '';
        if (!['owner', 'superadmin', 'admin'].includes(role)) {
          router.push('/');
          return;
        }

        const token = sessionData.session.access_token;
        const res = await fetch('/api/settings/instagram', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        if (res.ok) {
          const json = await res.json();
          if (json.settings) {
            setForm({
              account_id: json.settings.account_id || '',
              access_token: json.settings.masked_token || '',
              auto_post_enabled: Boolean(json.settings.auto_post_enabled),
              default_hashtags: json.settings.default_hashtags || DEFAULT_INSTAGRAM_HASHTAGS,
              include_link_in_caption: json.settings.include_link_in_caption !== false,
              has_token: json.settings.has_token,
              masked_token: json.settings.masked_token,
              account_username: json.settings.account_username,
              last_tested_at: json.settings.last_tested_at,
            });

            if (json.settings.account_username) {
              setConnectedAccount({
                username: json.settings.account_username,
              });
            }
          }
        }
      } catch (err: any) {
        toast.error('Failed to load Instagram configuration.');
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [router]);

  const handleTestConnection = async () => {
    if (!form.account_id.trim()) {
      toast.error('Please enter an Instagram Business Account ID first.');
      return;
    }

    try {
      setTesting(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/instagram/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          account_id: form.account_id.trim(),
          access_token: form.access_token.includes('••••') ? undefined : form.access_token.trim(),
        }),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        setConnectedAccount(json.account);
        setTokenMeta({
          is_never_expiring: json.account?.is_never_expiring,
          expires_in_hours: json.account?.expires_in_hours,
          warning: json.account?.warning,
        });
        setForm((prev) => ({
          ...prev,
          account_username: json.account?.username,
          last_tested_at: new Date().toISOString(),
        }));
        if (json.account?.is_never_expiring) {
          toast.success(`Connected to @${json.account.username}! Token NEVER expires (Permanent) ✅`);
        } else if (json.account?.warning) {
          toast.warning(json.account.warning);
        } else {
          toast.success(json.message || `Connected to Instagram @${json.account?.username}!`);
        }
      } else {
        toast.error(json.error || 'Failed to authenticate with Meta Graph API.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error testing Instagram connection.');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();

    try {
      setSaving(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const payload = {
        account_id: form.account_id.trim(),
        access_token: form.access_token.includes('••••') ? undefined : form.access_token.trim(),
        auto_post_enabled: form.auto_post_enabled,
        default_hashtags: form.default_hashtags.trim(),
        include_link_in_caption: form.include_link_in_caption,
        account_username: form.account_username,
        last_tested_at: form.last_tested_at,
      };

      const res = await fetch('/api/settings/instagram', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        toast.success('Instagram broadcast settings saved successfully.');
        if (json.settings?.masked_token) {
          setForm((prev) => ({
            ...prev,
            access_token: json.settings.masked_token,
            masked_token: json.settings.masked_token,
            has_token: true,
          }));
        }
      } else {
        toast.error(json.error || 'Failed to save Instagram settings.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error saving settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-pink-500" />
          <p className="text-xs text-slate-400 font-mono">Loading Instagram integration...</p>
        </div>
      </div>
    );
  }

  const isConfigured = Boolean(form.account_id && form.has_token);

  return (
    <div className="max-w-4xl space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">📸</span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Instagram Auto-Publishing (Direction 2)
            </h1>
            <span className="rounded-full bg-pink-50 dark:bg-gradient-to-r dark:from-purple-500/20 dark:via-pink-500/20 dark:to-amber-500/20 border border-pink-200 dark:border-pink-500/30 px-2.5 py-0.5 text-[10px] font-bold text-pink-700 dark:text-pink-300 font-mono uppercase">
              Website ➔ Instagram
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Automatically create branded news cards and broadcast published stories directly onto your Instagram feed.
          </p>
        </div>

        <Link
          href="/articles"
          className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center gap-1 transition"
        >
          <span>← Back to Articles</span>
        </Link>
      </div>

      {/* Connection Status Hero Banner */}
      <div className={`rounded-2xl p-5 border transition-all shadow-2xs ${
        isConfigured
          ? 'bg-gradient-to-r from-pink-50/90 via-white to-purple-50/90 dark:from-purple-950/40 dark:via-slate-900/60 dark:to-pink-950/30 border-pink-200 dark:border-pink-800/40'
          : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
      }`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-md shadow-pink-500/20">
              <svg className="h-6 w-6 fill-current" viewBox="0 0 24 24">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.13-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {connectedAccount?.username ? `@${connectedAccount.username}` : form.account_username ? `@${form.account_username}` : 'Instagram Account'}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold font-mono uppercase ${
                  isConfigured
                    ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800/60'
                    : 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-400 border border-amber-300 dark:border-amber-800/60'
                }`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${isConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  {isConfigured ? 'Ready to Publish' : 'Not Connected'}
                </span>
                {tokenMeta?.is_never_expiring && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-500/20 px-2 py-0.5 text-[10px] font-bold text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-500/30">
                    ⚡ NEVER EXPIRES
                  </span>
                )}
                {tokenMeta?.expires_in_hours !== undefined && tokenMeta.expires_in_hours !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
                    ⚠️ EXPIRES IN {tokenMeta.expires_in_hours}H
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {isConfigured
                  ? `Meta Graph API configured • Auto-post is ${form.auto_post_enabled ? 'ACTIVE (Automatic)' : 'PAUSED (Manual Only)'}`
                  : 'Enter your Meta Business credentials below to enable direct Instagram broadcasting.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !form.account_id}
              className="rounded-xl border border-pink-300 dark:border-pink-700/60 bg-white hover:bg-pink-50 dark:bg-pink-950/30 dark:hover:bg-pink-900/40 text-pink-700 dark:text-pink-300 px-3.5 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-2xs"
            >
              <span>{testing ? '⏳' : '🔌'}</span>
              <span>{testing ? 'Testing Token...' : 'Test Connection'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-6 space-y-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>🔑</span> Meta Instagram Graph API Credentials
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Account ID */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Instagram Business Account ID <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                placeholder="e.g. 17841405309211844"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:border-pink-500 focus:outline-none font-mono shadow-2xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Found in Meta Business Suite under your Page Settings ➔ Linked Instagram Account.
              </p>
            </div>

            {/* Access Token */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Meta User / Page Access Token <span className="text-rose-500">*</span>
                </label>
                {form.has_token && (
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="text-[11px] font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:hover:text-pink-300 underline cursor-pointer"
                  >
                    {showToken ? 'Hide' : 'Change Token'}
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showToken ? 'text' : 'password'}
                  value={form.access_token}
                  onChange={(e) => setForm({ ...form, access_token: e.target.value })}
                  placeholder={form.has_token ? form.masked_token : 'EAAG... (Paste long-lived token)'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:border-pink-500 focus:outline-none font-mono pr-10 shadow-2xs"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Requires <code className="bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 px-1 py-0.5 rounded font-mono">instagram_basic</code> and <code className="bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 px-1 py-0.5 rounded font-mono">instagram_content_publish</code> permissions.
              </p>
            </div>
          </div>

          {/* Auto-Post Switch */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>⚡</span> Auto-Publish to Instagram on Article Release
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                When enabled, whenever an article is published on your website (or auto-approved by the newsroom engine), it automatically posts to your Instagram profile.
              </p>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={form.auto_post_enabled}
                onChange={(e) => setForm({ ...form, auto_post_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gradient-to-r peer-checked:from-purple-500 peer-checked:to-pink-500"></div>
            </label>
          </div>

          {/* Caption & Hashtags Customization */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Default Instagram Hashtags
              </label>
              <textarea
                rows={2}
                value={form.default_hashtags}
                onChange={(e) => setForm({ ...form, default_hashtags: e.target.value })}
                placeholder="#JammuKashmir #ChenabValley #PirPanjal #KJCPL"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:border-pink-500 focus:outline-none font-mono shadow-2xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Appended to every Instagram post automatically to maximize discovery in regional searches.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="include_link"
                checked={form.include_link_in_caption}
                onChange={(e) => setForm({ ...form, include_link_in_caption: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-pink-500 h-4 w-4"
              />
              <label htmlFor="include_link" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                Include direct article link in Instagram caption (<code className="bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 px-1 py-0.5 rounded font-mono">https://www.kjcpl.site/articles/...</code>)
              </label>
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={saving}
            isLoading={saving}
            className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 border-none text-white font-bold cursor-pointer shadow-md"
          >
            {saving ? 'Saving...' : 'Save Instagram Settings'}
          </Button>
        </div>
      </form>

      {/* 3-Step Setup Guide Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/30 p-6 space-y-4 text-xs shadow-2xs">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <span>📖</span> How to Connect Your Instagram Account in 3 Easy Steps
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/60 p-4 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-pink-100 dark:bg-pink-500/20 text-pink-700 dark:text-pink-400 font-mono font-bold text-[11px]">
                1
              </span>
              <span className="font-bold text-slate-900 dark:text-white">Switch to Professional</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-[11px]">
              Open the Instagram app on your phone ➔ <strong>Settings</strong> ➔ <strong>Account Type and Tools</strong> ➔ <strong>Switch to Professional / Creator Account</strong> (free).
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/60 p-4 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 font-mono font-bold text-[11px]">
                2
              </span>
              <span className="font-bold text-slate-900 dark:text-white">Link to Facebook Page</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-[11px]">
              Meta requires your Instagram account to be connected to a Facebook Page (e.g. KJCPL News Facebook Page). In Instagram Settings ➔ <strong>Edit Profile</strong> ➔ <strong>Page</strong> ➔ select or create your Facebook Page.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/60 p-4 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-100 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 font-mono font-bold text-[11px]">
                3
              </span>
              <span className="font-bold text-slate-900 dark:text-white">Generate Never-Expiring Token</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-[11px]">
              In <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">Graph API Explorer</a>, select Page ➔ copy token ➔ extend via <a href="https://developers.facebook.com/tools/debug/accesstoken/" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">Token Debugger</a> for <strong className="text-emerald-600 dark:text-emerald-400">Expires: Never</strong> (or generate from <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">System Users</a> with &apos;Never&apos; expiration).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
