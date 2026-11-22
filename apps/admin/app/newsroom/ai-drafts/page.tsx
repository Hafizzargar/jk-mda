'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { CATEGORY_OPTIONS, DISTRICT_GROUPS } from '@/lib/taxonomy-options';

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

  // Rural Facebook & Ground Ingest State
  const [showRuralIngest, setShowRuralIngest] = useState(false);
  const [ruralUrl, setRuralUrl] = useState('');
  const [ruralRawText, setRuralRawText] = useState('');
  const [ruralSourceName, setRuralSourceName] = useState('Facebook (Chenab Valley Desk)');
  const [isIngestingRural, setIsIngestingRural] = useState(false);
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState(false);
  const [isTogglingAutoApproval, setIsTogglingAutoApproval] = useState(false);

  // State per draft: verification checkbox & edit state
  const [checkedClaims, setCheckedClaims] = useState<Record<string, boolean>>({});
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editedTitles, setEditedTitles] = useState<Record<string, string>>({});
  const [editedSummaries, setEditedSummaries] = useState<Record<string, string>>({});
  const [editedCategories, setEditedCategories] = useState<Record<string, string>>({});
  const [editedDistricts, setEditedDistricts] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<Record<string, 'approve' | 'reject' | 'convert_to_draft' | null>>({});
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
      if (data.autoApprovalEnabled !== undefined) {
        setAutoApprovalEnabled(Boolean(data.autoApprovalEnabled));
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

  async function handleIngestRuralSocial(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!ruralUrl.trim() && !ruralRawText.trim()) {
      toast.error('Please enter a Facebook/Instagram URL or paste rural dispatch text.');
      return;
    }

    try {
      setIsIngestingRural(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Authentication session expired. Please log in.');
        return;
      }

      const res = await fetch('/api/newsroom/social/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          url: ruralUrl.trim() || undefined,
          raw_text: ruralRawText.trim() || undefined,
          source_name: ruralSourceName.trim() || 'Facebook Rural Desk',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to synthesize rural social post.');
      }

      toast.success('✨ Synthesized rural ground report into Pending AI Drafts!');
      setRuralUrl('');
      setRuralRawText('');
      setShowRuralIngest(false);
      await loadDrafts();
    } catch (err: any) {
      toast.error(err.message || 'Error ingesting rural social news.');
    } finally {
      setIsIngestingRural(false);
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

  async function handleOpenInArticleEditor(draft: AIDraft) {
    try {
      setActionLoading((prev) => ({ ...prev, [draft.id]: 'convert_to_draft' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Session expired. Please log in.');
        return;
      }

      const payload = {
        action: 'convert_to_draft',
        draftId: draft.id,
        editedTitle: editedTitles[draft.id] !== undefined ? editedTitles[draft.id] : draft.source_title,
        editedSummary: editedSummaries[draft.id] !== undefined ? editedSummaries[draft.id] : draft.summary,
        category: editedCategories[draft.id] || draft.category || 'National',
        district: editedDistricts[draft.id] !== undefined ? (editedDistricts[draft.id] || null) : (draft.district || null),
      };

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to convert to draft article.');
        return;
      }

      toast.success('✨ Saved as Draft Article! Opening Article Editor...');
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      setCounts((c) => ({ ...c, pending: Math.max(0, c.pending - 1), approved: c.approved + 1 }));
      router.push(`/articles/${json.articleId}/edit`);
    } catch (err) {
      toast.error('Network error while converting draft to article.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draft.id]: null }));
    }
  }

  async function handleConvertAllToDraftArticles() {
    if (counts.pending === 0) {
      toast.warning('No pending drafts to convert.');
      return;
    }

    const ok = window.confirm(
      `Convert all ${counts.pending} pending AI stories into Draft Articles?\n\nThey will appear under the 'Drafts' tab in Articles where you can edit text, categories, districts and images before publishing.`
    );
    if (!ok) return;

    try {
      setSyncing(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Session expired. Please log in.');
        return;
      }

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ action: 'convert_all_to_drafts' }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to convert pending drafts.');
      } else {
        toast.success(json.message || `Converted ${json.count} stories to Draft Articles!`);
        await loadDrafts();
        router.push('/articles?status=draft');
      }
    } catch (err) {
      toast.error('Error during batch draft conversion.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleAutoApproval(nextState: boolean) {
    try {
      setIsTogglingAutoApproval(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Session expired. Please log in.');
        return;
      }

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'toggle_auto_approval',
          enabled: nextState,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to update auto-approval mode.');
        return;
      }

      setAutoApprovalEnabled(Boolean(json.enabled));
      if (json.enabled) {
        toast.success('⚡ Autonomous Auto-Approval ENABLED: News will automatically verify and publish live when you are away!');
      } else {
        toast.info('✋ Manual Review Mode ENABLED: Stories wait in queue for your review.');
      }
    } catch (err) {
      toast.error('Failed to change auto-approval mode.');
    } finally {
      setIsTogglingAutoApproval(false);
    }
  }

  async function handleAutoApproveAllNow() {
    if (counts.pending === 0) {
      toast.warning('No pending drafts to approve.');
      return;
    }

    const ok = window.confirm(
      `⚡ Auto-Approve and Publish all ${counts.pending} pending stories live now?\n\nThey will be immediately published to the broadsheet website with official source attributions.`
    );
    if (!ok) return;

    try {
      setActionLoading((p) => ({ ...p, all: 'approve' as any }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ action: 'auto_approve_all' }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to auto-approve stories.');
      } else {
        toast.success(json.message || `Auto-approved and published ${json.count} stories!`);
        await loadDrafts();
      }
    } catch (err) {
      toast.error('Network error during auto-approval.');
    } finally {
      setActionLoading((p) => ({ ...p, all: null }));
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedSql(true);
    toast.success('SQL snippet copied to clipboard!');
    setTimeout(() => setCopiedSql(false), 3000);
  }

  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);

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

  const activeDraft = filteredDrafts.find((d) => d.id === selectedDraftId) || filteredDrafts[0] || null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 dark:border-slate-800/80 pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              AI Editorial Dispatches
            </h1>
            <span className="rounded-full bg-purple-100 text-purple-700 border border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700/50 px-2.5 py-0.5 text-xs font-semibold">
              Radar Feed
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Autonomous surveillance from rural Facebook wires, Chenab Times, Greater Kashmir, Excelsior &amp; official wires awaiting editorial sign-off.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {/* Offline Auto-Approval Mode Switch */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs">
            <button
              type="button"
              onClick={() => handleToggleAutoApproval(false)}
              disabled={isTogglingAutoApproval}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                !autoApprovalEnabled
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
              title="Manual Review: Stories wait in queue for your review"
            >
              ✋ Manual
            </button>
            <button
              type="button"
              onClick={() => handleToggleAutoApproval(true)}
              disabled={isTogglingAutoApproval}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1 ${
                autoApprovalEnabled
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
              title="Auto-Approve Mode: Automatically approve and publish stories live when you are offline or away"
            >
              <span>⚡</span>
              <span>Auto-Approve (When Away)</span>
            </button>
          </div>

          {counts.pending > 0 && (
            <button
              type="button"
              disabled={actionLoading['all'] === 'approve'}
              onClick={handleAutoApproveAllNow}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-2 text-xs transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              title="Approve and publish all pending verified stories live immediately with source attributions"
            >
              <span>⚡</span>
              <span>{actionLoading['all'] === 'approve' ? 'Approving...' : `Auto-Approve All (${counts.pending})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRuralIngest(!showRuralIngest)}
            className="rounded-xl border border-blue-500/30 bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60 font-bold px-3 py-2 text-xs transition cursor-pointer flex items-center gap-1.5"
          >
            <span>{showRuralIngest ? '✕ Close' : '+ FB / Insta'}</span>
          </button>
          <button
            type="button"
            onClick={loadDrafts}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80 transition cursor-pointer"
          >
            Refresh
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSync}
            className="rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold px-3.5 py-2 text-xs transition cursor-pointer disabled:opacity-50 shadow-xs"
          >
            {syncing ? 'Scanning...' : 'Fetch feeds'}
          </button>
          {counts.pending > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleConvertAllToDraftArticles}
              className="rounded-xl border border-cyan-400 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 dark:border-cyan-700 dark:bg-cyan-950/50 dark:hover:bg-cyan-900/50 dark:text-cyan-200 font-bold px-3 py-2 text-xs transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
              title="Convert all pending AI drafts into Draft Articles under Articles tab"
            >
              <span>📥</span>
              <span>Move to Drafts ({counts.pending})</span>
            </button>
          )}
        </div>
      </div>

      {/* Auto-Approval Active Notice Banner */}
      {autoApprovalEnabled && (
        <div className="rounded-xl border border-emerald-300/80 bg-emerald-50/80 p-3.5 text-xs dark:border-emerald-800/80 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-950 dark:text-emerald-200 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">⚡</span>
            <div>
              <p className="font-bold">
                Offline Auto-Approval is ENABLED
              </p>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-400">
                When you are away or offline, incoming regional news dispatches are automatically verified and published live to the broadsheet website.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleToggleAutoApproval(false)}
            disabled={isTogglingAutoApproval}
            className="rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 transition cursor-pointer self-start sm:self-center"
          >
            Switch to Manual Review
          </button>
        </div>
      )}

      {/* Collapsible Rural Facebook & Instagram Ingest Card */}
      {showRuralIngest && (
        <form onSubmit={handleIngestRuralSocial} className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 dark:border-blue-900/60 dark:bg-blue-950/20 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-blue-200/60 dark:border-blue-900/40 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base">📡</span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Rural Ground &amp; Social News Desk (Facebook / Instagram / WhatsApp)
                </h3>
                <span className="rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                  Rural J&amp;K
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Paste Facebook Page links, Reels, or raw village dispatches (supports Roman Urdu, Urdu, Hindi &amp; English).
              </p>
            </div>

            {/* Quick Regional Preset Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Chenab Valley', source: 'Facebook (Chenab Valley Rural Desk)' },
                { label: 'Pir Panjal', source: 'Facebook (Pir Panjal Ground Bureau)' },
                { label: 'Kashmir Ground', source: 'Instagram (Kashmir Ground Wire)' },
                { label: 'Jammu Rural', source: 'Facebook (Jammu Rural Wire)' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setRuralSourceName(preset.source)}
                  className={`text-[11px] font-medium px-2 py-1 rounded-lg border transition cursor-pointer ${
                    ruralSourceName === preset.source
                      ? 'bg-blue-600 text-white border-blue-600 font-bold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Facebook / Instagram Post URL
              </label>
              <input
                type="url"
                placeholder="https://www.facebook.com/... or https://www.instagram.com/p/..."
                value={ruralUrl}
                onChange={(e) => setRuralUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Source Label
              </label>
              <input
                type="text"
                placeholder="e.g. Facebook (Chenab Valley Desk)"
                value={ruralSourceName}
                onChange={(e) => setRuralSourceName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Rural Dispatch Notes / Post Caption (Paste Urdu, Hindi, Roman Urdu, or Voice Transcripts)
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Doda Thathri road per bhari barish se rasta band, ya police ne do afraad ko manfi ashiyaat ke sath giraftar kiya..."
              value={ruralRawText}
              onChange={(e) => setRuralRawText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setRuralUrl('');
                setRuralRawText('');
                setShowRuralIngest(false);
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isIngestingRural || (!ruralUrl.trim() && !ruralRawText.trim())}
              className="rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold px-4 py-2 text-xs shadow-xs transition disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {isIngestingRural ? '⚡ Synthesizing with Gemini...' : '⚡ Synthesize Ground Report'}
            </button>
          </div>
        </form>
      )}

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

      {/* Sub-header / Filter Pills + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'pending'
                ? 'bg-slate-900 text-white shadow-xs border border-slate-900 dark:bg-slate-800 dark:text-white dark:border-slate-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 dark:border-transparent dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-900/60'
            }`}
          >
            <span>Pending review</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                activeTab === 'pending'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {counts.pending}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('approved')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'approved'
                ? 'bg-slate-900 text-white shadow-xs border border-slate-900 dark:bg-slate-800 dark:text-white dark:border-slate-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 dark:border-transparent dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-900/60'
            }`}
          >
            <span>Approved</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                activeTab === 'approved'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {counts.approved}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rejected')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'rejected'
                ? 'bg-slate-900 text-white shadow-xs border border-slate-900 dark:bg-slate-800 dark:text-white dark:border-slate-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 dark:border-transparent dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-900/60'
            }`}
          >
            <span>Rejected</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                activeTab === 'rejected'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {counts.rejected}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'all'
                ? 'bg-slate-900 text-white shadow-xs border border-slate-900 dark:bg-slate-800 dark:text-white dark:border-slate-700'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 dark:border-transparent dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-900/60'
            }`}
          >
            <span>All wires</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                activeTab === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {counts.total}
            </span>
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            placeholder="Search stories, sources, topics..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-hidden dark:border-slate-800 dark:bg-slate-900/90 dark:text-white dark:placeholder:text-slate-500 transition shadow-2xs"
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

      {/* Master-Detail Split Layout */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60 p-16 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
          <span className="text-2xl block mb-2 animate-spin">⏳</span>
          Loading AI editorial dispatches...
        </div>
      ) : filteredDrafts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/30 p-16 text-center">
          <span className="mb-3 block text-3xl">✨</span>
          <p className="text-base font-bold text-slate-800 dark:text-slate-300">
            No {activeTab} dispatches found.
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Click &quot;Fetch feeds now&quot; above or wait for the cloud background scanner to pull fresh dispatches from regional wires.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Master Queue List */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-2.5 h-[calc(100vh-220px)] min-h-[580px] max-h-[85vh] overflow-y-auto pr-1.5">
            {filteredDrafts.map((draft) => {
              const isSelected = activeDraft?.id === draft.id;
              const formattedDate = draft.published_at
                ? new Date(draft.published_at).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  })
                : 'Recent';

              return (
                <div
                  key={draft.id}
                  onClick={() => setSelectedDraftId(draft.id)}
                  className={`group relative rounded-xl p-3.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-l-4 border-l-cyan-600 dark:border-l-cyan-400 border border-cyan-400/60 bg-cyan-50/70 dark:bg-slate-900/90 shadow-md ring-1 ring-cyan-500/20'
                      : 'border border-slate-200/90 bg-white hover:bg-slate-50/90 hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-900/40 dark:hover:bg-slate-900/70 dark:hover:border-slate-700/80 shadow-2xs'
                  }`}
                >
                  {/* Top row: Source, Topic, Date */}
                  <div className="flex items-center gap-1.5 mb-2 text-[11px] flex-wrap">
                    <span className="rounded-md bg-purple-100 text-purple-800 border border-purple-200 dark:bg-purple-900/50 dark:text-purple-300 dark:border-purple-700/40 px-2 py-0.5 font-semibold">
                      {draft.source_name}
                    </span>
                    {draft.category && (
                      <span className="rounded-md bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700/60 px-2 py-0.5 font-medium">
                        {draft.category}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400 font-mono text-[10px] ml-auto">
                      {formattedDate}
                    </span>
                  </div>

                  {/* Headline */}
                  <h3
                    className={`text-xs font-bold line-clamp-2 leading-snug transition-colors ${
                      isSelected
                        ? 'text-slate-950 dark:text-white font-black'
                        : 'text-slate-800 group-hover:text-cyan-700 dark:text-slate-300 dark:group-hover:text-white'
                    }`}
                  >
                    {editedTitles[draft.id] !== undefined ? editedTitles[draft.id] : draft.source_title}
                  </h3>
                </div>
              );
            })}
          </div>

          {/* Right Column: Detail Reader & Review Workbench (Pinned Header + Scrollable Body + Pinned Footer) */}
          {activeDraft && (
            <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200/90 bg-white shadow-xl dark:border-slate-800/90 dark:bg-slate-900/80 h-[calc(100vh-220px)] min-h-[580px] max-h-[85vh] flex flex-col overflow-hidden">
              {/* ZONE 1: Pinned Header (Does NOT scroll) */}
              <div className="shrink-0 p-5 border-b border-slate-200/80 dark:border-slate-800/80 space-y-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs z-10">
                {/* Meta Tags & View Source */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="rounded-lg bg-purple-100 text-purple-800 border border-purple-200 dark:bg-purple-900/50 dark:text-purple-300 dark:border-purple-700/50 px-2.5 py-1 font-semibold text-xs">
                      {activeDraft.source_name}
                    </span>
                    {activeDraft.category && (
                      <span className="rounded-lg bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 px-2.5 py-1 font-medium text-xs">
                        {activeDraft.category}
                      </span>
                    )}
                    {activeDraft.district && (
                      <span className="rounded-lg bg-indigo-100 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/50 px-2.5 py-1 font-medium text-xs">
                        📍 {activeDraft.district}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400 text-xs font-mono">
                      {activeDraft.published_at
                        ? new Date(activeDraft.published_at).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })
                        : 'Recent'}
                    </span>
                  </div>

                  {activeDraft.source_url && (
                    <a
                      href={activeDraft.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:text-cyan-700 dark:hover:text-cyan-300 transition"
                    >
                      <span>View source</span>
                      <span>↗</span>
                    </a>
                  )}
                </div>

                {/* Big Headline (Permanent / Fixed at Top) */}
                {editingDraftId === activeDraft.id ? (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1.5">
                        Edit Headline:
                      </label>
                      <input
                        type="text"
                        value={
                          editedTitles[activeDraft.id] !== undefined
                            ? editedTitles[activeDraft.id]
                            : activeDraft.source_title
                        }
                        onChange={(e) =>
                          setEditedTitles((p) => ({ ...p, [activeDraft.id]: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base font-bold text-slate-900 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                          Category:
                        </label>
                        <select
                          value={editedCategories[activeDraft.id] || activeDraft.category || 'Local News'}
                          onChange={(e) => setEditedCategories((p) => ({ ...p, [activeDraft.id]: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.value}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                          District:
                        </label>
                        <select
                          value={
                            editedDistricts[activeDraft.id] !== undefined
                              ? editedDistricts[activeDraft.id]
                              : (activeDraft.district || '')
                          }
                          onChange={(e) => setEditedDistricts((p) => ({ ...p, [activeDraft.id]: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <option value="">None / Regional</option>
                          {DISTRICT_GROUPS.flatMap((g) => g.districts).map((d) => (
                            <option key={d.slug} value={d.slug}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ) : (
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white leading-snug line-clamp-3">
                    {editedTitles[activeDraft.id] !== undefined
                      ? editedTitles[activeDraft.id]
                      : activeDraft.source_title}
                  </h2>
                )}

                {/* Language Switcher Bar */}
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-950/80 p-1 border border-slate-200 dark:border-slate-800/80 w-fit">
                  <button
                    type="button"
                    onClick={() => setActiveLangTab((p) => ({ ...p, [activeDraft.id]: 'en' }))}
                    className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                      (activeLangTab[activeDraft.id] || 'en') === 'en'
                        ? 'bg-white text-slate-900 border border-slate-200/80 shadow-xs dark:bg-slate-800 dark:text-white dark:border-slate-700'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    English
                  </button>
                  {activeDraft.summary_hi && (
                    <button
                      type="button"
                      onClick={() => setActiveLangTab((p) => ({ ...p, [activeDraft.id]: 'hi' }))}
                      className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                        activeLangTab[activeDraft.id] === 'hi'
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      हिंदी (Hindi)
                    </button>
                  )}
                  {activeDraft.summary_ur && (
                    <button
                      type="button"
                      onClick={() => setActiveLangTab((p) => ({ ...p, [activeDraft.id]: 'ur' }))}
                      className={`rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                        activeLangTab[activeDraft.id] === 'ur'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      اردو (Urdu)
                    </button>
                  )}
                </div>
              </div>

              {/* ZONE 2: Scrollable Middle Body (Article text + claims scroll here) */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* Main Body Text Container */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5">
                  {(activeLangTab[activeDraft.id] || 'en') === 'en' && (
                    <>
                      {editingDraftId === activeDraft.id ? (
                        <textarea
                          rows={8}
                          value={
                            editedSummaries[activeDraft.id] !== undefined
                              ? editedSummaries[activeDraft.id]
                              : activeDraft.summary
                          }
                          onChange={(e) =>
                            setEditedSummaries((p) => ({ ...p, [activeDraft.id]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-hidden leading-relaxed dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      ) : (
                        <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line font-normal">
                          {editedSummaries[activeDraft.id] !== undefined
                            ? editedSummaries[activeDraft.id]
                            : activeDraft.summary}
                        </p>
                      )}
                    </>
                  )}

                  {activeLangTab[activeDraft.id] === 'hi' && (
                    <p className="font-serif text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line">
                      {activeDraft.summary_hi}
                    </p>
                  )}

                  {activeLangTab[activeDraft.id] === 'ur' && (
                    <div dir="rtl">
                      <p className="font-serif text-base leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line">
                        {activeDraft.summary_ur}
                      </p>
                    </div>
                  )}
                </div>

                {/* Verified Claims (if any) */}
                {activeDraft.claims && Array.isArray(activeDraft.claims) && activeDraft.claims.length > 0 && (
                  <div className="rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-50/60 dark:bg-slate-950/40 p-4 space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300 block">
                      🔍 Verified Claims
                    </span>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {activeDraft.claims.map((c, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-purple-600 dark:text-purple-400 font-bold">•</span>
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Tags */}
                {activeDraft.tags && Array.isArray(activeDraft.tags) && activeDraft.tags.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    {activeDraft.tags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="rounded-md bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/60 px-2 py-0.5 text-[10px] font-medium"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* ZONE 3: Pinned Footer Action Bar (Does NOT scroll away) */}
              <div className="shrink-0 p-4 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/90 dark:bg-slate-950/70 flex items-center justify-between gap-3 flex-wrap z-10">
                {/* Verification Checkbox */}
                {activeDraft.status === 'pending' ? (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(checkedClaims[activeDraft.id])}
                      onChange={(e) =>
                        setCheckedClaims((p) => ({ ...p, [activeDraft.id]: e.target.checked }))
                      }
                      className="rounded border-slate-300 bg-white text-cyan-600 focus:ring-cyan-500 h-4 w-4 cursor-pointer dark:border-slate-700 dark:bg-slate-800"
                    />
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Verified factual claims</span>
                  </label>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Status: <span className="font-bold uppercase text-emerald-600 dark:text-emerald-400">{activeDraft.status}</span>
                  </div>
                )}

                <div className="flex items-center gap-2.5 ml-auto flex-wrap">
                  {activeDraft.status === 'pending' && (
                    <button
                      type="button"
                      disabled={actionLoading[activeDraft.id] === 'reject'}
                      onClick={() => handleReject(activeDraft.id)}
                      className="rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 dark:text-rose-400 px-3.5 py-2 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading[activeDraft.id] === 'reject' ? 'Rejecting...' : 'Reject'}
                    </button>
                  )}

                  {activeDraft.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (editingDraftId === activeDraft.id) {
                          setEditingDraftId(null);
                        } else {
                          setEditingDraftId(activeDraft.id);
                          setEditedTitles((p) => ({ ...p, [activeDraft.id]: activeDraft.source_title }));
                          setEditedSummaries((p) => ({ ...p, [activeDraft.id]: activeDraft.summary }));
                          setEditedCategories((p) => ({ ...p, [activeDraft.id]: activeDraft.category }));
                          setEditedDistricts((p) => ({ ...p, [activeDraft.id]: activeDraft.district || '' }));
                        }
                      }}
                      className="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 px-3.5 py-2 text-xs font-semibold transition cursor-pointer"
                    >
                      {editingDraftId === activeDraft.id ? 'Cancel edit' : 'Edit preview'}
                    </button>
                  )}

                  {activeDraft.status === 'pending' && (
                    <button
                      type="button"
                      disabled={actionLoading[activeDraft.id] === 'convert_to_draft'}
                      onClick={() => handleOpenInArticleEditor(activeDraft)}
                      className="rounded-xl border border-cyan-500 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 dark:border-cyan-500/80 dark:bg-cyan-950/70 dark:hover:bg-cyan-900/60 dark:text-cyan-200 font-bold px-4 py-2 text-xs transition cursor-pointer flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
                      title="Save as Draft Article and open directly in Article Editor to edit text, category, and district in one place"
                    >
                      <span>📝</span>
                      <span>
                        {actionLoading[activeDraft.id] === 'convert_to_draft'
                          ? 'Opening in Editor...'
                          : 'Open in Article Editor (Save as Draft)'}
                      </span>
                    </button>
                  )}

                  {activeDraft.status === 'pending' && (
                    <button
                      type="button"
                      disabled={!Boolean(checkedClaims[activeDraft.id]) || actionLoading[activeDraft.id] === 'approve'}
                      onClick={() => handleApprove(activeDraft)}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white dark:bg-emerald-400 dark:hover:bg-emerald-300 dark:text-slate-950 font-bold px-4 py-2 text-xs transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                    >
                      {actionLoading[activeDraft.id] === 'approve' ? 'Publishing...' : 'Approve and publish'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
