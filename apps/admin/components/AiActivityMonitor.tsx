'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

interface AiStatusPayload {
  state: 'working' | 'resting' | 'auto_idle' | 'manual';
  autoApproveEnabled: boolean;
  geminiCooldown: {
    inCooldown: boolean;
    remainingMinutes: number;
    reason: string | null;
  };
  lastRunAt: string | null;
  counts: {
    pending: number;
    ready: number;
  };
  currentNews: { id: string; title: string; status: string; district: string | null; autoApproved: boolean } | null;
  nextNews: { id: string; title: string; status: string; district: string | null } | null;
  lastCompleted: { id: string; title: string; by: string | null } | null;
}

export function AiActivityMonitor() {
  const [status, setStatus] = useState<AiStatusPayload | null>(null);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchStatus = useCallback(async (manual = false) => {
    try {
      if (manual) setRefreshing(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-status', {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) setStatus(json);
      }
    } catch {
      // silent non-blocking status monitor
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    const handleApprovalChange = () => {
      void fetchStatus();
    };
    window.addEventListener('newsroom:auto-approval-changed', handleApprovalChange);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void fetchStatus();
      }
    }, 45_000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('newsroom:auto-approval-changed', handleApprovalChange);
    };
  }, [fetchStatus]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!status) return null;

  const dotColor =
    status.state === 'working'
      ? 'bg-cyan-400 animate-ping'
      : status.state === 'resting'
      ? 'bg-amber-400 animate-pulse'
      : status.state === 'auto_idle'
      ? 'bg-emerald-400 animate-pulse'
      : 'bg-slate-400';

  const solidDotColor =
    status.state === 'working'
      ? 'bg-cyan-500'
      : status.state === 'resting'
      ? 'bg-amber-500'
      : status.state === 'auto_idle'
      ? 'bg-emerald-500'
      : 'bg-slate-500';

  const statusLabel =
    status.state === 'working'
      ? 'AI Working'
      : status.state === 'resting'
      ? `Resting (${status.geminiCooldown.remainingMinutes}m)`
      : status.state === 'auto_idle'
      ? 'Auto-Approve ON'
      : 'Manual / Stopped';

  const tickerText = status.currentNews?.title
    ? status.currentNews.title
    : status.lastCompleted?.title
    ? `Done: ${status.lastCompleted.title}`
    : 'Queue clear';

  return (
    <div ref={containerRef} className="relative hidden lg:flex items-center flex-1 max-w-md mx-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 hover:border-cyan-500/60 px-3 py-1.5 text-left transition shadow-2xs cursor-pointer min-w-0"
        title="Click to inspect what AI is doing now and up next"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${dotColor}`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${solidDotColor}`} />
        </span>

        <span
          className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
            status.state === 'working'
              ? 'text-cyan-600 dark:text-cyan-400'
              : status.state === 'resting'
              ? 'text-amber-600 dark:text-amber-400'
              : status.state === 'auto_idle'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {statusLabel}
        </span>

        <span className="text-slate-300 dark:text-slate-700 text-xs shrink-0">|</span>

        <span className="text-[11px] text-slate-700 dark:text-slate-300 truncate flex-1">
          {tickerText}
        </span>

        <span className="text-[10px] font-mono text-slate-400 shrink-0">
          {status.counts.pending}P · {status.counts.ready}R
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 w-96 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 z-50 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${solidDotColor}`} />
              <span className="font-bold text-slate-900 dark:text-white text-xs">
                AI Newsroom Live Monitor
              </span>
            </div>
            <button
              type="button"
              onClick={() => fetchStatus(true)}
              disabled={refreshing}
              className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer disabled:opacity-50"
            >
              {refreshing ? 'Refreshing...' : '↻ Refresh'}
            </button>
          </div>

          {/* Current State */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Current Status:</span>
              <span className="font-bold text-slate-900 dark:text-white">{statusLabel}</span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Queue:</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {status.counts.pending} Pending · {status.counts.ready} Ready
              </span>
            </div>
            {status.lastRunAt && (
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Last Cron Cycle:</span>
                <span className="text-slate-600 dark:text-slate-300">
                  {new Date(status.lastRunAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}
          </div>

          {/* Working On / Current Story */}
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              {status.state === 'working' ? '⚡ Currently Processing' : '📌 Current in Queue'}
            </p>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-2">
              {status.currentNews ? status.currentNews.title : 'No pending or ready stories waiting.'}
            </p>
          </div>

          {/* Up Next */}
          {status.nextNews && (
            <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                ⏭️ Up Next
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                {status.nextNews.title}
              </p>
            </div>
          )}

          {/* Last Completed */}
          {status.lastCompleted && (
            <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                ✓ Last Completed
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                {status.lastCompleted.title}
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <Link
              href={status.currentNews
                ? `/newsroom/ai-drafts?tab=${status.currentNews.autoApproved ? 'auto_approving' : 'pending'}&q=${encodeURIComponent(status.currentNews.title)}`
                : '/newsroom/ai-drafts?tab=pending'}
              onClick={() => setOpen(false)}
              className="rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold px-3 py-1.5 text-[11px] transition"
            >
              Open Rewrite News →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
