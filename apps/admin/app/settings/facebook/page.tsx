'use client';

import { useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { DEFAULT_FACEBOOK_HASHTAGS } from '@/lib/social/constants';

interface FacebookFormState {
  page_id: string;
  access_token: string;
  auto_post_enabled: boolean;
  default_hashtags: string;
  include_link_in_post: boolean;
  has_token?: boolean;
  masked_token?: string;
  page_name?: string | null;
  last_tested_at?: string | null;
}

export default function FacebookSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [connectedPage, setConnectedPage] = useState<{
    id?: string;
    name?: string;
    category?: string;
    picture_url?: string;
    followers_count?: number;
  } | null>(null);

  const [tokenMeta, setTokenMeta] = useState<{
    is_never_expiring?: boolean;
    expires_in_hours?: number | null;
    warning?: string;
  } | null>(null);

  const [form, setForm] = useState<FacebookFormState>({
    page_id: '',
    access_token: '',
    auto_post_enabled: false,
    default_hashtags: DEFAULT_FACEBOOK_HASHTAGS,
    include_link_in_post: true,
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
        const res = await fetch('/api/settings/facebook', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        if (res.ok) {
          const json = await res.json();
          if (json.settings) {
            setForm({
              page_id: json.settings.page_id || '',
              access_token: json.settings.masked_token || '',
              auto_post_enabled: Boolean(json.settings.auto_post_enabled),
              default_hashtags: json.settings.default_hashtags || DEFAULT_FACEBOOK_HASHTAGS,
              include_link_in_post: json.settings.include_link_in_post !== false,
              has_token: json.settings.has_token,
              masked_token: json.settings.masked_token,
              page_name: json.settings.page_name,
              last_tested_at: json.settings.last_tested_at,
            });

            if (json.settings.page_name) {
              setConnectedPage({
                name: json.settings.page_name,
              });
            }
          }
        }
      } catch (err: any) {
        toast.error('Failed to load Facebook configuration.');
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [router]);

  const handleTestConnection = async () => {
    const pageIdToTest = form.page_id.trim();
    const tokenToTest = form.access_token.includes('••••') ? '' : form.access_token.trim();

    if (!pageIdToTest) {
      toast.error('Please enter a Facebook Page ID to test.');
      return;
    }

    if (!tokenToTest && !form.has_token) {
      toast.error('Please enter a Page Access Token to test.');
      return;
    }

    try {
      setTesting(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/facebook/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          page_id: pageIdToTest,
          access_token: tokenToTest || undefined,
        }),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        setConnectedPage(json.page);
        setTokenMeta({
          is_never_expiring: json.page.is_never_expiring,
          expires_in_hours: json.page.expires_in_hours,
          warning: json.page.warning,
        });
        setForm((prev) => ({
          ...prev,
          page_name: json.page.name,
          last_tested_at: new Date().toISOString(),
        }));
        if (json.page.is_never_expiring) {
          toast.success(`Connected to "${json.page.name}"! Token NEVER expires (Permanent) ✅`);
        } else if (json.page.warning) {
          toast.warning(json.page.warning);
        } else {
          toast.success(`Successfully connected to Facebook Page "${json.page.name}"!`);
        }
      } else {
        toast.error(json.error || 'Failed to authenticate with Facebook Page API.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Network error while testing Facebook connection.');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!form.page_id.trim()) {
      toast.error('Facebook Page ID is required.');
      return;
    }

    try {
      setSaving(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const payload = {
        page_id: form.page_id.trim(),
        access_token: form.access_token.includes('••••') ? undefined : form.access_token.trim(),
        auto_post_enabled: form.auto_post_enabled,
        default_hashtags: form.default_hashtags.trim(),
        include_link_in_post: form.include_link_in_post,
        page_name: form.page_name,
        last_tested_at: form.last_tested_at,
      };

      const res = await fetch('/api/settings/facebook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        toast.success('Facebook broadcast settings saved successfully.');
        if (json.settings?.masked_token) {
          setForm((prev) => ({
            ...prev,
            access_token: json.settings.masked_token,
            masked_token: json.settings.masked_token,
            has_token: true,
          }));
        }
      } else {
        toast.error(json.error || 'Failed to save Facebook settings.');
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
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-blue-500" />
          <p className="text-xs text-slate-400 font-mono">Loading Facebook integration...</p>
        </div>
      </div>
    );
  }

  const isConfigured = Boolean(form.page_id && form.has_token);

  return (
    <div className="max-w-4xl space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🔵</span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Facebook Page Auto-Publishing (Direction 2)
            </h1>
            <span className="rounded-full bg-blue-50 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-500/30 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 font-mono uppercase">
              Website ➔ Facebook Page
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Automatically publish news articles with featured photos, datelines, and live broadsheet links onto your Facebook Page.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/settings/instagram"
            className="text-xs text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:hover:text-pink-300 flex items-center gap-1 font-semibold transition"
          >
            <span>📸 Instagram Broadcast</span>
          </Link>
          <span className="text-slate-300 dark:text-slate-600">•</span>
          <Link
            href="/articles"
            className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center gap-1 transition"
          >
            <span>← Back to Articles</span>
          </Link>
        </div>
      </div>

      {/* Connection Status Hero Banner */}
      <div className={`rounded-2xl p-5 border transition-all shadow-2xs ${
        isConfigured
          ? 'bg-gradient-to-r from-blue-50/90 via-white to-indigo-50/90 dark:from-blue-950/40 dark:via-slate-900/60 dark:to-indigo-950/30 border-blue-200 dark:border-blue-800/40'
          : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
      }`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/30">
              <svg className="h-6 w-6 fill-current" viewBox="0 0 24 24">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {connectedPage?.name ? `Page: "${connectedPage.name}"` : 'Facebook Page Integration'}
                </h2>
                {isConfigured ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/30">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      CONNECTED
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
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
                    NOT CONFIGURED
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                {form.page_id ? `Page ID: ${form.page_id}` : 'No Page ID specified'}
                {form.last_tested_at && (
                  <span className="text-slate-500 dark:text-slate-400 ml-2">
                    (Verified {new Date(form.last_tested_at).toLocaleDateString()})
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !form.page_id}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold px-3.5 py-1.5 text-xs shadow-2xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <span>{testing ? '⏳' : '⚡'}</span>
              <span>{testing ? 'Verifying with Meta...' : 'Test Connection'}</span>
            </button>
          </div>
        </div>

        {connectedPage && (
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-white dark:bg-slate-900/60 p-2.5 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block font-semibold uppercase tracking-wider">Page Name</span>
              <span className="font-bold text-slate-900 dark:text-white">{connectedPage.name || 'Unknown'}</span>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900/60 p-2.5 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block font-semibold uppercase tracking-wider">Category</span>
              <span className="font-bold text-cyan-700 dark:text-cyan-400">{connectedPage.category || 'News & Media'}</span>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900/60 p-2.5 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block font-semibold uppercase tracking-wider">Followers / Audience</span>
              <span className="font-bold text-blue-700 dark:text-blue-400 font-mono">
                {connectedPage.followers_count !== undefined ? connectedPage.followers_count.toLocaleString() : 'Active'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-5 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>🔑</span>
              <span>Facebook Page Meta Graph Credentials</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Stored safely in encrypted site_settings</span>
          </div>

          {/* Facebook Page ID */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Facebook Page ID <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={form.page_id}
              onChange={(e) => setForm({ ...form, page_id: e.target.value })}
              placeholder="e.g. 109823487123908"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
              required
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Found under your Facebook Page &quot;About&quot; ➔ &quot;Page Transparency&quot; or directly from your Meta Graph API Explorer.
            </p>
          </div>

          {/* Facebook Page Access Token */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Page Access Token (EAAG...) <span className="text-rose-500">*</span>
              </label>
              {form.has_token && (
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                >
                  {showToken ? 'Hide' : 'Change Token'}
                </button>
              )}
            </div>
            <input
              type={showToken || !form.has_token ? 'text' : 'password'}
              value={form.access_token}
              onChange={(e) => setForm({ ...form, access_token: e.target.value })}
              placeholder={form.has_token ? '••••••••••••••••••••••••••••' : 'EAAG... (Page Access Token)'}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
              required={!form.has_token}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Must include <code className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-400 border border-blue-200 dark:border-blue-800/60 px-1 py-0.5 rounded font-mono">pages_manage_posts</code> and <code className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-400 border border-blue-200 dark:border-blue-800/60 px-1 py-0.5 rounded font-mono">pages_read_engagement</code> permissions. For permanent 24/7 auto-posting, use a <strong>Page Access Token</strong> generated from a long-lived user token.
            </p>
          </div>
        </div>

        {/* Broadcast Automation Preferences */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-5 shadow-2xs">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>⚙️</span>
              <span>Publishing Rules &amp; Formatting</span>
            </h3>
          </div>

          {/* Auto-Post Toggle */}
          <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shadow-2xs">
            <div>
              <span className="text-xs font-bold text-slate-900 dark:text-white block">Auto-Publish On Article Release</span>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Automatically post to your Facebook Page whenever an editor clicks <strong>Publish</strong> or when an AI draft is auto-approved.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                checked={form.auto_post_enabled}
                onChange={(e) => setForm({ ...form, auto_post_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {/* Include Link Toggle */}
          <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shadow-2xs">
            <div>
              <span className="text-xs font-bold text-slate-900 dark:text-white block">Include Broadsheet Link in Post</span>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Appends the full canonical link (<code className="bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-800/60 px-1 py-0.5 rounded font-mono">https://www.kjcpl.site/articles/slug</code>) to the bottom of the post for referral traffic.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                checked={form.include_link_in_post}
                onChange={(e) => setForm({ ...form, include_link_in_post: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {/* Default Hashtags */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Default Regional &amp; Topic Hashtags
            </label>
            <textarea
              rows={2}
              value={form.default_hashtags}
              onChange={(e) => setForm({ ...form, default_hashtags: e.target.value })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Appended to each Facebook post automatically.
            </p>
          </div>
        </div>

        {/* Submit Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="submit"
            variant="primary"
            disabled={saving}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Facebook Settings'}
          </Button>
        </div>
      </form>

      {/* Guide Card for Permanent Never-Expiring Token */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/40 p-6 space-y-5 text-xs text-slate-600 dark:text-slate-400 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
            <span>🛡️</span>
            <span>How to Get a Permanent (Never-Expiring) Facebook Page Access Token</span>
          </h4>
          <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold">
            NO EXPIRATION (FOREVER)
          </span>
        </div>

        <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-3.5 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed shadow-2xs">
          <strong>Why did my previous token expire?</strong> By default, Meta&apos;s Graph API Explorer generates short-lived developer tokens that expire in 1 to 2 hours. To prevent expiration errors permanently, follow either Method A or Method B below to obtain a Never-Expiring token.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Method A: Debugger Extension */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 font-bold text-[11px]">
                A
              </span>
              <h5 className="font-bold text-slate-900 dark:text-white text-xs">Method 1: Meta Access Token Debugger (2 mins)</h5>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 pl-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Open <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">Meta Graph API Explorer</a>.
              </li>
              <li>
                Select your Meta App, add permissions: <code className="text-cyan-700 dark:text-cyan-300 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">pages_manage_posts</code>, <code className="text-cyan-700 dark:text-cyan-300 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">pages_read_engagement</code>, <code className="text-cyan-700 dark:text-cyan-300 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">pages_show_list</code>.
              </li>
              <li>
                Under <strong>User or Page</strong>, select <strong>&quot;Get Page Access Token&quot;</strong> ➔ choose your page (<strong>KJCPL news Network</strong>).
              </li>
              <li>
                Click <strong>Generate Access Token</strong> and copy the string.
              </li>
              <li>
                Open <a href="https://developers.facebook.com/tools/debug/accesstoken/" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">Meta Token Debugger</a>, paste the token, and click <strong>Extend Access Token</strong>.
              </li>
              <li>
                Meta will output a permanent token showing <span className="text-emerald-600 dark:text-emerald-400 font-bold font-mono">Expires: Never</span>. Paste it above and click <strong>⚡ Test Connection</strong>!
              </li>
            </ol>
          </div>

          {/* Method B: System User */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-[11px]">
                B
              </span>
              <h5 className="font-bold text-slate-900 dark:text-white text-xs">Method 2: Meta Business System User (Permanent)</h5>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 pl-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Open <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer" className="text-cyan-600 dark:text-cyan-400 underline font-semibold">Business Settings ➔ System Users</a>.
              </li>
              <li>
                Click <strong>Add</strong> ➔ Name it <code className="text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">Newsroom Auto Publisher</code> (Role: Admin).
              </li>
              <li>
                Click <strong>Add Assets</strong> ➔ select <strong>Pages</strong> ➔ check <strong>KJCPL news Network</strong> ➔ turn <strong>Full Control (Manage Page)</strong> ON.
              </li>
              <li>
                Click <strong>Generate Token</strong> ➔ select your App ➔ set Expiration to <span className="text-emerald-600 dark:text-emerald-400 font-bold font-mono">Never</span>.
              </li>
              <li>
                Select permissions <code className="text-cyan-700 dark:text-cyan-300 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">pages_manage_posts</code> and <code className="text-cyan-700 dark:text-cyan-300 bg-slate-100 dark:bg-slate-900 px-1 py-0.5 rounded">pages_read_engagement</code>.
              </li>
              <li>
                Copy the generated token, paste it into the field above, and click <strong>⚡ Test Connection</strong>. It will never expire!
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
