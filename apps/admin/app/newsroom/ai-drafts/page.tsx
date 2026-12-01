'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { CATEGORY_OPTIONS, DISTRICT_GROUPS } from '@/lib/taxonomy-options';
import { MachineInspectorModal } from '@/components/newsroom/MachineInspectorModal';
import { InstantNewsModal } from '@/components/newsroom/InstantNewsModal';
import { RawSourcesWorkspace } from '@/components/newsroom/RawSourcesWorkspace';
import { SourceManagerWorkspace } from '@/components/newsroom/SourceManagerWorkspace';

const AUTO_FETCH_INTERVAL_OPTIONS: number[] = [0, 1, 2, 3, 4, 5, 10, 60, 120, 180, 240, 300, 600];
const DRAFT_CACHE_STORAGE_KEY = 'kjcpl_ai_drafts_cache_v2';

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
  claims: any;
  status: 'pending' | 'ready' | 'approved' | 'rejected';
  reviewed_by: string | null;
  created_at: string;
}

interface DraftCounts {
  pending: number;
  rewrite_news?: number;
  auto_approving?: number;
  ready: number;
  approved: number;
  rejected: number;
  total: number;
}

function getDraftCountdown(draft: AIDraft, currentTime: number): { isAutoApproved: boolean; secondsLeft: number; scheduledTimeIST: string | null } {
  const claims = draft.claims;
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    return { isAutoApproved: false, secondsLeft: 0, scheduledTimeIST: null };
  }
  if (!claims.auto_approved || !claims.scheduled_live_at) {
    return { isAutoApproved: false, secondsLeft: 0, scheduledTimeIST: null };
  }

  const scheduledMs = new Date(claims.scheduled_live_at).getTime();
  const secondsLeft = Math.max(0, Math.floor((scheduledMs - currentTime) / 1000));
  const scheduledTimeIST = new Date(claims.scheduled_live_at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return {
    isAutoApproved: true,
    secondsLeft,
    scheduledTimeIST,
  };
}

function getDraftAiEvaluation(draft: AIDraft): {
  passed: boolean;
  decision: 'auto_approved' | 'manual_review_required';
  editorialPriority?: 'P1_JAMMU_KASHMIR' | 'P2_NATIONAL_ACCIDENTS' | 'P3_STRATEGIC_INDIA_CHINA' | 'P4_INTERNATIONAL';
  priorityLabel?: string;
  priorityScore?: number;
  checks: {
    quality: { passed: boolean; score: number; details: string };
    copyright: { passed: boolean; score: number; details: string };
    relevance: { passed: boolean; score: number; details: string };
  };
  reasons: string[];
  evaluatedAt: string;
} | null {
  const claims = draft.claims;
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    return null;
  }
  return claims.ai_evaluation || null;
}

export default function AIDraftsApprovalPage() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<AIDraft[]>([]);
  const [counts, setCounts] = useState<DraftCounts>({ pending: 0, auto_approving: 0, ready: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [tableReady, setTableReady] = useState(true);
  const [migrationSql, setMigrationSql] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

  // Filters & Search (Work-Order Tabs: Pending -> Approving in 5m -> Ready -> Approved -> Rejected -> Wire & Sources)
  const [activeTab, setActiveTab] = useState<'latest' | 'pending' | 'auto_approving' | 'ready' | 'approved' | 'rejected' | 'wire'>('latest');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [syncing, setSyncing] = useState(false);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showMachineInspector, setShowMachineInspector] = useState(false);
  const [showInstantNewsModal, setShowInstantNewsModal] = useState(false);
  const [isSynthesizingInstant, setIsSynthesizingInstant] = useState(false);
  const [isResettingBreaker, setIsResettingBreaker] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState<{
    isWorking: boolean;
    inCooldown?: boolean;
    cooldownUntil?: string | null;
    remainingMinutes?: number;
    cooldownMinutes?: number;
    failureReason?: string | null;
    engineName?: string;
    message?: string;
  } | null>(null);

  // Auto-fetch interval refreshes only the News Latest feed list; 0 disables it.
  const [autoFetchInterval, setAutoFetchInterval] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('kjin_auto_fetch_interval');
        if (saved !== null) {
          const parsed = Number(saved);
          if (AUTO_FETCH_INTERVAL_OPTIONS.includes(parsed)) return parsed;
        }
      } catch (e) {}
    }
    return 10;
  });
  const [currentTime, setCurrentTime] = useState<number>(Date.now());

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    if (requestedTab === 'auto_approving' || requestedTab === 'pending') {
      if (requestedTab === 'pending') invalidateDraftCache('pending');
      setActiveTab(requestedTab);
      const requestedQuery = params.get('q');
      if (requestedQuery) setSearchQuery(requestedQuery);
    }
  }, []);

  // Rural Facebook & Ground Ingest State
  const [showRuralIngest, setShowRuralIngest] = useState(false);
  const [ruralUrl, setRuralUrl] = useState('');
  const [ruralRawText, setRuralRawText] = useState('');
  const [ruralSourceName, setRuralSourceName] = useState('Facebook (Chenab Valley Desk)');
  const [isIngestingRural, setIsIngestingRural] = useState(false);
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState(false);
  const [isTogglingAutoApproval, setIsTogglingAutoApproval] = useState(false);
  const [autoFbEnabled, setAutoFbEnabled] = useState(false);
  const [isTogglingAutoFb, setIsTogglingAutoFb] = useState(false);
  const [geminiCooldownMinutes, setGeminiCooldownMinutes] = useState<number>(20);

  // State per draft: verification checkbox & edit state
  const [checkedClaims, setCheckedClaims] = useState<Record<string, boolean>>({});
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editedTitles, setEditedTitles] = useState<Record<string, string>>({});
  const [editedSummaries, setEditedSummaries] = useState<Record<string, string>>({});
  const [editedCategories, setEditedCategories] = useState<Record<string, string>>({});
  const [editedDistricts, setEditedDistricts] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<Record<string, 'approve' | 'reject' | 'convert_to_draft' | 'schedule_auto' | 'rewrite_ai' | 'convert_with_gemini' | 'reopen' | null>>({});
  const [activeLangTab, setActiveLangTab] = useState<Record<string, 'en' | 'hi' | 'ur'>>({});

  // 1-second live countdown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const syncInProgressRef = useRef(false);

  const autoBatchRunningRef = useRef(false);

  // Autonomous Queue Drainer: when Auto-approve is ON and drafts are waiting, process 5 stories every 30s
  useEffect(() => {
    if (!autoApprovalEnabled) return;
    if (counts.pending === 0 && counts.ready === 0 && (counts.auto_approving || 0) === 0) return;

    let cancelled = false;
    async function runBatchTick() {
      if (cancelled || autoBatchRunningRef.current) return;
      autoBatchRunningRef.current = true;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) return;
        const res = await fetch('/api/newsroom/ai-drafts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ action: 'run_auto_approve_batch', limit: 5 }),
        });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && (json.publishedCount > 0 || json.duePublishedCount > 0 || json.skippedCount > 0)) {
          const publishedCount = (json.publishedCount || 0) + (json.duePublishedCount || 0);
          if (publishedCount > 0) {
            toast.success(json.message || `⚡ AI generated & published ${publishedCount} stories live!`);
          }
          invalidateDraftCache();
          await loadDrafts(true);
        }
      } catch {
        // non-fatal
      } finally {
        autoBatchRunningRef.current = false;
      }
    }

    runBatchTick();
    const timer = setInterval(runBatchTick, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [autoApprovalEnabled, counts.pending, counts.ready, counts.auto_approving]);

  const draftsCacheRef = useRef<
    Record<
      string,
      {
        drafts: AIDraft[];
        total: number;
        totalPages: number;
        counts: typeof counts;
        autoApprovalEnabled?: boolean;
        autoFbEnabled?: boolean;
        geminiStatus?: any;
        fetchedAt: number;
      }
    >
  >({});

  const CACHE_TTL_MS = 90_000;

  function invalidateDraftCache(tabOnly?: string) {
    if (tabOnly) {
      for (const k of Object.keys(draftsCacheRef.current)) {
        if (k.startsWith(`${tabOnly}:`)) delete draftsCacheRef.current[k];
      }
    } else {
      draftsCacheRef.current = {};
    }
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(DRAFT_CACHE_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery]);

  useEffect(() => {
    if (activeTab === 'wire') return;
    const timer = setTimeout(() => loadDrafts(false), searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [activeTab, page, pageSize, searchQuery]);

  async function loadDrafts(forceRefresh = false) {
    const cacheKey = `${activeTab}:${page}:${pageSize}:${searchQuery.trim()}`;
    const now = Date.now();

    // Hydrate in-memory cache from sessionStorage on first mount if available
    if (Object.keys(draftsCacheRef.current).length === 0 && typeof window !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(DRAFT_CACHE_STORAGE_KEY);
        if (raw) {
          draftsCacheRef.current = JSON.parse(raw);
        }
      } catch {
        // ignore
      }
    }

    const cached = draftsCacheRef.current[cacheKey];
    if (!forceRefresh && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
      setTableReady(true);
      setDrafts(cached.drafts);
      setTotalCount(cached.total);
      setTotalPages(cached.totalPages);
      setCounts(cached.counts);
      if (cached.autoApprovalEnabled !== undefined) {
        setAutoApprovalEnabled(cached.autoApprovalEnabled);
      }
      if (cached.autoFbEnabled !== undefined) {
        setAutoFbEnabled(cached.autoFbEnabled);
      }
      if (cached.geminiStatus !== undefined) {
        setGeminiStatus(cached.geminiStatus);
        if (typeof cached.geminiStatus?.cooldownMinutes === 'number') {
          setGeminiCooldownMinutes(cached.geminiStatus.cooldownMinutes);
        }
      }
      setLoading(false);
      return;
    }

    try {
      if (!cached) setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push('/login');
        return;
      }

      const params = new URLSearchParams();
      params.set('status', activeTab === 'latest' ? 'pending' : activeTab);
      params.set('page', String(page));
      params.set('limit', String(pageSize));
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

      const nextDrafts = data.drafts || [];
      const nextTotal = typeof data.total === 'number' ? data.total : nextDrafts.length;
      const nextTotalPages = typeof data.totalPages === 'number' ? data.totalPages : 1;
      const nextCounts = data.counts || counts;

      if (page > nextTotalPages) {
        setPage(nextTotalPages);
        return;
      }

      setTableReady(true);
      setDrafts(nextDrafts);
      setTotalCount(nextTotal);
      setTotalPages(nextTotalPages);
      if (data.counts) {
        setCounts(data.counts);
      }
      if (data.autoApprovalEnabled !== undefined) {
        setAutoApprovalEnabled(Boolean(data.autoApprovalEnabled));
      }
      if (data.autoFbEnabled !== undefined) {
        setAutoFbEnabled(Boolean(data.autoFbEnabled));
      }
      if (data.geminiStatus !== undefined) {
        setGeminiStatus(data.geminiStatus);
        if (typeof data.geminiStatus?.cooldownMinutes === 'number') {
          setGeminiCooldownMinutes(data.geminiStatus.cooldownMinutes);
        }
      }

      draftsCacheRef.current[cacheKey] = {
        drafts: nextDrafts,
        total: nextTotal,
        totalPages: nextTotalPages,
        counts: nextCounts,
        autoApprovalEnabled: data.autoApprovalEnabled,
        autoFbEnabled: data.autoFbEnabled,
        geminiStatus: data.geminiStatus,
        fetchedAt: Date.now(),
      };
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(DRAFT_CACHE_STORAGE_KEY, JSON.stringify(draftsCacheRef.current));
        } catch {
          // ignore quota errors
        }
      }
    } catch (err) {
      console.error('Error loading AI drafts:', err);
      toast.error('Failed to load drafts from server.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const handleDraftsUpdated = () => {
      invalidateDraftCache('pending');
      if (activeTab !== 'wire') {
        void loadDrafts(true);
      }
    };

    window.addEventListener('ai-drafts-updated', handleDraftsUpdated);
    return () => window.removeEventListener('ai-drafts-updated', handleDraftsUpdated);
  }, [activeTab]);

  async function handleConvertWithGemini(draftId: string) {
    try {
      setSelectedDraftId(draftId);
      setIsDrawerOpen(true);
      setActionLoading((prev) => ({ ...prev, [draftId]: 'convert_with_gemini' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'convert_with_gemini',
          draftId,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to convert draft with AI.');
      } else {
        toast.success(json.message || '✨ AI Write complete! Moved to Ready for approval.');
        // Clear any stale local edits so Story Inspector immediately shows the new AI-written headline/summary/body
        setEditedTitles((prev) => {
          const next = { ...prev };
          delete next[draftId];
          return next;
        });
        setEditedSummaries((prev) => {
          const next = { ...prev };
          delete next[draftId];
          return next;
        });
        setEditedCategories((prev) => {
          const next = { ...prev };
          delete next[draftId];
          return next;
        });
        if (editingDraftId === draftId) {
          setEditingDraftId(null);
        }
        if (json.draft) {
          setDrafts((prev) => {
            const exists = prev.some((d) => d.id === draftId);
            return exists ? prev.map((d) => (d.id === draftId ? json.draft : d)) : [json.draft, ...prev];
          });
          setSelectedDraftId(draftId);
        }
        if (json.status && json.status !== 'ready' && json.status !== activeTab) {
          setActiveTab(json.status);
        } else {
          await loadDrafts(true);
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'Conversion request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draftId]: null }));
    }
  }

  async function handleReopen(draftId: string) {
    try {
      setActionLoading((prev) => ({ ...prev, [draftId]: 'reopen' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'reopen',
          draftId,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to reopen story.');
      } else {
        toast.success('Story reopened in Rewrite News for editorial review.');
        invalidateDraftCache('pending');
        setActiveTab('pending');
      }
    } catch (err: any) {
      toast.error(err.message || 'Reopen request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draftId]: null }));
    }
  }

  async function handleSync(silent: boolean = false) {
    if (syncInProgressRef.current) {
      if (!silent) toast.info('A wire scan is already running.');
      return;
    }

    syncInProgressRef.current = true;
    try {
      if (!silent) setSyncing(true);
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
        const message = json.error || 'Failed to trigger news sync.';
        if (!silent) toast.error(message);
        else console.error('[Auto-Fetch] Wire scan failed:', message);
      } else {
        if (!silent) {
          toast.success(json.message || 'RSS feeds checked and new drafts generated!');
        } else if (json.result?.made > 0) {
          toast.info(`🔄 Auto-Rewrite: Added ${json.result.made} new stories to Rewrite News.`);
        }
        await loadDrafts();
      }
    } catch (err) {
      if (!silent) toast.error('Sync network request failed.');
      else console.error('[Auto-Fetch] Wire scan request failed:', err);
    } finally {
      syncInProgressRef.current = false;
      if (!silent) setSyncing(false);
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
          editedCategory: editedCategories[draft.id] || draft.category,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to publish story.');
      } else {
        toast.success(`Published successfully: "${json.article?.title || 'Story'}"`);
        await loadDrafts();
      }
    } catch (err) {
      toast.error('Approval request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draft.id]: null }));
    }
  }

  async function handlePublishNow(draft: AIDraft) {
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
          action: 'publish_now',
          draftId: draft.id,
          editedTitle: editedTitles[draft.id] || draft.source_title,
          editedSummary: editedSummaries[draft.id] || draft.summary,
          editedCategory: editedCategories[draft.id] || draft.category,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to publish story.');
      } else {
        toast.success(`⚡ Published Live immediately: "${json.article?.title || 'Story'}"`);
        setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
        setCounts((c) => ({ ...c, pending: Math.max(0, c.pending - 1), approved: c.approved + 1 }));
      }
    } catch (err) {
      toast.error('Publish request failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [draft.id]: null }));
    }
  }

  async function handleScheduleAutoApprove(draft: AIDraft) {
    try {
      setActionLoading((prev) => ({ ...prev, [draft.id]: 'schedule_auto' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'schedule_auto_approve',
          draftId: draft.id,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to schedule auto-approval.');
      } else {
        toast.success(json.message || '⚡ Auto-approved! Goes live in 5 minutes (email alert dispatched).');
        await loadDrafts();
      }
    } catch (err) {
      toast.error('Schedule request failed.');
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
        toast.info('Story removed from queue.');
        invalidateDraftCache();
        await loadDrafts(true);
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

  async function handleRewriteDraftWithAI(draft: AIDraft) {
    try {
      setActionLoading((prev) => ({ ...prev, [draft.id]: 'rewrite_ai' }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        toast.error('Session expired. Please log in.');
        return;
      }

      const toastId = toast.loading('Gemini AI is comprehending the story and rewriting in simple words...');
      const res = await fetch('/api/newsroom/rewrite-all', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          title: editedTitles[draft.id] !== undefined ? editedTitles[draft.id] : draft.source_title,
          excerpt: editedSummaries[draft.id] !== undefined ? editedSummaries[draft.id] : draft.summary,
          content: draft.summary,
          category: editedCategories[draft.id] || draft.category,
          district: editedDistricts[draft.id] !== undefined ? editedDistricts[draft.id] : draft.district,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to rewrite draft', { id: toastId });
        return;
      }

      if (data.title) {
        setEditedTitles((prev) => ({ ...prev, [draft.id]: data.title }));
      }
      if (data.excerpt) {
        setEditedSummaries((prev) => ({ ...prev, [draft.id]: data.excerpt }));
      }
      if (data.suggestedCategory) {
        setEditedCategories((prev) => ({ ...prev, [draft.id]: data.suggestedCategory }));
      }
      if (data.suggestedDistrict) {
        setEditedDistricts((prev) => ({ ...prev, [draft.id]: data.suggestedDistrict }));
      }
      setEditingDraftId(draft.id);
      toast.success('✨ News understood and rewritten in simple, original words!', { id: toastId });
    } catch (err) {
      toast.error('Network error while rewriting draft.');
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

  async function handleRewriteAllPending() {
    if (counts.pending === 0) {
      toast.warning('No pending drafts to rewrite.');
      return;
    }

    const ok = window.confirm(
      `Synthesize and rewrite all ${counts.pending} pending stories into 100% original KJCPL reporting?\n\nThis will:\n1. Rewrite every wire title into an original, distinctive broadsheet headline.\n2. Expand all 1-line wire summaries into complete 4-paragraph investigative news articles.\n3. Eliminate 100% of copied text and plagiarism.`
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
        body: JSON.stringify({ action: 'rewrite_all_pending' }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to rewrite pending drafts.');
      } else {
        if (json.rewriteFailureCount > 0) {
          json.count > 0
            ? toast.warning(json.message || `Rewrote ${json.count} stories; some rewrites failed.`)
            : toast.error(json.message || 'Gemini could not rewrite the pending stories.');
        } else if (json.staleCount > 0) {
          toast.warning(json.message);
        } else if (json.count > 0) {
          toast.success(json.message || `Rewrote and expanded ${json.count} stories into original journalism!`);
        } else {
          toast.info(json.message || 'No recent pending stories were available to rewrite.');
        }
        invalidateDraftCache();
        await loadDrafts(true);
      }
    } catch (err) {
      toast.error('Error during rewriting drafts.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleResetCircuitBreaker() {
    try {
      setIsResettingBreaker(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ action: 'reset_circuit_breaker' }),
      });

      const json = await res.json();
      if (res.ok) {
        toast.success(json.message || '⚡ Gemini AI circuit breaker reset!');
        invalidateDraftCache();
        await loadDrafts(true);
      } else {
        toast.error(json.error || 'Failed to reset circuit breaker.');
      }
    } catch {
      toast.error('Network error resetting circuit breaker.');
    } finally {
      setIsResettingBreaker(false);
    }
  }

  async function handleRunInstantNewsSynthesis() {
    try {
      setIsSynthesizingInstant(true);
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
        body: JSON.stringify({ action: 'instant_news_generate' }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to rewrite pending stories.');
      } else {
        if (json.rewriteFailureCount > 0) {
          json.count > 0
            ? toast.warning(json.message || `Gemini rewrote ${json.count} stories; some rewrites failed.`)
            : toast.error(json.message || 'Gemini could not rewrite the pending stories.');
        } else if (json.staleCount > 0) {
          toast.warning(json.message);
        } else if (json.count > 0) {
          toast.success(json.message || `⚡ Rewrote ${json.count} stories with Gemini AI.`);
        } else {
          toast.info(json.message || 'No recent pending stories were available to rewrite.');
        }
        invalidateDraftCache();
        await loadDrafts(true);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error during AI rewriting.');
    } finally {
      setIsSynthesizingInstant(false);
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

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to update auto-approval mode.');
        return;
      }
      if (Boolean(json.enabled) !== nextState) {
        throw new Error('The server did not confirm the requested auto-approval mode.');
      }

      setAutoApprovalEnabled(Boolean(json.enabled));
      window.dispatchEvent(new Event('newsroom:auto-approval-changed'));
      if (json.enabled) {
        toast.info('⚡ Auto-Approve ON — processing queued drafts now...');
        try {
          const latestRes = await fetch('/api/newsroom/ai-drafts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${sessionData.session.access_token}`,
            },
            body: JSON.stringify({ action: 'process_news_latest_auto_approval', limit: 1 }),
          });
          const latestJson = await latestRes.json().catch(() => ({}));
          if (!latestRes.ok) {
            toast.error(latestJson.error || 'Auto-approve is on, but News Latest could not be processed.');
          } else if (latestJson.queued > 0) {
            toast.success(latestJson.messages?.[latestJson.messages.length - 1] || 'A fresh News Latest story entered Auto-approving.');
          } else if (latestJson.emailFailures > 0) {
            toast.error(latestJson.messages?.[latestJson.messages.length - 1] || 'The story was held because its email alert could not be sent.');
          } else if (latestJson.failed > 0) {
            toast.warning(latestJson.messages?.[latestJson.messages.length - 1] || 'No story was auto-approved; check the rewrite result.');
          } else if (latestJson.messages?.[0]) {
            toast.info(latestJson.messages[0]);
          }
        } catch (error) {
          console.error('Could not automatically process News Latest:', error);
          toast.error('Auto-approve is on, but News Latest could not be processed.');
        }

        const batchRes = await fetch('/api/newsroom/ai-drafts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ action: 'run_auto_approve_batch', limit: 10 }),
        });
        const batchJson = await batchRes.json().catch(() => ({}));
        if (!batchRes.ok) {
          toast.error(batchJson.error || 'Auto-approve is on, but the queue could not be processed.');
        } else if (batchJson.publishedCount > 0) {
          toast.success(batchJson.message || `⚡ Auto-approved ${batchJson.publishedCount} stories live!`);
        } else {
          toast.info(batchJson.message || 'Auto-approve is enabled. No stories were published in this queue check.');
        }
        invalidateDraftCache();
        await loadDrafts(true);
      } else {
        invalidateDraftCache();
        toast.info('✋ Manual Review Mode ENABLED: Stories wait in queue for your review.');
      }
    } catch (err) {
      console.error('Failed to change auto-approval mode:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to change auto-approval mode.');
    } finally {
      setIsTogglingAutoApproval(false);
    }
  }

  async function handleToggleAutoFb(nextState: boolean) {
    try {
      setIsTogglingAutoFb(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push('/login');
        return;
      }

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'toggle_auto_fb',
          enabled: nextState,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || 'Failed to update Auto-FB mode.');
        return;
      }

      setAutoFbEnabled(Boolean(json.enabled));
      invalidateDraftCache();
      if (json.enabled) {
        toast.success('📘 Auto-FB ENABLED: AI-published stories will post to Facebook automatically.');
      } else {
        toast.info('📘 Auto-FB PAUSED: Stories will not auto-post to Facebook.');
      }
    } catch {
      toast.error('Failed to change Auto-FB mode.');
    } finally {
      setIsTogglingAutoFb(false);
    }
  }

  async function handleAutoApproveAllNow() {
    if (counts.pending === 0) {
      toast.warning('No pending drafts to approve.');
      return;
    }

    const ok = window.confirm(
      `⚡ Auto-Approve all ${counts.pending} pending stories?\n\nThey will be scheduled to display live on the website in 5 minutes with a live countdown timer.\nImmediate email notifications will be sent to hafezzargar987@gmail.com.`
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
        toast.success(json.message || `⚡ Auto-approved ${json.count} stories! They will go live in 5 minutes.`);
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


  const [drawerLang, setDrawerLang] = useState<'en' | 'hi' | 'ur'>('en');

  const filteredDrafts = drafts.filter((d) => {
    if (activeTab === 'auto_approving') {
      const claims = d.claims;
      return Boolean(claims && typeof claims === 'object' && !Array.isArray(claims) && claims.auto_approved && claims.scheduled_live_at);
    }
    if (activeTab === 'pending') {
      if (d.status !== 'pending' && d.status !== 'ready') return false;
      if (d.status === 'pending' && d.claims?.auto_approved) return false;
    } else if (d.status !== activeTab) {
      return false;
    }
    return true;
  });

  const activeDraft = drafts.find((d) => d.id === selectedDraftId) || filteredDrafts[0] || null;

  return (
    <div className="mx-auto max-w-7xl px-2 py-2 sm:px-3 sm:py-3 space-y-4">
      {/* 1. Compact Single-Row AI Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/80 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* AI rewrite button; approval is blocked if Gemini cannot complete the rewrite. */}
          <button
            type="button"
            onClick={() => setShowInstantNewsModal(true)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer shadow-xs border whitespace-nowrap ${
              geminiStatus?.isWorking === false
                ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-500/60 text-amber-900 dark:text-amber-300 hover:bg-amber-200'
                : 'bg-gradient-to-r from-cyan-50 via-white to-emerald-50 dark:from-cyan-950/90 dark:via-slate-900 dark:to-emerald-950/90 border-cyan-400 dark:border-cyan-500/50 hover:border-cyan-500'
            }`}
            title="Rewrite pending stories with Gemini before approval"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                geminiStatus?.isWorking === false ? 'bg-amber-400' : 'bg-cyan-400'
              }`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${
                geminiStatus?.isWorking === false ? 'bg-amber-500' : 'bg-cyan-400'
              }`}></span>
            </span>
            <span className="font-extrabold text-slate-950 dark:text-cyan-200">⚡ AI Rewrite</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono uppercase font-black ${
              geminiStatus?.isWorking === false ? 'bg-amber-200/80 dark:bg-amber-900/80 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60' : 'bg-cyan-100 dark:bg-cyan-900/60 text-cyan-950 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-700/60'
            }`}>
              {geminiStatus?.isWorking === false ? 'Unavailable' : 'Gemini'}
            </span>
          </button>

          {/* Manual / Auto-Approve Switch */}
          <div className="flex items-center rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 text-[11px] whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleToggleAutoApproval(false)}
              disabled={isTogglingAutoApproval}
              className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer disabled:opacity-50 ${
                !autoApprovalEnabled
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Manual mode: All stories wait in queue for your editorial review"
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => handleToggleAutoApproval(true)}
              disabled={isTogglingAutoApproval}
              className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer disabled:opacity-50 flex items-center gap-1 ${
                autoApprovalEnabled
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Auto-approve: Automatically verifies and publishes ready/pending stories"
            >
              {isTogglingAutoApproval ? (
                <svg className="w-3 h-3 animate-spin text-white shrink-0" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              ) : (
                <span>⚡</span>
              )}
              <span>{isTogglingAutoApproval ? 'Saving...' : 'Auto-approve'}</span>
            </button>
          </div>

          {/* Auto-Post to Facebook Toggle */}
          <button
            type="button"
            onClick={() => handleToggleAutoFb(!autoFbEnabled)}
            disabled={isTogglingAutoFb}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer border disabled:opacity-50 whitespace-nowrap ${
              autoFbEnabled
                ? 'bg-blue-600 border-blue-500 text-white shadow-xs hover:bg-blue-500'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
            }`}
            title="Toggle automatic Facebook posting whenever AI publishes a story"
          >
            <span>📘</span>
            <span>{isTogglingAutoFb ? 'Saving...' : autoFbEnabled ? 'Auto-FB: ON' : 'Auto-FB: OFF'}</span>
          </button>

          {/* Rewrite & Expand All (Zero Copied Content) */}
          <button
            type="button"
            onClick={handleRewriteAllPending}
            disabled={syncing || counts.pending === 0}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 hover:border-cyan-400 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shadow-2xs"
            title="Rewrite all wire headlines into original broadsheet headlines and expand 1-line wire stubs into complete 4-paragraph news stories."
          >
            <span>✨</span>
            <span>Rewrite All</span>
          </button>

          {/* Inside the Machine Pipeline Inspector Trigger */}
          <button
            type="button"
            onClick={() => setShowMachineInspector(true)}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 hover:border-emerald-400 transition cursor-pointer whitespace-nowrap shadow-2xs"
            title="Inspect what is happening inside the machine (visual graph, live activity, and backend telemetry)"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>Inside Machine</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="auto-fetch-wire-interval" className="hidden sm:inline text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Auto-Fetch Wire
          </label>
          <select
            id="auto-fetch-wire-interval"
            value={autoFetchInterval}
            onChange={(e) => {
              const val = Number(e.target.value);
              setAutoFetchInterval(val);
              try {
                localStorage.setItem('kjin_auto_fetch_interval', String(val));
              } catch {}
              toast.info(val === 0
                ? 'Automatic News Latest refresh is off.'
                : `News Latest will refresh every ${val >= 60 ? `${val / 60} hour(s)` : `${val} minute(s)`}. This does not rewrite or approve stories.`);
            }}
            title="Refresh only the News Latest feed list. Stories are not rewritten, approved, or rejected automatically."
            className="rounded-lg border border-cyan-300 dark:border-cyan-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer shadow-2xs"
          >
            <option value={1}>Every 1 minute</option>
            <option value={2}>Every 2 minutes</option>
            <option value={3}>Every 3 minutes</option>
            <option value={4}>Every 4 minutes</option>
            <option value={5}>Every 5 minutes</option>
            <option value={10}>Every 10 minutes (Default)</option>
            <option value={60}>Every 1 hour</option>
            <option value={120}>Every 2 hours</option>
            <option value={180}>Every 3 hours</option>
            <option value={240}>Every 4 hours</option>
            <option value={300}>Every 5 hours</option>
            <option value={600}>Every 10 hours</option>
            <option value={0}>Off</option>
          </select>

          {/* More Actions Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 whitespace-nowrap shadow-2xs"
            >
              <span>••• More</span>
            </button>

            {showMoreMenu && (
              <div
                className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 backdrop-blur-md shadow-2xl py-1 z-30 text-xs"
                onMouseLeave={() => setShowMoreMenu(false)}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowMachineInspector(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center gap-2 cursor-pointer font-medium"
                >
                  <span>⚙️</span> Inside the Machine (Graph & Logs)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowRuralIngest(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 cursor-pointer"
                >
                  <span>📱</span> Ingest Facebook / Rural Wire
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleSync(false);
                  }}
                  disabled={syncing}
                  className="w-full text-left px-3.5 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>📡</span> {syncing ? 'Scanning...' : 'Scan Live Wires Now'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleRewriteAllPending();
                  }}
                  disabled={syncing}
                  className="w-full text-left px-3.5 py-2 text-cyan-600 dark:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-cyan-700 dark:hover:text-cyan-200 flex items-center gap-2 cursor-pointer disabled:opacity-50 font-medium"
                >
                  <span>✨</span> Rewrite All to Original (0% Copied)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleConvertAllToDraftArticles();
                  }}
                  disabled={actionLoading['all'] === 'convert_to_draft'}
                  className="w-full text-left px-3.5 py-2 text-slate-300 hover:bg-slate-800/80 hover:text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>📥</span> Move All to Pending Drafts
                </button>
                {counts.pending > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleAutoApproveAllNow();
                    }}
                    className="w-full text-left px-3.5 py-2 text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-emerald-950/40 flex items-center gap-2 cursor-pointer border-t border-slate-200 dark:border-slate-800/80 font-medium"
                  >
                    <span>⚡</span> Auto-Approve All Pending
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 1.1 Gemini Status Alert Banner (Shown when Gemini is in cooldown or quota limited) */}
      {geminiStatus && !geminiStatus.isWorking && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center gap-3.5 shadow-sm">
          <div className="flex items-start gap-3 flex-1">
            <span className="text-xl">⚠️</span>
            <div className="flex-1">
              <p className="font-bold text-amber-900 dark:text-amber-300 text-sm flex items-center gap-2 flex-wrap">
                <span>Google Gemini AI is currently resting</span>
                {geminiStatus.remainingMinutes ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/80 border border-amber-300 dark:border-amber-700/60 font-mono text-amber-900 dark:text-amber-200 font-bold">
                    {geminiStatus.remainingMinutes >= 60
                      ? `${Math.floor(geminiStatus.remainingMinutes / 60)}h ${geminiStatus.remainingMinutes % 60}m`
                      : `${geminiStatus.remainingMinutes}m`}{' '}
                    cooldown remaining
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-amber-800 dark:text-amber-200/90 text-xs leading-relaxed">
                <strong>AI rewriting is unavailable.</strong> Stories will remain out of approval and publication until Gemini is available.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <select
              aria-label="Set Gemini cooldown duration"
              value={geminiCooldownMinutes}
              onChange={async (e) => {
                const mins = Number(e.target.value);
                if (!mins) return;
                setGeminiCooldownMinutes(mins);
                try {
                  const { data: sessionData } = await supabase.auth.getSession();
                  if (!sessionData.session) return;
                  const res = await fetch('/api/newsroom/youtube/settings', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${sessionData.session.access_token}`,
                    },
                    body: JSON.stringify({ gemini_cooldown_minutes: mins }),
                  });
                  const json = await res.json();
                  if (res.ok) {
                    toast.success(`Cooldown updated to ${mins >= 60 ? `${mins / 60}h` : `${mins}m`}.`);
                    invalidateDraftCache();
                    await loadDrafts(true);
                  } else {
                    toast.error(json.error || 'Failed to update cooldown.');
                  }
                } catch {
                  toast.error('Failed to update cooldown.');
                }
              }}
              className="rounded-xl border border-amber-300 dark:border-amber-600/50 bg-white dark:bg-slate-950 text-amber-900 dark:text-amber-200 font-semibold text-xs px-2.5 py-2 outline-none cursor-pointer shadow-2xs"
            >
              <option value={2}>2 min</option>
              <option value={5}>5 min</option>
              <option value={10}>10 min</option>
              <option value={20}>20 min</option>
              <option value={30}>30 min</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={240}>4 hours</option>
              <option value={300}>5 hours</option>
              <option value={720}>12 hours</option>
              <option value={1500}>25 hours</option>
            </select>
            <button
              type="button"
              onClick={handleResetCircuitBreaker}
              disabled={isResettingBreaker}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Reset Gemini circuit breaker and resume AI calls immediately"
            >
              {isResettingBreaker ? 'Resetting...' : '⚡ Resume Gemini AI Now'}
            </button>
            <button
              type="button"
              onClick={() => setShowInstantNewsModal(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition text-xs cursor-pointer shrink-0 shadow-md flex items-center gap-1.5"
            >
              <span>See What AI Is Doing</span>
              <span>➔</span>
            </button>
          </div>
        </div>
      )}

      {/* Migration Notice if Needed */}
      {!tableReady && (
        <div className="rounded-2xl border border-amber-800/60 bg-amber-950/30 p-5 text-amber-200 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <span>⚠️</span> Database Table Required
          </div>
          <p className="text-xs text-amber-300/80">
            The ai_drafts table needs to be created in your Supabase database before drafts can be managed.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => copyToClipboard(migrationSql)}
              className="rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold px-3 py-1.5 text-xs transition cursor-pointer"
            >
              {copiedSql ? '✓ Copied SQL' : 'Copy Migration SQL'}
            </button>
          </div>
        </div>
      )}

      {/* 2. Tabs in Autonomous Work Order */}
      <div className="flex flex-wrap gap-2.5">
        {/* Tab 0: Latest News */}
        <button
          type="button"
          onClick={() => setActiveTab('latest')}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'latest'
              ? 'bg-white dark:bg-slate-800 border-cyan-500 text-slate-900 dark:text-white shadow-xs ring-1 ring-cyan-400/30'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-cyan-500 shrink-0">📡</span>
            <span className="text-xs sm:text-sm font-semibold truncate">News Latest</span>
          </div>
        </button>

        {/* Tab 1: Rewrite News */}
        <button
          type="button"
          onClick={() => {
            invalidateDraftCache('pending');
            setActiveTab('pending');
          }}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'pending'
              ? 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-400/30'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <span className="text-xs sm:text-sm font-semibold truncate">Rewrite News</span>
          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0">
            {counts.rewrite_news ?? counts.pending + counts.ready}
          </span>
        </button>

        {/* Tab 2: Scheduled auto-approval countdown */}
        <button
          type="button"
          onClick={() => setActiveTab('auto_approving')}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'auto_approving'
              ? 'bg-white dark:bg-slate-800 border-amber-500 text-slate-900 dark:text-white shadow-xs ring-1 ring-amber-500/50'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-amber-500 shrink-0">⏱️</span>
            <span className="text-xs sm:text-sm font-semibold truncate">Auto-approving</span>
          </div>
          <span className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold border shrink-0 ${
            (counts.auto_approving || 0) > 0
              ? 'bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60 animate-pulse'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}>
            {counts.auto_approving || 0}
          </span>
        </button>

        {/* Tab 3: AI History (Approved & Published) */}
        <button
          type="button"
          onClick={() => setActiveTab('approved')}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'approved'
              ? 'bg-white dark:bg-slate-800 border-emerald-500 text-slate-900 dark:text-white shadow-xs ring-1 ring-emerald-500/50'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <span className="text-xs sm:text-sm font-semibold truncate">AI History</span>
          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0">
            {counts.approved}
          </span>
        </button>

        {/* Tab 4: Rejected */}
        <button
          type="button"
          onClick={() => setActiveTab('rejected')}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'rejected'
              ? 'bg-white dark:bg-slate-800 border-rose-500 text-slate-900 dark:text-white shadow-xs ring-1 ring-rose-500/50'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <span className="text-xs sm:text-sm font-semibold truncate">Rejected</span>
          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0">
            {counts.rejected}
          </span>
        </button>

        {/* Tab 5: Wire & Sources */}
        <button
          type="button"
          onClick={() => setActiveTab('wire')}
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[140px] ${
            activeTab === 'wire'
              ? 'bg-white dark:bg-slate-800 border-cyan-500 text-slate-900 dark:text-white shadow-xs ring-1 ring-cyan-500/50'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-cyan-500 shrink-0">📡</span>
            <span className="text-xs sm:text-sm font-semibold truncate">Wire &amp; Sources</span>
          </div>
          <span className="rounded-lg bg-cyan-50 dark:bg-cyan-950/80 text-cyan-700 dark:text-cyan-300 px-2 py-0.5 font-mono text-xs font-bold border border-cyan-200 dark:border-cyan-800 shrink-0">
            Sources
          </span>
        </button>
      </div>

      {/* 3. Subtext below tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <p className="italic">
          {activeTab === 'latest' && 'Live dispatches from source website feeds before AI check.'}
          {activeTab === 'pending' && 'Research and rewritten stories, including stories ready for editorial approval.'}
          {activeTab === 'auto_approving' && 'Stories are scheduled to publish live when their countdown expires.'}
          {activeTab === 'approved' && 'AI History: Stories checked, rewritten (0% copy), and published live by AI.'}
          {activeTab === 'rejected' && 'Dismissed or skipped stories.'}
          {activeTab === 'wire' && 'Register news sources and assign districts. This page does not search for or generate news.'}
        </p>

        {(activeTab !== 'wire' && activeTab !== 'latest') && (
          <div className="relative w-full sm:w-72">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search headline, source, city..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 pl-8 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none shadow-2xs"
            />
            <span className="absolute left-2.5 top-2 text-slate-400 dark:text-slate-500">🔍</span>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4. Story Cards List or Wire & Sources Workspace */}
      {activeTab === 'wire' ? (
        <SourceManagerWorkspace embedded />
      ) : activeTab === 'latest' ? (
        <RawSourcesWorkspace autoFetchInterval={autoFetchInterval} />
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-100 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filteredDrafts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-12 text-center text-slate-500 dark:text-slate-400 space-y-2">
          <p className="text-2xl">📭</p>
          <p className="text-sm font-semibold text-slate-300">
            No stories in             {activeTab === 'pending' ? 'Rewrite News' : activeTab === 'auto_approving' ? 'Auto-approving queue' : activeTab === 'approved' ? 'AI History' : 'Rejected'}
          </p>
          <p className="text-xs text-slate-500">
            {activeTab === 'pending'
              ? 'New research and wire stories appear here for rewriting or editorial approval.'
              : activeTab === 'auto_approving'
              ? 'Eligible rewritten stories publish automatically after a 3-minute countdown.'
              : 'AI-processed stories will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDrafts.map((draft) => {
            const aiEval = getDraftAiEvaluation(draft);
            const hasDuplicate = draft.claims?.is_duplicate;
            const hasImage = Boolean(draft.claims?.has_image || draft.claims?.featured_image_url);
            const isConverting = actionLoading[draft.id] === 'convert_with_gemini';
            const isApproving = actionLoading[draft.id] === 'approve';
            const isRejecting = actionLoading[draft.id] === 'reject';
            const isReopening = actionLoading[draft.id] === 'reopen';

            return (
              <div
                key={draft.id}
                onClick={() => {
                  setSelectedDraftId(draft.id);
                  setIsDrawerOpen(true);
                }}
                className="group relative rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-5 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs transition cursor-pointer space-y-3"
              >
                {/* Top Row: Pills & Date */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {aiEval?.editorialPriority === 'P1_JAMMU_KASHMIR' && (
                      <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 font-bold font-mono">
                        🏔️ P1: J&K Regional
                      </span>
                    )}
                    {aiEval?.editorialPriority === 'P2_NATIONAL_ACCIDENTS' && (
                      <span className="rounded-md bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 font-bold font-mono">
                        🚨 P2: National Accident/Safety
                      </span>
                    )}
                    {aiEval?.editorialPriority === 'P3_STRATEGIC_INDIA_CHINA' && (
                      <span className="rounded-md bg-rose-50 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 px-2 py-0.5 font-bold font-mono">
                        🛡️ P3: India-China &amp; Border
                      </span>
                    )}
                    {aiEval?.editorialPriority === 'P4_INTERNATIONAL' && (
                      <span className="rounded-md bg-blue-50 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 px-2 py-0.5 font-bold font-mono">
                        🌐 P4: International Wire
                      </span>
                    )}
                    <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {draft.source_name || 'KJCPL Wire'}
                    </span>
                    {draft.status === 'ready' && (
                      <span className="rounded-md bg-cyan-50 dark:bg-cyan-950/70 px-2 py-0.5 font-semibold text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/60">
                        Researched · Ready for review
                      </span>
                    )}
                    {draft.district && (
                      <span className="rounded-md bg-cyan-50 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/60 px-2 py-0.5 font-medium capitalize">
                        📍 {draft.district}
                      </span>
                    )}
                    <span className={`rounded-md px-2 py-0.5 font-medium border ${
                      draft.category?.toLowerCase().includes('international')
                        ? 'bg-blue-50 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60'
                        : draft.category?.toLowerCase().includes('national')
                        ? 'bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40'
                    }`}>
                      {draft.category || 'General'}
                    </span>
                  </div>

                  {draft.published_at && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(draft.published_at).toLocaleString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>

                {/* Headline */}
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition leading-snug">
                  {draft.source_title}
                </h3>

                {/* Excerpt / Summary */}
                {draft.summary && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {draft.summary}
                  </p>
                )}

                {/* Bottom Row: Badges & Tab Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/60">
                  {/* Badges: Languages, Duplicate, Image, Quality */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Language Badge */}
                    <span className="rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                      EN{draft.summary_hi ? ' • HI' : ''}{draft.summary_ur ? ' • UR' : ''}
                    </span>

                    {/* Duplicate Badge */}
                    {hasDuplicate ? (
                      <span className="rounded-md bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                        ⚠️ Possible duplicate
                      </span>
                    ) : (
                      <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                        ✓ No duplicate
                      </span>
                    )}

                    {/* Image Badge */}
                    {hasImage ? (
                      <span className="rounded-md bg-sky-50 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                        ✓ Image ok
                      </span>
                    ) : (
                      <span className="rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                        📷 Need image
                      </span>
                    )}

                    {/* Quality Check Badge */}
                    {aiEval && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                          aiEval.passed
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50'
                            : 'bg-rose-50 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                        }`}
                      >
                        {aiEval.passed ? '🛡️ Quality ✓' : '🛡️ Needs review'}
                      </span>
                    )}
                  </div>

                  {/* Actions (One Primary per Tab) */}
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {draft.status === 'pending' && activeTab === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isRejecting || isConverting}
                          onClick={() => handleReject(draft.id)}
                          className="rounded-xl border border-rose-800/70 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 font-semibold px-3 py-1.5 text-xs transition cursor-pointer disabled:opacity-50"
                          title="Remove unwanted story from pending queue"
                        >
                          {isRejecting ? 'Removing...' : '✕ Remove'}
                        </button>
                        <button
                          type="button"
                          disabled={isConverting}
                          onClick={() => handleConvertWithGemini(draft.id)}
                          className="rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-3.5 py-1.5 text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                        >
                        <span>✨</span>
                        <span>{isConverting ? 'Converting with Gemini...' : 'Convert with Gemini'}</span>
                      </button>
                      </>
                    )}

                    {activeTab === 'auto_approving' && (() => {
                      const countdown = getDraftCountdown(draft, currentTime);
                      return (
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 text-xs font-mono font-bold text-amber-400 bg-amber-950/80 border border-amber-800/80 px-2.5 py-1 rounded-lg">
                            <span className="inline-block animate-spin text-[11px]">⏱️</span>
                            <span>{Math.floor(countdown.secondsLeft / 60)}m {countdown.secondsLeft % 60}s</span>
                          </span>
                          <button
                            type="button"
                            disabled={isRejecting}
                            onClick={() => handleReject(draft.id)}
                            className="rounded-xl border border-rose-800/80 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 font-semibold px-2.5 py-1 text-xs transition cursor-pointer disabled:opacity-50"
                            title="Cancel auto-publish"
                          >
                            ✕ Cancel
                          </button>
                        </div>
                      );
                    })()}

                    {draft.status === 'ready' && activeTab === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={isRejecting}
                          onClick={() => handleReject(draft.id)}
                          className="rounded-xl border border-rose-800/80 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 font-semibold px-3 py-1.5 text-xs transition cursor-pointer disabled:opacity-50"
                        >
                          {isRejecting ? 'Rejecting...' : '✕ Reject'}
                        </button>
                        <button
                          type="button"
                          disabled={isApproving}
                          onClick={() => handleApprove(draft)}
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-1.5 text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-sm"
                        >
                          <span>✓</span>
                          <span>{isApproving ? 'Publishing...' : 'Approve'}</span>
                        </button>
                      </>
                    )}

                    {activeTab === 'approved' && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 px-2.5 py-0.5 font-bold shadow-2xs">
                          ✓ Auto-Published
                        </span>
                        <span className="rounded-full bg-cyan-100 dark:bg-cyan-950/80 border border-cyan-300 dark:border-cyan-700/60 text-cyan-800 dark:text-cyan-300 px-2.5 py-0.5 font-bold shadow-2xs">
                          ✓ 0% Copy Verified
                        </span>
                        {draft.reviewed_by && (
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-300 px-2.5 py-0.5 font-semibold shadow-2xs">
                            🤖 {draft.reviewed_by}
                          </span>
                        )}
                        {draft.source_url && (
                          <a
                            href={draft.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-cyan-800 dark:text-cyan-300 hover:text-cyan-900 dark:hover:text-cyan-200 px-2.5 py-0.5 font-bold transition inline-flex items-center gap-1 shadow-2xs"
                            title={draft.source_url}
                          >
                            <span>🔗</span>
                            <span>Source</span>
                          </a>
                        )}
                      </div>
                    )}

                    {activeTab === 'rejected' && (
                      <button
                        type="button"
                        disabled={isReopening}
                        onClick={() => handleReopen(draft.id)}
                        className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3.5 py-1.5 text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <span>↩</span>
                        <span>{isReopening ? 'Restoring...' : 'Restore to Ready'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Pagination Footer (Matching Articles & Stories Pattern) */}
      {!loading && filteredDrafts.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none cursor-pointer shadow-2xs"
            >
              {[10, 20, 30, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span>stories per page</span>
            <span className="text-slate-400 dark:text-slate-500 ml-2">
              (Showing {Math.min((page - 1) * pageSize + 1, totalCount || filteredDrafts.length)}–
              {Math.min(page * pageSize, totalCount || filteredDrafts.length)} of {totalCount || filteredDrafts.length})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
            >
              Previous
            </button>

            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                let pageNum = idx + 1;
                if (totalPages > 5) {
                  if (page > 3) {
                    pageNum = page - 2 + idx;
                  }
                  if (pageNum > totalPages) {
                    pageNum = totalPages - 4 + idx;
                  }
                }
                if (pageNum < 1 || pageNum > totalPages) return null;

                const isCurrent = pageNum === page;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setPage(pageNum)}
                    className={`min-w-[32px] h-8 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      isCurrent
                        ? 'bg-cyan-500 text-slate-950 font-bold shadow-xs'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 shadow-2xs'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* 6. Slide-Over Detail Drawer (Inspector) */}
      {isDrawerOpen && activeDraft && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsDrawerOpen(false)}
          />

          {/* Drawer Pane */}
          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-6 shadow-2xl flex flex-col justify-between">
            <div className="space-y-6">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-wider text-slate-500 font-mono">
                    Story Inspector
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    activeDraft.status === 'pending'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300'
                      : activeDraft.status === 'ready'
                      ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300'
                      : activeDraft.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
                  }`}>
                    {activeDraft.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionLoading[activeDraft.id] === 'convert_with_gemini'}
                    onClick={async () => {
                      await handleConvertWithGemini(activeDraft.id);
                    }}
                    className="rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white font-bold px-3 py-1.5 text-xs transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5 shadow-sm"
                  >
                    {actionLoading[activeDraft.id] === 'convert_with_gemini' ? (
                      <svg className="w-3.5 h-3.5 animate-spin text-white shrink-0" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    ) : (
                      <span>✨</span>
                    )}
                    <span>{actionLoading[activeDraft.id] === 'convert_with_gemini' ? 'AI Writing Full Article...' : 'AI Write Full Article (3+ Paragraphs)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Visible AI Writing Loader Banner inside Story Inspector */}
              {actionLoading[activeDraft.id] === 'convert_with_gemini' && (
                <div className="rounded-xl border border-purple-500/40 bg-purple-50 dark:bg-purple-950/50 px-4 py-3 flex items-center gap-3 animate-pulse">
                  <svg className="w-5 h-5 animate-spin text-purple-600 dark:text-purple-400 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <div className="text-xs">
                    <p className="font-bold text-purple-900 dark:text-purple-200">AI is rewriting Headline, Lead Summary & Full Article Body...</p>
                    <p className="text-purple-700 dark:text-purple-300/80">Polishing vocabulary, stripping source clutter, and translating to Hindi & Urdu.</p>
                  </div>
                </div>
              )}

              {/* Source & Original URL */}
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-200">{activeDraft.source_name}</span>
                  {activeDraft.district && (
                    <span className="capitalize text-cyan-600 dark:text-cyan-400 font-medium">📍 {activeDraft.district}</span>
                  )}
                </div>
                {activeDraft.source_url && (
                  <a
                    href={activeDraft.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-medium"
                  >
                    <span>Original Source</span>
                    <span>↗</span>
                  </a>
                )}
              </div>

              {/* Editable Headline */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Headline
                </label>
                <input
                  type="text"
                  value={
                    editingDraftId === activeDraft.id
                      ? editedTitles[activeDraft.id] ?? activeDraft.source_title
                      : activeDraft.source_title
                  }
                  onChange={(e) => {
                    setEditingDraftId(activeDraft.id);
                    setEditedTitles((p) => ({ ...p, [activeDraft.id]: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none shadow-2xs"
                />
              </div>

              {/* Category Dropdown */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Category
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    International • National • Local News
                  </span>
                </div>
                <select
                  value={editedCategories[activeDraft.id] ?? activeDraft.category ?? 'International'}
                  onChange={(e) => {
                    setEditingDraftId(activeDraft.id);
                    setEditedCategories((p) => ({ ...p, [activeDraft.id]: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none cursor-pointer shadow-2xs"
                >
                  <option value="International">🌍 International (World, Foreign & Global News)</option>
                  <option value="National">🇮🇳 National (India, Union Affairs & National News)</option>
                  <option value="Local News">🏔️ Local News (Jammu & Kashmir Ground Bureau)</option>
                  <option value="Politics">Politics (Governance & Assemblies)</option>
                  <option value="Economy">Economy (Business, Markets & Trade)</option>
                  <option value="Science & Technology">Science & Technology (Innovation & Digital)</option>
                  <option value="Sports">Sports (Athletics & Regional)</option>
                  <option value="Culture">Culture (Heritage & Arts)</option>
                  <option value="Investigation">Investigation (Accountability Reporting)</option>
                </select>
              </div>

              {/* Lead Summary / Excerpt */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Lead Summary / Excerpt
                </label>
                <textarea
                  rows={2}
                  value={
                    editingDraftId === activeDraft.id && editedSummaries[activeDraft.id] !== undefined
                      ? editedSummaries[activeDraft.id].slice(0, 280)
                      : (activeDraft.claims?.excerpt || activeDraft.summary?.slice(0, 250) || '')
                  }
                  onChange={(e) => {
                    setEditingDraftId(activeDraft.id);
                  }}
                  readOnly
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300 font-sans"
                  placeholder="Lead summary preview..."
                />
              </div>

              {/* Language Switcher Tabs & In-Depth Body */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      In-Depth Article Body (3+ Paragraphs)
                    </label>
                    <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                      ({(editedSummaries[activeDraft.id] ?? activeDraft.summary ?? '').split(/\s+/).filter(Boolean).length} words)
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setDrawerLang('en')}
                      className={`px-2 py-0.5 rounded font-mono font-bold ${
                        drawerLang === 'en' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      English
                    </button>
                    {activeDraft.summary_hi && (
                      <button
                        type="button"
                        onClick={() => setDrawerLang('hi')}
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          drawerLang === 'hi' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        हिंदी
                      </button>
                    )}
                    {activeDraft.summary_ur && (
                      <button
                        type="button"
                        onClick={() => setDrawerLang('ur')}
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          drawerLang === 'ur' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        اردو
                      </button>
                    )}
                  </div>
                </div>

                {/* Short wire 1-line warning */}
                {(editedSummaries[activeDraft.id] ?? activeDraft.summary ?? '').split(/\s+/).filter(Boolean).length < 45 && (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>⚠️ Content is currently a 1-line wire summary. Generate full multi-paragraph article for high traffic.</span>
                    <button
                      type="button"
                      disabled={actionLoading[activeDraft.id] === 'convert_with_gemini'}
                      onClick={() => handleConvertWithGemini(activeDraft.id)}
                      className="shrink-0 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white font-bold px-3 py-1 text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-sm"
                    >
                      <span>✨</span>
                      <span>Generate 3+ Paragraphs</span>
                    </button>
                  </div>
                )}

                {drawerLang === 'en' ? (
                  <textarea
                    rows={6}
                    value={
                      editingDraftId === activeDraft.id
                        ? editedSummaries[activeDraft.id] ?? activeDraft.summary
                        : activeDraft.summary
                    }
                    onChange={(e) => {
                      setEditingDraftId(activeDraft.id);
                      setEditedSummaries((p) => ({ ...p, [activeDraft.id]: e.target.value }));
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs leading-relaxed text-slate-900 dark:text-slate-200 focus:border-cyan-500 focus:outline-none font-sans shadow-2xs"
                  />
                ) : drawerLang === 'hi' ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs leading-relaxed text-slate-800 dark:text-slate-300">
                    {activeDraft.summary_hi}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs leading-relaxed text-slate-800 dark:text-slate-300 font-serif text-right" dir="rtl">
                    {activeDraft.summary_ur}
                  </div>
                )}
              </div>

              {/* 3-Tier AI Inspection Card */}
              {activeDraft.claims?.ai_evaluation && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-slate-200 flex items-center gap-1.5">
                      <span>🛡️</span> Automatic AI Quality Inspection
                    </span>
                    <span className={`font-mono font-bold ${activeDraft.claims.ai_evaluation.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {activeDraft.claims.ai_evaluation.passed ? 'PASSED (100%)' : 'MANUAL REVIEW REQUIRED'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 shadow-2xs">
                      <div className="text-slate-500 dark:text-slate-400">Quality</div>
                      <div className="font-bold text-slate-900 dark:text-slate-200">
                        {activeDraft.claims.ai_evaluation.checks?.quality?.score ?? 100}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 shadow-2xs">
                      <div className="text-slate-500 dark:text-slate-400">Copyright</div>
                      <div className="font-bold text-slate-900 dark:text-slate-200">
                        {activeDraft.claims.ai_evaluation.checks?.copyright?.score ?? 100}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 shadow-2xs">
                      <div className="text-slate-500 dark:text-slate-400">Relevance</div>
                      <div className="font-bold text-slate-900 dark:text-slate-200">
                        {activeDraft.claims.ai_evaluation.checks?.relevance?.score ?? 100}%
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Claims Checklist */}
              {Array.isArray(activeDraft.claims?.original_claims) && activeDraft.claims.original_claims.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Factual Claims Checklist
                  </span>
                  <div className="space-y-1.5">
                    {activeDraft.claims.original_claims.map((claim: string, idx: number) => (
                      <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                        <span className="text-emerald-400">✓</span>
                        <span>{claim}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Drawer Action Footer */}
            <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="rounded-xl border border-slate-800 bg-slate-800/80 hover:bg-slate-800 text-slate-300 font-semibold px-4 py-2 text-xs cursor-pointer"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                {activeDraft.status === 'pending' && (
                  <button
                    type="button"
                    disabled={actionLoading[activeDraft.id] === 'convert_with_gemini'}
                    onClick={async () => {
                      await handleConvertWithGemini(activeDraft.id);
                      setIsDrawerOpen(false);
                    }}
                    className="rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white font-bold px-4 py-2 text-xs transition cursor-pointer disabled:opacity-50"
                  >
                    ✨ Convert with Gemini
                  </button>
                )}

                {activeDraft.status === 'ready' && (
                  <>
                    <button
                      type="button"
                      disabled={actionLoading[activeDraft.id] === 'reject'}
                      onClick={async () => {
                        await handleReject(activeDraft.id);
                        setIsDrawerOpen(false);
                      }}
                      className="rounded-xl border border-rose-800 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 font-semibold px-3.5 py-2 text-xs transition cursor-pointer"
                    >
                      ✕ Reject
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading[activeDraft.id] === 'approve'}
                      onClick={async () => {
                        await handleApprove(activeDraft);
                        setIsDrawerOpen(false);
                      }}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 text-xs transition cursor-pointer"
                    >
                      ✓ Approve and publish
                    </button>
                  </>
                )}

                {activeDraft.status === 'rejected' && (
                  <button
                    type="button"
                    disabled={actionLoading[activeDraft.id] === 'reopen'}
                    onClick={async () => {
                      await handleReopen(activeDraft.id);
                      setIsDrawerOpen(false);
                    }}
                    className="rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-4 py-2 text-xs transition cursor-pointer"
                  >
                    ↩ Restore to Ready
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. Rural Ingest Modal */}
      {showRuralIngest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📱</span> Ingest Rural Facebook / Social Wire
              </h3>
              <button
                type="button"
                onClick={() => setShowRuralIngest(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold">Source Desk / Page</label>
                <input
                  type="text"
                  value={ruralSourceName}
                  onChange={(e) => setRuralSourceName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500 shadow-2xs"
                />
              </div>
              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold">Post URL (Optional)</label>
                <input
                  type="text"
                  value={ruralUrl}
                  onChange={(e) => setRuralUrl(e.target.value)}
                  placeholder="https://facebook.com/..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500 shadow-2xs"
                />
              </div>
              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold">Raw Text / Ground Dispatch</label>
                <textarea
                  rows={4}
                  value={ruralRawText}
                  onChange={(e) => setRuralRawText(e.target.value)}
                  placeholder="Paste the Hindi, Urdu, or English dispatch text here..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 text-slate-900 dark:text-slate-200 focus:outline-none focus:border-cyan-500 leading-relaxed shadow-2xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowRuralIngest(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isIngestingRural || !ruralRawText.trim()}
                onClick={() => handleIngestRuralSocial()}
                className="rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-1.5 text-xs transition disabled:opacity-50"
              >
                {isIngestingRural ? 'Ingesting...' : 'Ingest and Synthesize'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 7. Inside the Machine Pipeline & Telemetry Inspector Modal */}
      <MachineInspectorModal
        isOpen={showMachineInspector}
        onClose={() => setShowMachineInspector(false)}
        autoApprovalEnabled={autoApprovalEnabled}
        autoFetchInterval={autoFetchInterval}
        drafts={drafts}
        counts={counts}
        onSyncNow={async () => {
          await handleSync(false);
        }}
        syncing={syncing}
      />

      {/* 8. Instant News AI Activity & Synthesis Pop-up Modal */}
      <InstantNewsModal
        isOpen={showInstantNewsModal}
        onClose={() => setShowInstantNewsModal(false)}
        geminiStatus={geminiStatus}
        onRunInstantSynthesis={handleRunInstantNewsSynthesis}
        isSynthesizing={isSynthesizingInstant}
      />
    </div>
  );
}
