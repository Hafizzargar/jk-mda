'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/components/Toast';

/**
 * News Latest Workspace (Stage 1 of Newsroom Pipeline):
 * Displays all raw RSS stories from configured sources within the last N hours from now.
 * Flow: News Latest (raw sources) -> Gemini AI Rewrite -> Rewrite News (Gemini Done)
 * -> Auto-approving (when Auto-approve is ON) -> AI History -> Published & Stories (live).
 */
interface RawFeedItem {
  feedName: string;
  title: string;
  link: string;
  pubDate: string;
  contentSnippet: string;
}

interface RawSourcesWorkspaceProps {
  autoFetchInterval: number;
  onScanLiveWires?: () => Promise<void>;
  scanningWires?: boolean;
}

export function RawSourcesWorkspace({
  autoFetchInterval,
  onScanLiveWires,
  scanningWires = false,
}: RawSourcesWorkspaceProps) {
  const [items, setItems] = useState<RawFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedWarnings, setFeedWarnings] = useState<string[]>([]);
  const [rewritingUrl, setRewritingUrl] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [freshnessHours, setFreshnessHours] = useState(6);
  const [freshnessInput, setFreshnessInput] = useState('6');
  const [freshnessDirty, setFreshnessDirty] = useState(false);
  const [savingFreshness, setSavingFreshness] = useState(false);
  const freshnessDirtyRef = useRef(false);

  const loadFeeds = useCallback(async (showLoading = true, forceRefresh = true) => {
    if (showLoading) setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setLoadError('Your session expired. Sign in again to load News Latest.');
        return;
      }

      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      if (forceRefresh) params.set('refresh', '1');

      const res = await fetch(`/api/newsroom/raw-feeds?${params.toString()}`, {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      if (res.ok) {
        const json = await res.json();
        setLoadError(null);
        setFeedWarnings(Array.isArray(json.errors)
          ? json.errors
              .filter((warning: unknown): warning is string => typeof warning === 'string')
              .map((warning: string) => warning.slice(0, 200))
          : []);
        setItems(json.items || []);
        setTotal(typeof json.total === 'number' ? json.total : 0);
        setTotalPages(typeof json.totalPages === 'number' ? json.totalPages : 1);
        setPage(typeof json.page === 'number' ? json.page : page);
        const savedFreshness = typeof json.freshnessHours === 'number' ? json.freshnessHours : 6;
        setFreshnessHours(savedFreshness);
        if (!freshnessDirtyRef.current) setFreshnessInput(String(savedFreshness));
        if (Array.isArray(json.errors) && json.errors.length > 0) {
          console.warn('Some News Latest feeds could not be refreshed:', json.errors);
        }
      } else {
        const json = await res.json().catch(() => ({}));
        const message = typeof json.error === 'string'
          ? json.error
          : `Could not load News Latest feeds (HTTP ${res.status}).`;
        setLoadError(message);
        console.error('Failed to refresh News Latest feeds:', res.status, message);
      }
    } catch (err) {
      console.error('Failed to load News Latest feeds:', err);
      setLoadError(err instanceof Error ? err.message : 'Could not load News Latest feeds.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void loadFeeds(true, false);
  }, [loadFeeds]);

  useEffect(() => {
    const handleRawFeedsUpdated = () => {
      void loadFeeds(false, false);
    };
    window.addEventListener('raw-feeds-updated', handleRawFeedsUpdated);
    return () => window.removeEventListener('raw-feeds-updated', handleRawFeedsUpdated);
  }, [loadFeeds]);

  useEffect(() => {
    if (autoFetchInterval <= 0) return;
    const timer = setInterval(() => {
      void loadFeeds(false, true);
    }, autoFetchInterval * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoFetchInterval, loadFeeds]);

  async function saveFreshnessWindow() {
    const hours = Number(freshnessInput);
    if (!Number.isFinite(hours) || hours < 0.08 || hours > 72) {
      toast.error('Choose a freshness window between 0.08 and 72 hours.');
      return;
    }

    setSavingFreshness(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Sign in again to change this setting.');

      const response = await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ freshness_hours: hours }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the News Latest time window.');

      const savedFreshness = Number(result.freshness_hours);
      if (!Number.isFinite(savedFreshness)) throw new Error('The server returned an invalid freshness window.');
      setFreshnessHours(savedFreshness);
      setFreshnessInput(String(savedFreshness));
      freshnessDirtyRef.current = false;
      setFreshnessDirty(false);
      await loadFeeds(false, true);
      toast.success(`News Latest now shows stories from the last ${savedFreshness} ${savedFreshness === 1 ? 'hour' : 'hours'}.`);
    } catch (error) {
      console.error('Failed to save News Latest freshness window:', error);
      toast.error(error instanceof Error ? error.message : 'Could not save the News Latest time window.');
    } finally {
      setSavingFreshness(false);
    }
  }

  async function handleRewriteWithGemini(item: RawFeedItem) {
    setRewritingUrl(item.link);
    const toastId = toast.loading('Gemini is rewriting this story...');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Session expired. Please log in.', { id: toastId });
        return;
      }

      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionData.session.access_token}`,
      };
      const rewriteResponse = await fetch('/api/newsroom/rewrite-all', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: item.title,
          excerpt: item.contentSnippet,
          content: item.contentSnippet || item.title,
          category: 'News',
          preserveSourceLanguage: true,
        }),
      });
      const rewritten = await rewriteResponse.json();
      if (!rewriteResponse.ok) {
        toast.error(rewritten.error || 'Gemini could not rewrite this story.', { id: toastId });
        return;
      }

      const queueResponse = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'queue_rewritten_feed_item',
          sourceName: item.feedName,
          sourceUrl: item.link,
          publishedAt: item.pubDate,
          rawTitle: item.title,
          rawSummary: item.contentSnippet,
          title: rewritten.title,
          summary: rewritten.content || rewritten.excerpt,
          category: rewritten.suggestedCategory,
          district: rewritten.suggestedDistrict,
        }),
      });
      const queued = await queueResponse.json();
      if (!queueResponse.ok) {
        toast.error(queued.error || 'Could not add the rewritten story to Rewrite News.', { id: toastId });
        return;
      }

      if (queued.autoApproved && queued.approvalEmailSent === false) {
        toast.warning(queued.message, { id: toastId });
      } else {
        toast.success(queued.message || 'Gemini rewrite added to Rewrite News.', { id: toastId });
      }
      window.dispatchEvent(new CustomEvent('ai-drafts-updated'));
    } catch (error) {
      console.error('Failed to rewrite feed item with Gemini:', error);
      toast.error('Network error while rewriting this story.', { id: toastId });
    } finally {
      setRewritingUrl(null);
    }
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          Showing source news from the last {freshnessHours} {freshnessHours === 1 ? 'hour' : 'hours'} (from current date/time). {total} stories available.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="news-latest-freshness" className="text-xs font-semibold text-slate-500">
            Show news from last
          </label>
          <input
            id="news-latest-freshness"
            type="number"
            min="1"
            max="72"
            step="1"
            value={freshnessInput}
            onChange={(event) => {
              const nextValue = event.target.value;
              setFreshnessInput(nextValue);
              freshnessDirtyRef.current = nextValue !== String(freshnessHours);
              setFreshnessDirty(freshnessDirtyRef.current);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void saveFreshnessWindow();
            }}
            aria-label="How many hours old news to show from now"
            className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <span className="text-xs text-slate-500">hours</span>
          <button
            type="button"
            onClick={() => void saveFreshnessWindow()}
            disabled={!freshnessDirty || savingFreshness}
            className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {savingFreshness ? 'Saving...' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={() => void loadFeeds()}
            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:brightness-110 cursor-pointer"
          >
            ↻ Refresh List
          </button>
          {onScanLiveWires && (
            <button
              type="button"
              disabled={scanningWires}
              onClick={async () => {
                await onScanLiveWires();
                await loadFeeds(false, false);
              }}
              title="Run Gemini AI on fresh News Latest stories and move them into Rewrite News (Gemini Done) or Auto-approving"
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {scanningWires ? '📡 Running AI Rewrite...' : '📡 Scan Live Wires Now'}
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          News Latest could not refresh: {loadError}
        </p>
      )}
      {feedWarnings.length > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Some RSS sources did not respond: {feedWarnings.join(' · ')}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-12 text-center text-slate-500 space-y-2">
          <p className="text-2xl">📡</p>
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            No source stories found in the last {freshnessHours} {freshnessHours === 1 ? 'hour' : 'hours'}
          </p>
          <p className="text-xs">
            Increase the hours above (e.g. 10 or 24 hours) or click Refresh List.
          </p>
        </div>
      ) : (
        <>
          {items.map((item, idx) => (
        <article
          key={item.link || idx}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 transition hover:border-cyan-500/50 hover:shadow-md"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400">
                  {item.feedName}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {item.pubDate ? new Date(item.pubDate).toLocaleString() : 'Recent'}
                </span>
              </div>
              <h3 className="text-sm font-bold leading-snug text-slate-900 dark:text-slate-100">
                <a href={item.link} target="_blank" rel="noopener noreferrer" className="hover:text-cyan-600">
                  {item.title}
                </a>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {item.contentSnippet}
              </p>
            </div>
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => handleRewriteWithGemini(item)}
                disabled={rewritingUrl === item.link}
                className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {rewritingUrl === item.link ? 'Rewriting...' : '✨ Rewrite with Gemini'}
              </button>
            </div>
          </div>
        </article>
          ))}

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <label htmlFor="news-latest-page-size">Show</label>
          <select
            id="news-latest-page-size"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          >
            {[10, 20, 30, 50].map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <span>
            Showing {Math.min((page - 1) * pageSize + 1, total)}–{Math.min(page * pageSize, total)} of {total}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900"
          >
            Previous
          </button>
          <span>Page {page} of {totalPages}</span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900"
          >
            Next
          </button>
        </div>
          </div>
        </>
      )}
    </div>
  );
}
