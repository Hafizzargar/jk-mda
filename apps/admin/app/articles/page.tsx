'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { requiresMfa } from '@/lib/mfa';
import { toast } from '@/components/Toast';
import { AiDraftsWorkspace } from '@/components/newsroom/AiDraftsWorkspace';

function ArticlesPageContent() {
  const router = useRouter();
  const [permissions, setPermissions] = useState<string[]>([]);
  const [authStatus, setAuthStatus] = useState('Loading workspace...');
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [autoPostSettings, setAutoPostSettings] = useState({
    facebook: false,
    instagram: false,
  });
  const [isTogglingAutoPost, setIsTogglingAutoPost] = useState<{ facebook?: boolean; instagram?: boolean }>({});

  const can = (permission: string) => permissions.includes(permission);

  useEffect(() => {
    const AUTH_CACHE_KEY = 'kjcpl_admin_articles_auth_v1';
    try {
      const raw = sessionStorage.getItem(AUTH_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { permissions?: string[]; cachedAt?: number };
        if (Array.isArray(parsed.permissions) && typeof parsed.cachedAt === 'number' && Date.now() - parsed.cachedAt < 120_000) {
          setPermissions(parsed.permissions);
          setIsAuthorized(true);
        }
      }
    } catch {
      // ignore cache errors
    }

    async function checkAuth() {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) {
        sessionStorage.removeItem(AUTH_CACHE_KEY);
        setAuthStatus('Sign in required.');
        setIsAuthorized(false);
        return;
      }

      const [roleResult, permResult] = await Promise.all([
        supabase.rpc('current_user_role'),
        supabase.rpc('current_user_permissions'),
      ]);

      if (roleResult.error || permResult.error) {
        setAuthStatus('Failed to load permissions.');
        setIsAuthorized(false);
        return;
      }

      const userRole = roleResult.data as string | null;
      if (!userRole) {
        setAuthStatus('No role found.');
        setIsAuthorized(false);
        return;
      }

      if (requiresMfa(userRole)) {
        const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel !== 'aal2') {
          router.push(aalData?.nextLevel === 'aal2' ? '/mfa/challenge' : '/mfa/enroll');
          return;
        }
      }

      const nextPermissions = (permResult.data as string[] | null) ?? [];
      setPermissions(nextPermissions);
      setIsAuthorized(true);
      try {
        sessionStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ permissions: nextPermissions, cachedAt: Date.now() }));
      } catch {
        // ignore quota errors
      }

      try {
        const res = await fetch('/api/social/status', {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.autoPost) setAutoPostSettings(json.autoPost);
        }
      } catch {
        // non-fatal
      }
    }
    void checkAuth();
  }, [router]);

  const handleToggleAutoPost = async (platform: 'facebook' | 'instagram') => {
    const nextVal = !autoPostSettings[platform];
    setIsTogglingAutoPost((prev) => ({ ...prev, [platform]: true }));
    const label = platform === 'facebook' ? 'Facebook' : 'Instagram';
    const toastId = toast.loading(`${nextVal ? 'Enabling' : 'Disabling'} auto-post to ${label}...`);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/social/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ platform, autoPost: nextVal }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update auto-post setting.');

      setAutoPostSettings((prev) => ({ ...prev, [platform]: nextVal }));
      toast.success(
        nextVal
          ? `⚡ Auto-post to ${label} is ON! New stories will broadcast automatically.`
          : `⏸️ Auto-post to ${label} is OFF.`,
        { id: toastId }
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    } finally {
      setIsTogglingAutoPost((prev) => ({ ...prev, [platform]: false }));
    }
  };

  if (isAuthorized === false) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-8 text-white">
        <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-200">
          <p className="text-sm uppercase tracking-[0.2em] text-cyan-300">Access required</p>
          <h1 className="mt-4 text-2xl font-bold">{authStatus}</h1>
        </div>
      </main>
    );
  }

  return (
    <div className="p-3 sm:p-5 md:p-6 pb-24 lg:pb-8">
      <div className="mx-auto max-w-7xl">
        {/* Unified Newsroom Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
          <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <span>🤖</span>
            <span>AI Queue &amp; Newsroom History</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* FB Auto-Post Toggle */}
            <div className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-3 shadow-2xs">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white text-[10px] font-bold">
                f
              </span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                FB Auto
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoPostSettings.facebook}
                disabled={isTogglingAutoPost.facebook}
                onClick={() => void handleToggleAutoPost('facebook')}
                className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  autoPostSettings.facebook ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                    autoPostSettings.facebook ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* IG Auto-Post Toggle */}
            <div className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-3 shadow-2xs">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white text-[10px] font-bold">
                📸
              </span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                IG Auto
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoPostSettings.instagram}
                disabled={isTogglingAutoPost.instagram}
                onClick={() => void handleToggleAutoPost('instagram')}
                className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  autoPostSettings.instagram ? 'bg-pink-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                    autoPostSettings.instagram ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {can('article.create') ? (
              <Link
                href="/articles/new"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-slate-950 px-4 text-xs sm:text-sm font-bold shadow-2xs transition-colors shrink-0"
              >
                <span className="text-base leading-none font-bold">+</span>
                <span>New article</span>
              </Link>
            ) : null}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-3 sm:p-5 shadow-2xs">
          <AiDraftsWorkspace defaultTab="approved" />
        </div>
      </div>
    </div>
  );
}

export default function ArticlesPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950 p-8 text-white">
          <div className="flex items-center gap-3">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
            <span className="font-mono text-sm text-slate-400">Loading newsroom AI Queue &amp; History...</span>
          </div>
        </main>
      }
    >
      <ArticlesPageContent />
    </Suspense>
  );
}
