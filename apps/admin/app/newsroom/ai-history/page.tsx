'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import type { AiHistoryEntry, AiHistoryOutcome, AiHistoryTrigger } from '@/lib/newsroom/ai-history-logger';
import { buildAiHistoryExport, type AiHistoryExportFormat } from '@/lib/newsroom/ai-history-export';

interface AiHistoryStats {
  total24h: number;
  published24h: number;
  queuedOrRewritten24h: number;
  skipped24h: number;
  failed24h: number;
  lastCronRunAt: string | null;
  lastCronIst: string | null;
  lastRadarError: string | null;
  autoPublishEnabled: boolean;
  intervalMinutes: number;
}

const EXPORT_FORMATS: { id: AiHistoryExportFormat; label: string; shortLabel: string }[] = [
  { id: 'json', label: 'JSON (.json)', shortLabel: 'JSON' },
  { id: 'csv', label: 'CSV / Excel (.csv)', shortLabel: 'CSV' },
  { id: 'tsv', label: 'TSV (.tsv)', shortLabel: 'TSV' },
  { id: 'txt', label: 'Text Dossier (.txt)', shortLabel: 'TXT' },
  { id: 'md', label: 'Markdown (.md)', shortLabel: 'MD' },
  { id: 'html', label: 'HTML / Print PDF (.html)', shortLabel: 'HTML/PDF' },
  { id: 'doc', label: 'Word Document (.doc)', shortLabel: 'WORD' },
  { id: 'xml', label: 'XML (.xml)', shortLabel: 'XML' },
];

const TRIGGER_LABELS: Record<AiHistoryTrigger, string> = {
  cron_radar: 'Backend Cron Radar',
  cron_auto_publish: 'Backend Auto-Publish',
  auto_approve: 'Auto-Approve Engine',
  live_wire_scan: 'Live Wire Scan',
  famous_person: 'Famous Person AI',
  wire_synthesizer: 'Wire Synthesizer',
  social_ingest: 'Social Ingest AI',
  manual_rewrite: 'Gemini Rewrite',
  ai_queue_action: 'AI Queue Action',
  system: 'System',
};

function getOutcomeBadge(outcome: AiHistoryOutcome): { label: string; className: string } {
  switch (outcome) {
    case 'published':
      return {
        label: 'Published Live',
        className:
          'bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
    case 'auto_approved':
      return {
        label: 'Auto-Approved',
        className:
          'bg-cyan-50 text-cyan-800 border border-cyan-300 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
      };
    case 'queued':
      return {
        label: 'Queued',
        className:
          'bg-sky-50 text-sky-800 border border-sky-300 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
      };
    case 'rewritten':
      return {
        label: 'Gemini Rewritten',
        className:
          'bg-indigo-50 text-indigo-800 border border-indigo-300 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      };
    case 'cron_run':
      return {
        label: 'Cron Run',
        className:
          'bg-teal-50 text-teal-800 border border-teal-300 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
      };
    case 'skipped_duplicate':
      return {
        label: 'Duplicate Blocked',
        className:
          'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
    case 'skipped_fluff':
      return {
        label: 'Skipped Quality / Fluff',
        className:
          'bg-orange-50 text-orange-800 border border-orange-300 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
      };
    case 'quota_reached':
      return {
        label: 'Daily Quota Reached',
        className:
          'bg-yellow-50 text-yellow-800 border border-yellow-300 dark:bg-yellow-500/15 dark:text-yellow-300 dark:border-yellow-500/30',
      };
    case 'source_insufficient':
      return {
        label: 'Source Insufficient',
        className:
          'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
    case 'failed':
      return {
        label: 'Failed',
        className:
          'bg-red-50 text-red-700 border border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
      };
  }
}

function triggerClientFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export default function AiNewsroomHistoryPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<AiHistoryEntry[]>([]);
  const [stats, setStats] = useState<AiHistoryStats>({
    total24h: 0,
    published24h: 0,
    queuedOrRewritten24h: 0,
    skipped24h: 0,
    failed24h: 0,
    lastCronRunAt: null,
    lastCronIst: null,
    lastRadarError: null,
    autoPublishEnabled: false,
    intervalMinutes: 10,
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & Pagination
  const [outcome, setOutcome] = useState<string>('all');
  const [trigger, setTrigger] = useState<string>('all');
  const [range, setRange] = useState<string>('7d');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalFiltered, setTotalFiltered] = useState<number>(0);

  // Single Details Inspector Modal
  const [selectedEntry, setSelectedEntry] = useState<AiHistoryEntry | null>(null);

  const fetchHistory = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        router.push('/login');
        return;
      }

      const params = new URLSearchParams({
        outcome,
        trigger,
        range,
        page: String(page),
        limit: '40',
      });
      if (appliedSearch.trim()) {
        params.set('q', appliedSearch.trim());
      }

      const res = await fetch(`/api/newsroom/ai-history?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || `Request failed (${res.status})`);
      }

      setEntries(Array.isArray(json.entries) ? json.entries : []);
      if (json.stats) setStats(json.stats);
      setTotalPages(Number(json.totalPages) || 1);
      setTotalFiltered(Number(json.totalFiltered) || 0);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load AI Newsroom History.');
    } finally {
      setLoading(false);
    }
  }, [outcome, trigger, range, appliedSearch, page, router]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  async function handleDownloadAll(format: AiHistoryExportFormat) {
    try {
      setExporting(`all-${format}`);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        router.push('/login');
        return;
      }

      const params = new URLSearchParams({
        outcome,
        trigger,
        range,
        download: '1',
        format,
        limit: '1000',
      });
      if (appliedSearch.trim()) {
        params.set('q', appliedSearch.trim());
      }

      const res = await fetch(`/api/newsroom/ai-history?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Export failed (${res.status})`);
      }
      const content = await res.text();
      const built = buildAiHistoryExport([], format, 'kjcpl-ai-newsroom-history');
      triggerClientFileDownload(built.filename, content, built.mimeType);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Export download failed.');
    } finally {
      setExporting(null);
    }
  }

  function handleDownloadSingle(entry: AiHistoryEntry, format: AiHistoryExportFormat) {
    const built = buildAiHistoryExport(entry, format, `kjcpl-ai-event-${entry.id}`);
    triggerClientFileDownload(built.filename, built.content, built.mimeType);
  }

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              AI Newsroom History
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Persistent Backend Log
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
            Every action performed by Gemini AI and background Render cron workers — even while your PC is shut down — is permanently stored with timestamps (IST), story highlights, failures, duplicate blocks, and single-item downloadable records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/articles">
            <Button variant="secondary" size="sm">
              Newsroom Desk
            </Button>
          </Link>
          <Button variant="primary" size="sm" onClick={fetchHistory} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh Logs'}
          </Button>
        </div>
      </div>

      {/* Persistent Backend Status Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
            Unattended Backend / PC-Off Activity Status
          </div>
          <div className="text-sm text-slate-700 dark:text-slate-200">
            Last backend cron run:{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {stats.lastCronIst ||
                (stats.lastCronRunAt
                  ? new Date(stats.lastCronRunAt).toLocaleString()
                  : 'Waiting for first logged run after deploy')}
            </span>
            {' · '}Auto-Approve:{' '}
            <span
              className={
                stats.autoPublishEnabled
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-amber-700 dark:text-amber-300 font-semibold'
              }
            >
              {stats.autoPublishEnabled ? `ON (every ${stats.intervalMinutes} mins)` : 'OFF'}
            </span>
          </div>
          {stats.lastRadarError && (
            <div className="text-xs font-medium text-red-700 dark:text-red-400">
              Last Radar Error: {stats.lastRadarError}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
            Download filtered ({totalFiltered}):
          </span>
          {EXPORT_FORMATS.map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => handleDownloadAll(fmt.id)}
              disabled={exporting !== null}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors disabled:opacity-50"
            >
              {exporting === `all-${fmt.id}` ? '...' : fmt.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Events (24h)
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{stats.total24h}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Published Live (24h)
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {stats.published24h}
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-950/30 p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
            AI Rewritten / Queued
          </div>
          <div className="mt-1 text-2xl font-bold text-sky-700 dark:text-sky-400">
            {stats.queuedOrRewritten24h}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            Skipped (Dup/Fluff/Quota)
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-400">{stats.skipped24h}</div>
        </div>
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 p-4 shadow-sm col-span-2 lg:col-span-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-300">
            Failures / Errors (24h)
          </div>
          <div className="mt-1 text-2xl font-bold text-red-700 dark:text-red-400">{stats.failed24h}</div>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setAppliedSearch(searchInput);
        }}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
      >
        <select
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
        >
          <option value="all">All Outcomes</option>
          <option value="published">Published Live</option>
          <option value="success">Success / Cron / Queued</option>
          <option value="skipped">Skipped (Duplicate / Fluff / Quota)</option>
          <option value="failed">Failures & Errors Only</option>
        </select>

        <select
          value={trigger}
          onChange={(e) => {
            setTrigger(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
        >
          <option value="all">All Sources / Workers</option>
          <option value="cron_radar">Backend Cron Radar</option>
          <option value="cron_auto_publish">Backend Auto-Publish</option>
          <option value="auto_approve">Auto-Approve Engine</option>
          <option value="live_wire_scan">Live Wire Scan</option>
          <option value="famous_person">Famous Person AI</option>
          <option value="wire_synthesizer">Wire Synthesizer</option>
          <option value="social_ingest">Social Ingest AI</option>
          <option value="manual_rewrite">Gemini Rewrite</option>
          <option value="ai_queue_action">AI Queue Action</option>
        </select>

        <select
          value={range}
          onChange={(e) => {
            setRange(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
        >
          <option value="24h">Last 24 Hours</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="all">All Stored History</option>
        </select>

        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search headline, source, error, model..."
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
        />

        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" size="sm" className="flex-1">
            Apply Filters
          </Button>
          {(outcome !== 'all' || trigger !== 'all' || range !== '7d' || appliedSearch) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setOutcome('all');
                setTrigger('all');
                setRange('7d');
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </form>

      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* History Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">Time (IST) & Worker</th>
                <th className="py-3 px-4">Headline / Action Summary</th>
                <th className="py-3 px-4">Highlights & Failure Notes</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4 text-right">Details & Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Loading AI Newsroom History...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No AI Newsroom History entries match the selected filters yet. Every upcoming Gemini rewrite, cron run, auto-approval, duplicate block, publish, and error will appear here automatically.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const badge = getOutcomeBadge(entry.outcome);
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs">
                          {entry.istTime}
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-sky-50 border border-sky-200 dark:bg-sky-500/15 dark:border-sky-500/30 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          {TRIGGER_LABELS[entry.triggerSource] || entry.triggerSource}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          #{entry.id} · {entry.actorLabel}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-semibold text-slate-900 dark:text-white line-clamp-2">
                          {entry.headline || entry.summary}
                        </div>
                        {entry.headline && (
                          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {entry.summary}
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {entry.sourceName && (
                            <span className="rounded bg-slate-100 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 px-1.5 py-0.5 font-medium text-slate-700 dark:text-slate-200">
                              {entry.sourceName}
                            </span>
                          )}
                          {entry.category && (
                            <span className="rounded bg-slate-100 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 px-1.5 py-0.5 font-medium text-slate-700 dark:text-slate-200">
                              {entry.category}
                            </span>
                          )}
                          {entry.district && (
                            <span className="rounded bg-slate-100 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 px-1.5 py-0.5 font-medium text-slate-700 dark:text-slate-200 capitalize">
                              {entry.district}
                            </span>
                          )}
                          {entry.model && (
                            <span className="rounded bg-indigo-50 border border-indigo-200 dark:bg-indigo-500/15 dark:border-indigo-500/30 px-1.5 py-0.5 font-medium text-indigo-700 dark:text-indigo-300">
                              {entry.model}
                              {entry.durationMs !== null ? ` · ${entry.durationMs}ms` : ''}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-sm">
                        {entry.error ? (
                          <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-300 line-clamp-3">
                            <strong>Error:</strong> {entry.error}
                          </div>
                        ) : entry.highlights.length > 0 ? (
                          <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                            {entry.highlights.slice(0, 2).map((h, i) => (
                              <li key={i} className="line-clamp-2">
                                • {h}
                              </li>
                            ))}
                          </ul>
                        ) : entry.excerpt ? (
                          <div className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                            {entry.excerpt}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right space-y-1.5">
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedEntry(entry)}
                            className="rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 dark:border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-colors"
                          >
                            Single Details
                          </button>
                        </div>
                        <div className="flex justify-end gap-1 flex-wrap">
                          {(['json', 'csv', 'txt', 'md', 'doc', 'xml'] as AiHistoryExportFormat[]).map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              title={`Download Event #${entry.id} as ${fmt.toUpperCase()}`}
                              onClick={() => handleDownloadSingle(entry, fmt)}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-800 dark:text-slate-200"
                            >
                              {fmt}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              Page {page} of {totalPages} ({totalFiltered} records)
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Single Details Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => setSelectedEntry(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${getOutcomeBadge(selectedEntry.outcome).className}`}
                  >
                    {getOutcomeBadge(selectedEntry.outcome).label}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Event #{selectedEntry.id} · {selectedEntry.istTime}
                  </span>
                </div>
                <h2 className="mt-2 text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  {selectedEntry.headline || selectedEntry.summary}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {selectedEntry.summary}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Close
              </button>
            </div>

            {/* Download This Single Detail Bar */}
            <div className="rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                Download Complete Single Detail (#{selectedEntry.id}):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleDownloadSingle(selectedEntry, fmt.id)}
                    className="rounded-lg border border-sky-300 dark:border-sky-500/40 bg-white hover:bg-sky-100 dark:bg-slate-900 dark:hover:bg-sky-600/30 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:text-sky-200 transition-colors"
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Trigger Worker</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {TRIGGER_LABELS[selectedEntry.triggerSource] || selectedEntry.triggerSource}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Executed By</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {selectedEntry.actorLabel}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">UTC Timestamp</div>
                <div className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                  {selectedEntry.createdAt}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">AI Model & Latency</div>
                <div className="mt-0.5 font-semibold text-indigo-700 dark:text-indigo-300">
                  {selectedEntry.model || 'N/A'}
                  {selectedEntry.durationMs !== null ? ` (${selectedEntry.durationMs} ms)` : ''}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Category / District</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {selectedEntry.category || '—'} / {selectedEntry.district || '—'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-slate-500 dark:text-slate-400">Source Feed</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white break-all">
                  {selectedEntry.sourceName || '—'}
                </div>
                {selectedEntry.sourceUrl && (
                  <a
                    href={selectedEntry.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-sky-700 dark:text-sky-400 hover:underline break-all"
                  >
                    {selectedEntry.sourceUrl}
                  </a>
                )}
              </div>
            </div>

            {selectedEntry.originalHeadline && selectedEntry.originalHeadline !== selectedEntry.headline && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs">
                <div className="font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Original Source Headline
                </div>
                <div className="text-slate-900 dark:text-slate-200">{selectedEntry.originalHeadline}</div>
              </div>
            )}

            {selectedEntry.excerpt && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs">
                <div className="font-semibold text-slate-600 dark:text-slate-400 mb-1">Excerpt / Lead</div>
                <div className="text-slate-900 dark:text-slate-200 leading-relaxed">
                  {selectedEntry.excerpt}
                </div>
              </div>
            )}

            {selectedEntry.highlights.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs">
                <div className="font-semibold text-slate-600 dark:text-slate-400 mb-1.5">Key Highlights</div>
                <ul className="space-y-1 text-slate-800 dark:text-slate-200">
                  {selectedEntry.highlights.map((h, i) => (
                    <li key={i}>• {h}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedEntry.bodyPreview && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs">
                <div className="font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Generated Body Preview
                </div>
                <div className="text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {selectedEntry.bodyPreview}
                </div>
              </div>
            )}

            {(selectedEntry.error || selectedEntry.failures.length > 0) && (
              <div className="rounded-xl border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 p-3.5 text-xs text-red-800 dark:text-red-200 space-y-1.5">
                <div className="font-semibold text-red-700 dark:text-red-300">Failure & Error Trace</div>
                {selectedEntry.error && <div className="break-all">{selectedEntry.error}</div>}
                {selectedEntry.failures.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1">
                    {selectedEntry.failures.map((f, i) => (
                      <li key={i} className="break-all">
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {(selectedEntry.articleId || selectedEntry.draftId) && (
              <div className="flex flex-wrap gap-3 text-xs">
                {selectedEntry.articleId && (
                  <Link
                    href={`/articles/${selectedEntry.articleId}`}
                    className="rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                  >
                    Open Article ({selectedEntry.articleId})
                  </Link>
                )}
                {selectedEntry.draftId && (
                  <Link
                    href="/articles"
                    className="rounded-lg border border-sky-300 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 px-3 py-1.5 font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/20"
                  >
                    Draft ID: {selectedEntry.draftId}
                  </Link>
                )}
              </div>
            )}

            <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white">
                Full Raw Payload & Counts JSON
              </summary>
              <pre className="mt-3 overflow-x-auto text-[11px] text-slate-800 dark:text-slate-300">
                {JSON.stringify(
                  {
                    counts: selectedEntry.counts,
                    rawDetails: selectedEntry.rawDetails,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
