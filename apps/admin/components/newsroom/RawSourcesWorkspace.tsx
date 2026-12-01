'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/components/Toast';

interface RawFeedItem {
  feedName: string;
  title: string;
  link: string;
  pubDate: string;
  contentSnippet: string;
}

interface RawSourcesWorkspaceProps {
  autoFetchInterval: number;
}

export function RawSourcesWorkspace({ autoFetchInterval }: RawSourcesWorkspaceProps) {
  const [items, setItems] = useState<RawFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rewritingUrl, setRewritingUrl] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [freshnessHours, setFreshnessHours] = useState(6);

  const loadFeeds = useCallback(async (showLoading = true, forceRefresh = true) => {
    if (showLoading) setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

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
        setItems(json.items || []);
        setTotal(typeof json.total === 'number' ? json.total : 0);
        setTotalPages(typeof json.totalPages === 'number' ? json.totalPages : 1);
        setPage(typeof json.page === 'number' ? json.page : page);
        setFreshnessHours(typeof json.freshnessHours === 'number' ? json.freshnessHours : 6);
        if (Array.isArray(json.errors) && json.errors.length > 0) {
          console.warn('Some News Latest feeds could not be refreshed:', json.errors);
        }
      } else {
        console.error('Failed to refresh News Latest feeds:', res.status, res.statusText);
      }
    } catch (err) {
      console.error('Failed to load News Latest feeds:', err);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void loadFeeds(true, false);
  }, [loadFeeds]);

  useEffect(() => {
    if (autoFetchInterval <= 0) return;
    const timer = setInterval(() => {
      void loadFeeds(false, true);
    }, autoFetchInterval * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoFetchInterval, loadFeeds]);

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

  if (loading) {
    return (
      <div className="space-y-3 pt-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-12 text-center text-slate-500 space-y-2 pt-2">
        <p className="text-2xl">📡</p>
        <p className="text-sm font-semibold text-slate-300">No raw stories found from sources</p>
        <button
          type="button"
          onClick={() => loadFeeds()}
          className="mt-4 px-4 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs"
        >
          Refresh Feeds
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex justify-between items-center mb-4">
        <p className="text-xs text-slate-500">
          Latest source dispatches published within {freshnessHours} hours. {total} stories available.
        </p>
        <button
          type="button"
          onClick={() => loadFeeds()}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:brightness-110 cursor-pointer"
        >
          ↻ Refresh List
        </button>
      </div>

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
    </div>
  );
}
