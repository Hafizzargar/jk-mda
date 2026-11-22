'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';

interface AIDraft {
  id: string;
  source_name: string;
  source_url: string;
  source_title: string;
  published_at: string | null;
  summary: string;
  summary_hi: string | null;
  summary_ur: string | null;
  category: string;
  district: string | null;
  tags: string[];
  claims: string[];
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  created_at: string;
}

interface DraftCounts {
  pending: number;
  approved: number;
  rejected: number;
  total: number;
}

export default function AIDraftsApprovalPage() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<AIDraft[]>([]);
  const [counts, setCounts] = useState<DraftCounts>({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [tableReady, setTableReady] = useState(true);
  const [migrationSql, setMigrationSql] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

  // Filters & Search
  const [activeTab, setActiveTab] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  // State per draft: verification checkbox & edit state
  const [checkedClaims, setCheckedClaims] = useState<Record<string, boolean>>({});
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editedTitles, setEditedTitles] = useState<Record<string, string>>({});
  const [editedSummaries, setEditedSummaries] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<Record<string, 'approve' | 'reject' | null>>({});
  const [activeLangTab, setActiveLangTab] = useState<Record<string, 'en' | 'hi' | 'ur'>>({});

  useEffect(() => {
    loadDrafts();
  }, [activeTab]);

  async function loadDrafts() {
    try {
      setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push('/login');
        return;
      }

      const params = new URLSearchParams();
      params.set('status', activeTab);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/newsroom/ai-drafts?${params.toString()}`, {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      const data = await res.json();
      if (data.tableReady === false) {
        setTableReady(false);
        setMigrationSql(data.migrationSql || '');
        setDrafts([]);
        return;
      }

      setTableReady(true);
      setDrafts(data.drafts || []);
      if (data.counts) {
        setCounts(data.counts);
      }
    } catch (err) {
      console.error('Error loading AI drafts:', err);
      toast.error('Failed to load drafts from server.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSync() {
    try {
      setSyncing(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ action: 'sync' }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to trigger news sync.');
      } else {
        toast.success(json.message || 'RSS feeds checked and new drafts generated!');
        loadDrafts();
      }
    } catch (err) {
      toast.error('Sync network request failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleApprove(draft: AIDraft) {
    if (!checkedClaims[draft.id]) {
      toast.error('You must tick the confirmation: "I checked the claims against the source" before approving.');
      return;
    }

    try {
      setActionLoading((prev) => ({ ...prev, [draft.id]: 'approve' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'approve',
          draftId: draft.id,
          verifiedClaimsChecked: true,
          editedTitle: editedTitles[draft.id] || draft.source_title,
          editedSummary: editedSummaries[draft.id] || draft.summary,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to publish story.');
      } else {
        toast.success(`Published successfully: "${json.article?.title || 'Story'}"`);
        setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
        setCounts((c) => ({ ...c, pending: Math.max(0, c.pending - 1), approved: c.approved + 1 }));
      }
    } catch (err) {
      toast.error('Approval request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draft.id]: null }));
    }
  }

  async function handleReject(draftId: string) {
    try {
      setActionLoading((prev) => ({ ...prev, [draftId]: 'reject' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'reject',
          draftId,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to reject draft.');
      } else {
        toast.info('Draft has been rejected.');
        setDrafts((prev) => prev.filter((d) => d.id !== draftId));
        setCounts((c) => ({ ...c, pending: Math.max(0, c.pending - 1), rejected: c.rejected + 1 }));
      }
    } catch (err) {
      toast.error('Reject request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draftId]: null }));
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedSql(true);
    toast.success('SQL snippet copied to clipboard!');
    setTimeout(() => setCopiedSql(false), 3000);
  }

  const filteredDrafts = drafts.filter((d) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      d.source_title.toLowerCase().includes(q) ||
      d.source_name.toLowerCase().includes(q) ||
      d.summary.toLowerCase().includes(q) ||
      (d.tags && d.tags.some((t) => t.toLowerCase().includes(q)))
    );
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 dark:border-slate-800/80 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400 border border-purple-500/20">
              <span className="text-xl">🛰️</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  AI Editorial Dispatches
                </h1>
                <span className="rounded-full bg-purple-100 dark:bg-purple-950/70 border border-purple-300/40 dark:border-purple-800/50 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                  Radar Feed
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Autonomous regional surveillance from Daily Excelsior, Greater Kashmir, Kashmir Observer &amp; official wires awaiting editorial sign-off.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-center">
          <Button
            variant="primary"
            size="md"
            icon={syncing ? '⏳' : '⚡'}
            isLoading={syncing}
            onClick={handleSync}
            className="!rounded-xl font-bold shadow-xs hover:shadow-purple-500/10"
          >
            {syncing ? 'Scanning Feeds...' : 'Fetch Feeds Now'}
          </Button>

          <Button
            variant="secondary"
            size="md"
            icon="🔄"
            onClick={loadDrafts}
            className="!rounded-xl border-slate-200 dark:border-slate-800 dark:bg-slate-900"
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Database Setup Banner (if tableReady is false) */}
      {!tableReady && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/80 p-6 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex items-start gap-4">
            <span className="text-3xl">⚠️</span>
            <div className="flex-1">
              <h3 className="text-base font-extrabold text-amber-900 dark:text-amber-200">
                Step 1: Database Setup Required in Supabase
              </h3>
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                The <code className="rounded bg-amber-200/60 px-1 py-0.5 font-mono text-xs dark:bg-amber-900/60">ai_drafts</code> table has not yet been executed in your Supabase project. Copy the SQL below and run it once in your Supabase SQL Editor.
              </p>

              <div className="relative mt-4">
                <pre className="max-h-56 overflow-y-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100 dark:bg-black">
                  {migrationSql}
                </pre>
                <div className="absolute right-3 top-3">
                  <Button
                    variant="emerald"
                    size="sm"
                    icon={copiedSql ? '✓' : '📋'}
                    onClick={() => copyToClipboard(migrationSql)}
                  >
                    {copiedSql ? 'Copied!' : 'Copy SQL'}
                  </Button>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3">
                <Button variant="primary" size="sm" onClick={loadDrafts}>
                  I Ran It, Check Again
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs & Search Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-slate-900/50 backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'pending'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span>⏳ Pending Review</span>
            <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              activeTab === 'pending' ? 'bg-amber-600/60 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {counts.pending}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('approved')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'approved'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span>✓ Approved</span>
            <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              activeTab === 'approved' ? 'bg-emerald-700/60 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {counts.approved}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rejected')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'rejected'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span>✕ Rejected</span>
            <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              activeTab === 'rejected' ? 'bg-rose-700/60 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {counts.rejected}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'all'
                ? 'bg-slate-800 text-white dark:bg-slate-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span>All Wires</span>
            <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              activeTab === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {counts.total}
            </span>
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-80">
          <span className="absolute left-3 top-2.5 text-xs text-slate-400">🔍</span>
          <input
            type="text"
            placeholder="Search stories, sources, topics..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-hidden dark:border-slate-800 dark:bg-slate-900 dark:text-white transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Main Drafts List */}
      <div className="space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-16 text-center text-sm font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
            <span className="text-2xl block mb-2 animate-spin">⏳</span>
            Loading AI editorial dispatches...
          </div>
        ) : filteredDrafts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-16 text-center dark:border-slate-800 dark:bg-slate-900/30">
            <span className="mb-3 block text-3xl">✨</span>
            <p className="text-base font-bold text-slate-700 dark:text-slate-300">
              No {activeTab} dispatches found.
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Click &quot;Fetch Feeds Now&quot; above or wait for the cloud background scanner to pull fresh dispatches from Greater Kashmir, Daily Excelsior, and Kashmir Observer.
            </p>
          </div>
        ) : (
          filteredDrafts.map((draft) => {
            const isEditing = editingDraftId === draft.id;
            const currentTitle = editedTitles[draft.id] !== undefined ? editedTitles[draft.id] : draft.source_title;
            const currentSummary = editedSummaries[draft.id] !== undefined ? editedSummaries[draft.id] : draft.summary;
            const isChecked = Boolean(checkedClaims[draft.id]);
            const langTab = activeLangTab[draft.id] || 'en';
            const approving = actionLoading[draft.id] === 'approve';
            const rejecting = actionLoading[draft.id] === 'reject';

            return (
              <div
                key={draft.id}
                className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white transition-all hover:border-slate-300 dark:border-slate-800/90 dark:bg-slate-900/70 dark:hover:border-slate-700/80 shadow-2xs"
              >
                {/* Card Top Metadata Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800/60 dark:bg-slate-950/40">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50">
                      <span>✍️</span>
                      <span>KJCPL Ground Bureau</span>
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400 border border-slate-200/60 dark:border-slate-700/50" title={`Field Wire: ${draft.source_name}`}>
                      <span>📡 Wire:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{draft.source_name}</span>
                    </span>

                    {draft.category && (
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60">
                        {draft.category}
                      </span>
                    )}

                    {draft.district && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/50">
                        <span>📍</span>
                        <span className="capitalize">{draft.district}</span>
                      </span>
                    )}

                    <span className="text-xs text-slate-400 dark:text-slate-500 pl-1">
                      {draft.published_at ? new Date(draft.published_at).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      }) : 'Recent'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <a
                      href={draft.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 transition"
                    >
                      <span>View Source</span>
                      <span>↗</span>
                    </a>

                    {draft.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingDraftId(null);
                          } else {
                            setEditingDraftId(draft.id);
                            setEditedTitles((p) => ({ ...p, [draft.id]: draft.source_title }));
                            setEditedSummaries((p) => ({ ...p, [draft.id]: draft.summary }));
                          }
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer transition"
                      >
                        {isEditing ? 'Cancel Edit' : 'Edit Text ✎'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 sm:p-6 space-y-4">
                  {/* Headline */}
                  {isEditing ? (
                    <div>
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 block mb-1">
                        Headline:
                      </label>
                      <input
                        type="text"
                        value={currentTitle}
                        onChange={(e) =>
                          setEditedTitles((p) => ({ ...p, [draft.id]: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base font-bold text-slate-900 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  ) : (
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                      {currentTitle}
                    </h2>
                  )}

                  {/* Language Selector Tabs */}
                  <div className="space-y-3">
                    <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/50">
                      <button
                        type="button"
                        onClick={() => setActiveLangTab((p) => ({ ...p, [draft.id]: 'en' }))}
                        className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                          langTab === 'en'
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                            : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        English
                      </button>

                      {draft.summary_hi && (
                        <button
                          type="button"
                          onClick={() => setActiveLangTab((p) => ({ ...p, [draft.id]: 'hi' }))}
                          className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                            langTab === 'hi'
                              ? 'bg-orange-500 text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          हिंदी (Hindi)
                        </button>
                      )}

                      {draft.summary_ur && (
                        <button
                          type="button"
                          onClick={() => setActiveLangTab((p) => ({ ...p, [draft.id]: 'ur' }))}
                          className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                            langTab === 'ur'
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          اردو (Urdu)
                        </button>
                      )}
                    </div>

                    {/* Summary Card */}
                    <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4 dark:border-slate-800/60 dark:bg-slate-950/30">
                      {langTab === 'en' && (
                        <div>
                          {isEditing ? (
                            <textarea
                              rows={3}
                              value={currentSummary}
                              onChange={(e) =>
                                setEditedSummaries((p) => ({ ...p, [draft.id]: e.target.value }))
                              }
                              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white leading-relaxed"
                            />
                          ) : (
                            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {currentSummary}
                            </p>
                          )}
                        </div>
                      )}

                      {langTab === 'hi' && (
                        <div>
                          <p className="font-serif text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                            {draft.summary_hi}
                          </p>
                          <span className="mt-2 block text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                            ✓ Bilingual editor verification recommended
                          </span>
                        </div>
                      )}

                      {langTab === 'ur' && (
                        <div dir="rtl">
                          <p className="font-serif text-base leading-relaxed text-slate-800 dark:text-slate-200">
                            {draft.summary_ur}
                          </p>
                          <span className="mt-2 block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            ✓ Bilingual editor verification recommended
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Key Claims Box */}
                  {draft.claims && Array.isArray(draft.claims) && draft.claims.length > 0 && (
                    <div className="rounded-xl border border-purple-100/80 bg-purple-50/40 p-4 dark:border-purple-900/30 dark:bg-purple-950/15">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-800 dark:text-purple-300 mb-2">
                        <span>🔍</span>
                        <span>Verified Factual Claims</span>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {draft.claims.map((claim, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-purple-500 font-bold">•</span>
                            <span className="leading-normal">{claim}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Tags */}
                  {draft.tags && Array.isArray(draft.tags) && draft.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {draft.tags.map((tag, idx) => (
                        <span
                          key={idx}
                          className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800/80 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/50"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Editorial Sign-off & Actions Bar */}
                  {draft.status === 'pending' ? (
                    <div className="border-t border-slate-100 pt-4 dark:border-slate-800/80 space-y-3">
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition hover:bg-slate-100/70 dark:border-slate-800/80 dark:bg-slate-950/40 dark:hover:bg-slate-950/80">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setCheckedClaims((p) => ({ ...p, [draft.id]: e.target.checked }))
                          }
                          className="mt-0.5 h-4 w-4 rounded-sm border-slate-300 text-purple-600 focus:ring-purple-500 dark:border-slate-700 cursor-pointer"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            I verified factual claims against the source article
                          </span>
                          <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                            Required editorial safeguard to guarantee reporting accuracy and prevent factual discrepancies.
                          </p>
                        </div>
                      </label>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2.5">
                          <Button
                            variant="primary"
                            size="md"
                            icon="📰"
                            disabled={!isChecked || approving}
                            isLoading={approving}
                            onClick={() => handleApprove(draft)}
                            className="!rounded-xl font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-50"
                          >
                            Approve &amp; Publish Article
                          </Button>

                          {!isChecked && (
                            <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                              <span>🔒</span>
                              <span>Tick check to enable publish</span>
                            </span>
                          )}
                        </div>

                        <Button
                          variant="danger"
                          size="sm"
                          icon="✕"
                          disabled={rejecting}
                          isLoading={rejecting}
                          onClick={() => handleReject(draft.id)}
                          className="!rounded-xl"
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="border-t border-slate-100 pt-3 dark:border-slate-800/60">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          Status:{' '}
                          <strong
                            className={
                              draft.status === 'approved' ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'
                            }
                          >
                            {draft.status.toUpperCase()}
                          </strong>
                          {draft.reviewed_by ? ` by ${draft.reviewed_by}` : ''}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          ID: {draft.id.slice(0, 8)}...
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
