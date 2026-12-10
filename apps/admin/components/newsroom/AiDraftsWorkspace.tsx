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
import { ArticlesHistoryPanel } from '@/components/newsroom/ArticlesHistoryPanel';
import { DataTable, type Column } from '@/components/DataTable';
import {
  computeNextAutoTakeTargetMs,
  formatTakeCountdown,
  getRemainingSecondsToNextTake,
} from '@/lib/newsroom/auto-approve-timer';

const AUTO_FETCH_INTERVAL_OPTIONS: number[] = [0, 1, 2, 3, 4, 5, 10, 60, 120, 180, 240, 300, 600];
const DRAFT_CACHE_STORAGE_KEY = 'kjcpl_ai_drafts_cache_v2';

interface LinkedArticle {
  id: string;
  title: string;
  slug: string;
  status: string;
  category: string;
  district: string | null;
  featured_image_url?: string | null;
  author_display_name?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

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
  linked_article?: LinkedArticle | null;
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

export function AiDraftsWorkspace({
  defaultTab = 'latest',
}: {
  defaultTab?: 'latest' | 'pending' | 'auto_approving' | 'ready' | 'approved' | 'rejected' | 'wire';
} = {}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<AIDraft[]>([]);
  const [counts, setCounts] = useState<DraftCounts>({ pending: 0, auto_approving: 0, ready: 0, approved: 0, rejected: 0, total: 0 });
  const [historyTotalCount, setHistoryTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [tableReady, setTableReady] = useState(true);
  const [migrationSql, setMigrationSql] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

  // Filters & Search (Work-Order Tabs: Pending -> Approving in 5m -> Ready -> Approved -> Rejected -> Wire & Sources)
  const [activeTab, setActiveTab] = useState<'latest' | 'pending' | 'auto_approving' | 'ready' | 'approved' | 'rejected' | 'wire'>(defaultTab);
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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    const requestedView = params.get('view');
    const requestedStatus = params.get('status');
    const requestedCategory = params.get('category');

    if (
      requestedTab === 'latest' ||
      requestedTab === 'pending' ||
      requestedTab === 'auto_approving' ||
      requestedTab === 'ready' ||
      requestedTab === 'approved' ||
      requestedTab === 'rejected' ||
      requestedTab === 'wire'
    ) {
      if (requestedTab === 'pending') invalidateDraftCache('pending');
      setActiveTab(requestedTab);
    } else if (requestedView === 'articles' || requestedStatus || requestedCategory) {
      setActiveTab('approved');
    } else if (requestedView === 'ai' || requestedView === 'wire') {
      setActiveTab('pending');
    } else {
      setActiveTab(defaultTab);
    }

    const requestedQuery = params.get('q');
    if (requestedQuery) setSearchQuery(requestedQuery);
  }, [defaultTab]);

  useEffect(() => {
    let cancelled = false;
    async function loadHistoryCount() {
      const { count } = await supabase.from('articles').select('id', { count: 'exact', head: true });
      if (!cancelled && count !== null) setHistoryTotalCount(count);
    }
    void loadHistoryCount();
    const onArticlesUpdated = () => void loadHistoryCount();
    window.addEventListener('articles-updated', onArticlesUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('articles-updated', onArticlesUpdated);
    };
  }, []);

  // Rural Facebook & Ground Ingest State
  const [showRuralIngest, setShowRuralIngest] = useState(false);
  const [ruralUrl, setRuralUrl] = useState('');
  const [ruralRawText, setRuralRawText] = useState('');
  const [ruralSourceName, setRuralSourceName] = useState('Facebook (Chenab Valley Desk)');
  const [isIngestingRural, setIsIngestingRural] = useState(false);
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState(false);
  const [autoApproveIntervalMinutes, setAutoApproveIntervalMinutes] = useState<number>(10);
  const [autoApproveDelayMinutes, setAutoApproveDelayMinutes] = useState<number>(5);
  const [lastAutoScanAt, setLastAutoScanAt] = useState<string | null>(null);
  const [nextAutoScanAt, setNextAutoScanAt] = useState<string | null>(null);
  const [isSavingAutoSchedule, setIsSavingAutoSchedule] = useState(false);
  const [isTogglingAutoApproval, setIsTogglingAutoApproval] = useState(false);
  const [autoFbEnabled, setAutoFbEnabled] = useState(false);
  const [isTogglingAutoFb, setIsTogglingAutoFb] = useState(false);
  const [geminiCooldownMinutes, setGeminiCooldownMinutes] = useState<number>(20);

  // Social Broadcast & Article CRUD state (mirrors Published & Stories DataTable)
  const [socialRegistry, setSocialRegistry] = useState<
    Record<string, { facebook?: { live: boolean; postId?: string }; instagram?: { live: boolean; postId?: string } }>
  >({});
  const [sharingFacebookIds, setSharingFacebookIds] = useState<Record<string, boolean>>({});
  const [sharingInstagramIds, setSharingInstagramIds] = useState<Record<string, boolean>>({});
  const inFlightFacebookRef = useRef<Set<string>>(new Set());
  const inFlightInstagramRef = useRef<Set<string>>(new Set());
  const [togglingArticleId, setTogglingArticleId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ draft: AIDraft; article: LinkedArticle | null } | null>(null);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteOtpMaskedEmail, setDeleteOtpMaskedEmail] = useState('');
  const [deleteOtpSending, setDeleteOtpSending] = useState(false);
  const [isDeletingRow, setIsDeletingRow] = useState(false);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [allMatchingDraftsSelected, setAllMatchingDraftsSelected] = useState(false);
  const [isSelectingAllDrafts, setIsSelectingAllDrafts] = useState(false);
  const [showBulkDeleteDraftsModal, setShowBulkDeleteDraftsModal] = useState(false);
  const [isBulkDeletingDrafts, setIsBulkDeletingDrafts] = useState(false);

  useEffect(() => {
    setSelectedDraftIds([]);
    setAllMatchingDraftsSelected(false);
  }, [activeTab, page, searchQuery]);

  // State per draft: verification checkbox & edit state
  const [checkedClaims, setCheckedClaims] = useState<Record<string, boolean>>({});
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editedTitles, setEditedTitles] = useState<Record<string, string>>({});
  const [editedSummaries, setEditedSummaries] = useState<Record<string, string>>({});
  const [editedCategories, setEditedCategories] = useState<Record<string, string>>({});
  const [editedDistricts, setEditedDistricts] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<Record<string, 'approve' | 'reject' | 'convert_to_draft' | 'schedule_auto' | 'rewrite_ai' | 'convert_with_gemini' | 'reopen' | null>>({});
  const [activeLangTab, setActiveLangTab] = useState<Record<string, 'en' | 'hi' | 'ur'>>({});

  const syncInProgressRef = useRef(false);
  const accessTokenRef = useRef<string | null>(null);
  const draftsAbortRef = useRef<AbortController | null>(null);
  const draftsRequestSeqRef = useRef(0);

  const autoBatchRunningRef = useRef(false);
  const lastAutoScanAtRef = useRef<string | null>(null);
  lastAutoScanAtRef.current = lastAutoScanAt;

  // Effect A: Process Auto-approving countdown stories promptly every 30s while any are queued
  useEffect(() => {
    if (!autoApprovalEnabled) return;
    if (counts.pending === 0 && counts.ready === 0 && (counts.auto_approving || 0) === 0) return;

    let cancelled = false;
    async function runBatchTick() {
      if (cancelled || autoBatchRunningRef.current || syncInProgressRef.current) return;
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
        if (!cancelled && res.ok && (json.publishedCount > 0 || json.duePublishedCount > 0 || json.scheduledCount > 0 || json.skippedCount > 0)) {
          const publishedCount = (json.duePublishedCount || json.publishedCount || 0);
          if (publishedCount > 0) {
            toast.success(json.message || `⚡ Published ${publishedCount} stories live to website!`);
            window.dispatchEvent(new CustomEvent('articles-updated'));
          } else if (json.scheduledCount > 0) {
            toast.info(`⚡ Gemini rewrote ${json.scheduledCount} story/stories into Auto-approving.`);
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

  // Effect B: User-controlled Auto-Approve Live Wire Scan cycle (5m / 10m / 1h / etc.)
  // Feeds -> News Latest -> Rewrite News (Gemini Done) -> Auto-approving -> AI History
  useEffect(() => {
    if (!autoApprovalEnabled) return;

    let cancelled = false;
    const intervalMs = Math.max(1, autoApproveIntervalMinutes) * 60 * 1000;

    async function maybeRunScheduledWireScan() {
      if (cancelled || syncInProgressRef.current || autoBatchRunningRef.current) return;
      const lastMs = lastAutoScanAtRef.current ? Date.parse(lastAutoScanAtRef.current) : 0;
      if (Number.isFinite(lastMs) && lastMs > 0 && Date.now() - lastMs < intervalMs) {
        return;
      }

      syncInProgressRef.current = true;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) return;

        const nowIso = new Date().toISOString();
        const nextIso = new Date(Date.now() + intervalMs).toISOString();
        lastAutoScanAtRef.current = nowIso;
        if (!cancelled) {
          setLastAutoScanAt(nowIso);
          setNextAutoScanAt(nextIso);
        }

        const syncRes = await fetch('/api/newsroom/ai-drafts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ action: 'sync', limit: 5 }),
        });
        const syncJson = await syncRes.json().catch(() => ({}));
        window.dispatchEvent(new Event('raw-feeds-updated'));

        const batchRes = await fetch('/api/newsroom/ai-drafts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ action: 'run_auto_approve_batch', limit: 10 }),
        });
        const batchJson = await batchRes.json().catch(() => ({}));
        const publishedTotal = batchJson.duePublishedCount || batchJson.publishedCount || 0;

        if (!cancelled) {
          if (syncRes.ok && syncJson.result?.autoApproved > 0) {
            toast.info(`⚡ Auto-approve scanned feeds: ${syncJson.result.autoApproved} fresh story/stories scheduled.`);
          }
          if (publishedTotal > 0) {
            window.dispatchEvent(new CustomEvent('articles-updated'));
            toast.success(`⚡ Published ${publishedTotal} auto-approved story/stories live.`);
          }
          invalidateDraftCache();
          await loadDrafts(true);
        }
      } catch {
        // non-fatal background tick
      } finally {
        syncInProgressRef.current = false;
      }
    }

    const timer = setInterval(maybeRunScheduledWireScan, 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [autoApprovalEnabled, autoApproveIntervalMinutes]);

  const draftsCacheRef = useRef<
    Record<
      string,
      {
        drafts: AIDraft[];
        total: number;
        totalPages: number;
        counts: typeof counts;
        autoApprovalEnabled?: boolean;
        autoApproveIntervalMinutes?: number;
        autoApproveDelayMinutes?: number;
        lastAutoScanAt?: string | null;
        nextAutoScanAt?: string | null;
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

  async function loadSocialStatus() {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/social/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        if (json.registry) setSocialRegistry(json.registry);
      }
    } catch {
      // non-fatal
    }
  }

  useEffect(() => {
    void loadSocialStatus();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery]);

  useEffect(() => {
    if (activeTab === 'wire') return;
    const timer = setTimeout(() => {
      void loadDrafts(false);
      if (activeTab === 'approved') void loadSocialStatus();
    }, searchQuery ? 250 : 0);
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
      if (typeof cached.autoApproveIntervalMinutes === 'number') {
        setAutoApproveIntervalMinutes(cached.autoApproveIntervalMinutes);
      }
      if (typeof cached.autoApproveDelayMinutes === 'number') {
        setAutoApproveDelayMinutes(cached.autoApproveDelayMinutes);
      }
      if (cached.lastAutoScanAt !== undefined) {
        setLastAutoScanAt(cached.lastAutoScanAt);
      }
      if (cached.nextAutoScanAt !== undefined) {
        setNextAutoScanAt(cached.nextAutoScanAt);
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
      if (draftsAbortRef.current) {
        draftsAbortRef.current.abort();
      }
      const controller = new AbortController();
      draftsAbortRef.current = controller;
      const requestSeq = ++draftsRequestSeqRef.current;

      if (!cached) setLoading(true);
      let token = accessTokenRef.current;
      if (!token) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          router.push('/login');
          return;
        }
        token = sessionData.session.access_token;
        accessTokenRef.current = token;
      }

      const params = new URLSearchParams();
      params.set('status', activeTab === 'latest' ? 'pending' : activeTab);
      params.set('page', String(page));
      params.set('limit', String(pageSize));
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/newsroom/ai-drafts?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (requestSeq !== draftsRequestSeqRef.current) return;

      const data = await res.json();
      if (requestSeq !== draftsRequestSeqRef.current) return;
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
      if (typeof data.autoApproveIntervalMinutes === 'number') {
        setAutoApproveIntervalMinutes(data.autoApproveIntervalMinutes);
      }
      if (typeof data.autoApproveDelayMinutes === 'number') {
        setAutoApproveDelayMinutes(data.autoApproveDelayMinutes);
      }
      if (data.lastAutoScanAt !== undefined) {
        setLastAutoScanAt(data.lastAutoScanAt);
      }
      if (data.nextAutoScanAt !== undefined) {
        setNextAutoScanAt(data.nextAutoScanAt);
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
        autoApproveIntervalMinutes: data.autoApproveIntervalMinutes,
        autoApproveDelayMinutes: data.autoApproveDelayMinutes,
        lastAutoScanAt: data.lastAutoScanAt,
        nextAutoScanAt: data.nextAutoScanAt,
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
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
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
          invalidateDraftCache();
          setActiveTab(json.status);
        } else {
          invalidateDraftCache();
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
        const nowIso = new Date().toISOString();
        setLastAutoScanAt(nowIso);
        window.dispatchEvent(new Event('raw-feeds-updated'));
        if (!silent) {
          toast.success(json.message || 'Live wires scanned into News Latest and Gemini Rewrite!');
        } else if (json.result?.made > 0) {
          toast.info(`📡 Scan Live Wires: Rewrote ${json.result.made} fresh stories.`);
        }
        invalidateDraftCache();
        await loadDrafts(true);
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
        window.dispatchEvent(new CustomEvent('articles-updated'));
        invalidateDraftCache();
        await loadDrafts(true);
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
        window.dispatchEvent(new CustomEvent('articles-updated'));
        invalidateDraftCache();
        await loadDrafts(true);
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
    const queueCount = counts.pending + counts.ready;
    if (queueCount === 0) {
      toast.warning('No Rewrite News stories to convert.');
      return;
    }

    const ok = window.confirm(
      `Convert all ${queueCount} Rewrite News AI stories into Draft Articles?\n\nThey will appear under the 'Drafts' tab in Articles where you can edit text, categories, districts and images before publishing.`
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
          intervalMinutes: autoApproveIntervalMinutes,
          delayMinutes: autoApproveDelayMinutes,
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
      if (typeof json.intervalMinutes === 'number') setAutoApproveIntervalMinutes(json.intervalMinutes);
      if (typeof json.delayMinutes === 'number') setAutoApproveDelayMinutes(json.delayMinutes);
      window.dispatchEvent(new Event('newsroom:auto-approval-changed'));

      if (json.enabled) {
        toast.info('⚡ Auto-Approve ON — scanning Live Wires into News Latest, rewriting with Gemini, and queuing Auto-approving...');
        syncInProgressRef.current = true;
        try {
          const syncRes = await fetch('/api/newsroom/ai-drafts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${sessionData.session.access_token}`,
            },
            body: JSON.stringify({ action: 'sync', limit: 5 }),
          });
          const syncJson = await syncRes.json().catch(() => ({}));
          const scanTimeIso = new Date().toISOString();
          const nextScanTimeIso = new Date(Date.now() + autoApproveIntervalMinutes * 60 * 1000).toISOString();
          lastAutoScanAtRef.current = scanTimeIso;
          setLastAutoScanAt(scanTimeIso);
          setNextAutoScanAt(nextScanTimeIso);
          window.dispatchEvent(new Event('raw-feeds-updated'));

          if (!syncRes.ok) {
            toast.error(syncJson.error || 'Auto-approve is on, but Live Wire scan failed.');
          } else if (syncJson.result?.autoApproved > 0) {
            toast.success(syncJson.message || `📡 Scanned & scheduled ${syncJson.result.autoApproved} fresh stories into Auto-approving!`);
          } else if (syncJson.message) {
            toast.info(syncJson.message);
          }
        } catch (scanErr) {
          console.error('Could not run linked Live Wire scan:', scanErr);
          toast.error('Auto-approve is on, but scanning Live Wires failed.');
        } finally {
          syncInProgressRef.current = false;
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
        const publishedTotal = batchJson.duePublishedCount || batchJson.publishedCount || 0;
        if (!batchRes.ok) {
          toast.error(batchJson.error || 'Auto-approve is on, but the queue could not be processed.');
        } else if (publishedTotal > 0 || batchJson.scheduledCount > 0) {
          if (publishedTotal > 0) window.dispatchEvent(new CustomEvent('articles-updated'));
          toast.success(batchJson.message || `⚡ Auto-approve updated the queue.`);
        }
        invalidateDraftCache();
        await loadDrafts(true);
      } else {
        invalidateDraftCache();
        await loadDrafts(true);
        toast.info('✋ Manual Review Mode ENABLED: Stories wait in Rewrite News (Gemini Done) for your review.');
      }
    } catch (err) {
      console.error('Failed to change auto-approval mode:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to change auto-approval mode.');
    } finally {
      setIsTogglingAutoApproval(false);
    }
  }

  async function handleUpdateAutoApproveSchedule(nextIntervalMinutes: number, nextDelayMinutes: number) {
    setAutoApproveIntervalMinutes(nextIntervalMinutes);
    setAutoApproveDelayMinutes(nextDelayMinutes);
    setIsSavingAutoSchedule(true);
    try {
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
          action: 'update_auto_approve_schedule',
          intervalMinutes: nextIntervalMinutes,
          delayMinutes: nextDelayMinutes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not update Auto-approve schedule.');
        return;
      }
      if (typeof json.intervalMinutes === 'number') setAutoApproveIntervalMinutes(json.intervalMinutes);
      if (typeof json.delayMinutes === 'number') setAutoApproveDelayMinutes(json.delayMinutes);
      if (typeof json.lastAutoScanAt === 'string') setLastAutoScanAt(json.lastAutoScanAt);
      if (typeof json.nextAutoScanAt === 'string') setNextAutoScanAt(json.nextAutoScanAt);
      invalidateDraftCache();
      toast.success(json.message || 'Auto-approve timing updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update Auto-approve schedule.');
    } finally {
      setIsSavingAutoSchedule(false);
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

  async function handleApproveAllImmediate() {
    const queueCount = counts.rewrite_news ?? (counts.pending + counts.ready);
    if (queueCount === 0) {
      toast.warning('No Rewrite News stories to approve.');
      return;
    }

    const ok = window.confirm(
      `✓ Approve and publish all ${queueCount} story/stories in Rewrite News (Gemini Done) live right now?`
    );
    if (!ok) return;

    try {
      setActionLoading((p) => ({ ...p, all: 'approve_immediate' as any }));
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ action: 'auto_approve_all', immediate: true }),
      });

      const json = await res.json();
      if (!res.ok || (json.count === 0 && Number(json.failedCount) > 0)) {
        toast.error(json.message || json.error || 'Failed to approve all stories.');
      } else {
        toast.success(json.message || `✓ Approved and published ${json.count} stories live!`);
        window.dispatchEvent(new CustomEvent('articles-updated'));
        invalidateDraftCache();
        await loadDrafts(true);
      }
    } catch {
      toast.error('Network error while approving all stories.');
    } finally {
      setActionLoading((p) => ({ ...p, all: null }));
    }
  }

  async function handleAutoApproveAllNow() {
    const queueCount = counts.pending + counts.ready;
    if (queueCount === 0) {
      toast.warning('No Rewrite News stories to approve.');
      return;
    }

    const waitLabel =
      autoApproveDelayMinutes >= 60 && autoApproveDelayMinutes % 60 === 0
        ? `${autoApproveDelayMinutes / 60} ${autoApproveDelayMinutes === 60 ? 'hour' : 'hours'}`
        : `${autoApproveDelayMinutes} minute${autoApproveDelayMinutes === 1 ? '' : 's'}`;

    const ok = window.confirm(
      `⚡ Auto-Approve all ${queueCount} Rewrite News stories?\n\nThey will be scheduled to display live on the website in ${waitLabel} with a live countdown timer.\nImmediate email notifications will be sent to hafezzargar987@gmail.com.`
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
        toast.success(json.message || `⚡ Auto-approved ${json.count} stories! They will go live in ${waitLabel}.`);
        invalidateDraftCache();
        await loadDrafts(true);
      }
    } catch (err) {
      toast.error('Network error during auto-approval.');
    } finally {
      setActionLoading((p) => ({ ...p, all: null }));
    }
  }

  async function handleShareToFacebook(article: LinkedArticle) {
    if (inFlightFacebookRef.current.has(article.id)) return;
    inFlightFacebookRef.current.add(article.id);
    setSharingFacebookIds((prev) => ({ ...prev, [article.id]: true }));

    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.facebook?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive
        ? `Removing Facebook post for "${shortTitle}"...`
        : `Posting "${shortTitle}" to Facebook Page...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const endpoint = isCurrentlyLive ? '/api/social/facebook/unpublish' : '/api/social/facebook/publish';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ articleId: article.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setSocialRegistry((prev) => ({
          ...prev,
          [article.id]: {
            ...prev[article.id],
            facebook: isCurrentlyLive ? { live: false, postId: undefined } : { live: true, postId: json.postId },
          },
        }));
        toast.success(
          isCurrentlyLive
            ? 'Facebook post removed.'
            : json.skipped
              ? `Already posted on Facebook (Post ID: ${json.postId})`
              : `Posted to Facebook! (Post ID: ${json.postId})`,
          { id: toastId }
        );
      } else {
        toast.error(json.error || 'Facebook action failed.', { id: toastId });
      }
    } catch {
      toast.error('Network error communicating with Facebook API.', { id: toastId });
    } finally {
      inFlightFacebookRef.current.delete(article.id);
      setSharingFacebookIds((prev) => {
        const next = { ...prev };
        delete next[article.id];
        return next;
      });
    }
  }

  async function handleShareToInstagram(article: LinkedArticle) {
    if (inFlightInstagramRef.current.has(article.id)) return;
    inFlightInstagramRef.current.add(article.id);
    setSharingInstagramIds((prev) => ({ ...prev, [article.id]: true }));

    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.instagram?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive
        ? `Removing Instagram post for "${shortTitle}"...`
        : `Posting "${shortTitle}" card to Instagram...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const endpoint = isCurrentlyLive ? '/api/social/instagram/unpublish' : '/api/social/instagram/publish';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ articleId: article.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setSocialRegistry((prev) => ({
          ...prev,
          [article.id]: {
            ...prev[article.id],
            instagram: isCurrentlyLive ? { live: false, postId: undefined } : { live: true, postId: json.postId },
          },
        }));
        toast.success(
          isCurrentlyLive
            ? 'Instagram post removed.'
            : json.skipped
              ? `Already posted on Instagram (Media ID: ${json.postId})`
              : `Posted to Instagram! (Media ID: ${json.postId})`,
          { id: toastId }
        );
      } else {
        toast.error(json.error || 'Instagram action failed.', { id: toastId });
      }
    } catch {
      toast.error('Network error communicating with Instagram API.', { id: toastId });
    } finally {
      inFlightInstagramRef.current.delete(article.id);
      setSharingInstagramIds((prev) => {
        const next = { ...prev };
        delete next[article.id];
        return next;
      });
    }
  }

  async function handleToggleLinkedArticleStatus(article: LinkedArticle) {
    setTogglingArticleId(article.id);
    const isLive = article.status === 'published';
    const toastId = toast.loading(isLive ? 'Deactivating article...' : 'Publishing article live...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Session expired. Please sign in.');

      const url = isLive ? `/api/articles/${article.id}/archive` : `/api/articles/${article.id}/reactivate`;
      const payload = isLive ? { reason: 'Toggled offline from AI Queue & History' } : { target_status: 'published' };
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not update article status.');

      toast.success(isLive ? 'Article deactivated (offline).' : 'Article published live!', { id: toastId });
      invalidateDraftCache();
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadDrafts(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed.', { id: toastId });
    } finally {
      setTogglingArticleId(null);
    }
  }

  async function handleRequestDeleteRow(draft: AIDraft) {
    const linked = draft.linked_article || null;
    setDeleteTarget({ draft, article: linked });
    setDeleteOtpCode('');
    setDeleteOtpMaskedEmail('');

    if (linked && linked.status === 'published') {
      try {
        setDeleteOtpSending(true);
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (!token) return;
        const res = await fetch('/api/articles/otp/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ articleIds: [linked.id] }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || 'Could not send deletion verification code.');
        } else {
          setDeleteOtpMaskedEmail(json.maskedEmail || 'your email');
          toast.success(json.message || 'Verification code sent to your email.');
        }
      } catch {
        toast.error('Network error requesting OTP.');
      } finally {
        setDeleteOtpSending(false);
      }
    }
  }

  async function handleExecuteDeleteRow() {
    if (!deleteTarget) return;
    setIsDeletingRow(true);
    const toastId = toast.loading('Deleting story...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Session expired.');

      if (deleteTarget.article) {
        const delRes = await fetch('/api/articles/bulk-delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            articleIds: [deleteTarget.article.id],
            otp: deleteTarget.article.status === 'published' ? deleteOtpCode.trim() : undefined,
            reason: 'Deleted from AI Queue & History',
          }),
        });
        const delJson = await delRes.json().catch(() => ({}));
        if (!delRes.ok) throw new Error(delJson.error || 'Failed to delete linked article.');
      }

      const draftRes = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'delete_draft', draftId: deleteTarget.draft.id }),
      });
      if (!draftRes.ok) {
        const draftJson = await draftRes.json().catch(() => ({}));
        throw new Error(draftJson.error || 'Failed to remove AI queue entry.');
      }

      toast.success('Deleted permanently.', { id: toastId });
      setDeleteTarget(null);
      setDeleteOtpCode('');
      invalidateDraftCache();
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadDrafts(true);
      await loadSocialStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.', { id: toastId });
    } finally {
      setIsDeletingRow(false);
    }
  }

  function toggleSelectDraft(id: string) {
    setSelectedDraftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setAllMatchingDraftsSelected(false);
  }

  function toggleSelectAllDrafts(visibleDrafts: AIDraft[]) {
    if (visibleDrafts.length > 0 && visibleDrafts.every((d) => selectedDraftIds.includes(d.id))) {
      setSelectedDraftIds([]);
      setAllMatchingDraftsSelected(false);
    } else {
      setSelectedDraftIds(visibleDrafts.map((d) => d.id));
      setAllMatchingDraftsSelected(false);
    }
  }

  async function selectAllMatchingDrafts() {
    setIsSelectingAllDrafts(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Session expired.');

      const collectedIds: string[] = [];
      const maxPages = Math.min(10, Math.max(1, Math.ceil((totalCount || filteredDrafts.length) / 50)));
      for (let p = 1; p <= maxPages; p++) {
        const params = new URLSearchParams({
          status: activeTab,
          page: String(p),
          limit: '50',
        });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        const res = await fetch(`/api/newsroom/ai-drafts?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(json.drafts)) break;
        for (const d of json.drafts) {
          if (d?.id && !collectedIds.includes(d.id)) collectedIds.push(d.id);
        }
        if (json.drafts.length < 50) break;
      }

      if (collectedIds.length > 0) {
        setSelectedDraftIds(collectedIds);
        setAllMatchingDraftsSelected(true);
        toast.success(`Selected all ${collectedIds.length} matching stories.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not select all matching stories.');
    } finally {
      setIsSelectingAllDrafts(false);
    }
  }

  async function handleExecuteBulkDeleteDrafts() {
    if (selectedDraftIds.length === 0) return;
    setIsBulkDeletingDrafts(true);
    const toastId = toast.loading(`Deleting ${selectedDraftIds.length} selected stories...`);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Session expired.');

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'bulk_delete_drafts',
          draftIds: selectedDraftIds,
          reason: `Bulk delete from ${activeTab} queue tab`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Bulk deletion failed.');

      toast.success(json.message || `Deleted ${selectedDraftIds.length} stories.`, { id: toastId });
      setShowBulkDeleteDraftsModal(false);
      setSelectedDraftIds([]);
      setAllMatchingDraftsSelected(false);
      invalidateDraftCache();
      await loadDrafts(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk deletion failed.', { id: toastId });
    } finally {
      setIsBulkDeletingDrafts(false);
    }
  }

  async function handleBulkRejectDrafts() {
    if (selectedDraftIds.length === 0) return;
    setIsBulkDeletingDrafts(true);
    const toastId = toast.loading(`Moving ${selectedDraftIds.length} stories to Rejected...`);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Session expired.');

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'bulk_reject',
          draftIds: selectedDraftIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Bulk reject failed.');

      toast.success(json.message || `Moved ${selectedDraftIds.length} stories to Rejected.`, { id: toastId });
      setSelectedDraftIds([]);
      setAllMatchingDraftsSelected(false);
      invalidateDraftCache();
      await loadDrafts(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk reject failed.', { id: toastId });
    } finally {
      setIsBulkDeletingDrafts(false);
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
              <span>{isTogglingAutoApproval ? 'Scanning...' : 'Auto-approve'}</span>
            </button>
          </div>

          {/* User-Controlled Auto-Approve Timing (Take Interval & Countdown Wait) */}
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-2 py-1 text-[11px] shadow-2xs"
            title="Editor-controlled timing for Auto-approve (not chosen by AI)"
          >
            <label
              htmlFor="auto-approve-take-interval"
              className="font-semibold text-emerald-900 dark:text-emerald-200 whitespace-nowrap"
            >
              Auto take every
            </label>
            <select
              id="auto-approve-take-interval"
              aria-label="How often Auto-approve scans feeds and takes fresh news"
              value={autoApproveIntervalMinutes}
              disabled={isSavingAutoSchedule}
              onChange={(e) => {
                const nextInterval = Number(e.target.value);
                void handleUpdateAutoApproveSchedule(nextInterval, autoApproveDelayMinutes);
              }}
              className="rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-50"
            >
              {![5, 10, 15, 30, 60, 120, 180, 360, 720, 1440].includes(autoApproveIntervalMinutes) && (
                <option value={autoApproveIntervalMinutes}>
                  {autoApproveIntervalMinutes} min
                </option>
              )}
              <option value={5}>5 mins</option>
              <option value={10}>10 mins</option>
              <option value={15}>15 mins</option>
              <option value={30}>30 mins</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={180}>3 hours</option>
              <option value={360}>6 hours</option>
              <option value={720}>12 hours</option>
              <option value={1440}>24 hours</option>
            </select>

            <NextAutoTakeCountdown
              autoApprovalEnabled={autoApprovalEnabled}
              intervalMinutes={autoApproveIntervalMinutes}
              lastAutoScanAt={lastAutoScanAt}
              nextAutoScanAt={nextAutoScanAt}
              isTogglingAutoApproval={isTogglingAutoApproval}
            />

            <label
              htmlFor="auto-approve-delay-minutes"
              className="font-semibold text-emerald-900 dark:text-emerald-200 whitespace-nowrap pl-1 border-l border-emerald-200 dark:border-emerald-800"
            >
              Wait live
            </label>
            <select
              id="auto-approve-delay-minutes"
              aria-label="Countdown wait time in Auto-approving before publishing to AI History"
              value={autoApproveDelayMinutes}
              disabled={isSavingAutoSchedule}
              onChange={(e) => {
                const nextDelay = Number(e.target.value);
                void handleUpdateAutoApproveSchedule(autoApproveIntervalMinutes, nextDelay);
              }}
              className="rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-50"
            >
              {![3, 5, 10, 15, 30, 60, 120, 180].includes(autoApproveDelayMinutes) && (
                <option value={autoApproveDelayMinutes}>
                  {autoApproveDelayMinutes} min
                </option>
              )}
              <option value={3}>3 mins</option>
              <option value={5}>5 mins</option>
              <option value={10}>10 mins</option>
              <option value={15}>15 mins</option>
              <option value={30}>30 mins</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={180}>3 hours</option>
            </select>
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
            Refresh feeds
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
            title="How often to fetch RSS feeds. This is separate from the News Latest age window and does not rewrite, approve, or reject stories."
            className="rounded-lg border border-cyan-300 dark:border-cyan-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer shadow-2xs"
          >
            <option value={1}>Every 1 minute</option>
            <option value={2}>Every 2 minutes</option>
            <option value={3}>Every 3 minutes</option>
            <option value={4}>Every 4 minutes</option>
            <option value={5}>Every 5 minutes</option>
            <option value={10}>Every 10 minutes (Default)</option>
            <option value={30}>Every 30 minutes</option>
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
                className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 backdrop-blur-md shadow-2xl py-1 z-30 text-xs"
                onMouseLeave={() => setShowMoreMenu(false)}
              >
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
                    handleConvertAllToDraftArticles();
                  }}
                  disabled={actionLoading['all'] === 'convert_to_draft' || (counts.pending + counts.ready) === 0}
                  className="w-full text-left px-3.5 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <span>📥</span> Move All to Pending Drafts
                </button>
                {(counts.pending + counts.ready) > 0 && (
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

        {/* Tab 1: Rewrite News (Gemini Done) — stories already rewritten by Gemini AI */}
        <button
          type="button"
          onClick={() => {
            invalidateDraftCache('pending');
            setActiveTab('pending');
          }}
          title="Stories rewritten by Gemini AI. Stay here for approval if Auto-approve is OFF, or move to Auto-approving if Auto-approve is ON."
          className={`flex-1 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition border cursor-pointer min-w-[175px] ${
            activeTab === 'pending'
              ? 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-400/30'
              : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900/70'
          }`}
        >
          <span className="text-xs sm:text-sm font-semibold truncate">Rewrite News (Gemini Done)</span>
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
            {historyTotalCount ?? counts.approved}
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
          {activeTab === 'latest' && 'All raw dispatches from source websites within the selected hours from now (before AI rewrite).'}
          {activeTab === 'pending' && 'Rewrite News (Gemini Done): Stories rewritten by Gemini AI — held here for manual approval when Auto-approve is off, or moved to Auto-approving when Auto-approve is on.'}
          {activeTab === 'auto_approving' && 'Auto-approving: Gemini-rewritten stories counting down before going live to AI History & Published & Stories.'}
          {activeTab === 'approved' && 'AI History (Published & Stories): All articles across the newsroom — read, edit, activate/deactivate, social broadcast, or bulk delete with OTP.'}
          {activeTab === 'rejected' && 'Dismissed or skipped stories.'}
          {activeTab === 'wire' && 'Register news sources and assign districts. This page does not search for or generate news.'}
        </p>

        {(activeTab !== 'wire' && activeTab !== 'latest' && activeTab !== 'approved') && (
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {activeTab === 'pending' && (counts.rewrite_news ?? (counts.pending + counts.ready)) > 0 && (
              <button
                type="button"
                disabled={Boolean(actionLoading['all'])}
                onClick={() => void handleApproveAllImmediate()}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 text-xs transition cursor-pointer disabled:opacity-50 shadow-2xs flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>{actionLoading['all'] === ('approve_immediate' as any) ? 'Approving All...' : `✓ Approve All (${counts.rewrite_news ?? (counts.pending + counts.ready)})`}</span>
              </button>
            )}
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
          </div>
        )}
      </div>

      {/* 4. DataTable (Matching Published & Stories) or Wire & Sources / News Latest Workspace */}
      <div className={activeTab === 'latest' ? 'block' : 'hidden'}>
        <RawSourcesWorkspace
          autoFetchInterval={autoFetchInterval}
          onScanLiveWires={async () => {
            await handleSync(false);
          }}
          scanningWires={syncing}
        />
      </div>
      {activeTab === 'wire' ? (
        <SourceManagerWorkspace embedded />
      ) : activeTab === 'latest' ? (
        null
      ) : activeTab === 'approved' ? (
        <ArticlesHistoryPanel
          alwaysRequireDeleteOtp
          onTotalCountChange={(total) => setHistoryTotalCount(total)}
        />
      ) : (() => {
        const columns: Column<AIDraft>[] = [
          {
            key: 'story',
            header: (
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={filteredDrafts.length > 0 && filteredDrafts.every((d) => selectedDraftIds.includes(d.id))}
                  onChange={() => toggleSelectAllDrafts(filteredDrafts)}
                  aria-label="Select all stories on this page"
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <span>Story</span>
                <span className="text-[11px] font-normal text-slate-400">
                  {filteredDrafts.length} of {totalCount || filteredDrafts.length} stor{(totalCount || filteredDrafts.length) === 1 ? 'y' : 'ies'}
                </span>
              </div>
            ),
            render: (draft) => {
              const linked = draft.linked_article || null;
              const aiEval = getDraftAiEvaluation(draft);
              const displayTitle = linked?.title || draft.source_title;
              const displayCategory = linked?.category || draft.category;
              const displayDistrict = linked?.district || draft.district;
              const thumbUrl = linked?.featured_image_url || draft.claims?.featured_image_url || null;
              const isSelected = selectedDraftIds.includes(draft.id);

              return (
                <div className="flex items-start gap-3.5">
                  <div className="pt-0.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectDraft(draft.id)}
                      aria-label={`Select story ${displayTitle}`}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                  </div>
                  <div className="w-14 h-11 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden text-slate-400">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-sm opacity-60 select-none">🖼️</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {linked ? (
                      <Link
                        href={`/articles/${linked.id}`}
                        className="font-serif font-bold text-slate-900 hover:text-cyan-700 text-sm sm:text-base leading-snug dark:text-white dark:hover:text-cyan-300 transition-colors block"
                      >
                        {displayTitle}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDraftId(draft.id);
                          setIsDrawerOpen(true);
                        }}
                        className="text-left font-serif font-bold text-slate-900 hover:text-cyan-700 text-sm sm:text-base leading-snug dark:text-white dark:hover:text-cyan-300 transition-colors block cursor-pointer"
                      >
                        {displayTitle}
                      </button>
                    )}

                    {draft.summary && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {draft.summary.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {displayCategory && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                            displayCategory.toLowerCase().includes('international')
                              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/60'
                              : displayCategory.toLowerCase().includes('national')
                              ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50'
                          }`}
                        >
                          {displayCategory}
                        </span>
                      )}
                      {displayDistrict && (
                        <span className="rounded-md bg-cyan-50 dark:bg-slate-800 text-cyan-800 dark:text-slate-300 border border-cyan-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold capitalize">
                          📍 {displayDistrict}
                        </span>
                      )}
                      {draft.claims?.ai_rewrite_success && (
                        <span className="rounded-md bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800/60 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-300">
                          ✨ Gemini Done
                        </span>
                      )}
                      {aiEval && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold border ${
                            aiEval.passed
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50'
                              : 'bg-rose-50 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                          }`}
                        >
                          {aiEval.passed ? '🛡️ Quality ✓' : '🛡️ Needs review'}
                        </span>
                      )}
                      {linked?.slug && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                          /{linked.slug.replace(/^\//, '')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            },
          },
          {
            key: 'source_time',
            header: 'Source / Time',
            width: '185px',
            render: (draft) => {
              const linked = draft.linked_article || null;
              const dateVal = linked?.published_at || draft.published_at || draft.created_at;
              return (
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[175px]">
                    {linked?.author_display_name || draft.source_name || 'KJCPL Ground Bureau'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                    {dateVal
                      ? new Date(dateVal).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Recent'}
                  </div>
                </div>
              );
            },
          },
          {
            key: 'status',
            header: 'Status',
            width: '145px',
            render: (draft) => {
              const linked = draft.linked_article || null;
              if (linked) {
                const isLive = linked.status === 'published';
                const isArchived = linked.status === 'archived';
                const isToggling = togglingArticleId === linked.id;
                return (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isLive}
                      disabled={isToggling}
                      onClick={() => void handleToggleLinkedArticleStatus(linked)}
                      title={isLive ? 'Live on website — Click to deactivate' : 'Offline — Click to publish live'}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-hidden focus:ring-2 focus:ring-cyan-500 disabled:opacity-50 ${
                        isLive
                          ? 'bg-emerald-500 shadow-xs shadow-emerald-500/40'
                          : isArchived
                          ? 'bg-slate-300 dark:bg-slate-700'
                          : 'bg-amber-400'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ${
                          isLive ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                    <span
                      className={`text-xs font-semibold ${
                        isLive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isArchived
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {isToggling ? 'Updating' : isLive ? 'Live' : isArchived ? 'Inactive' : linked.status}
                    </span>
                  </div>
                );
              }

              if (activeTab === 'auto_approving') {
                return <DraftScheduledCountdown draft={draft} />;
              }

              if (draft.status === 'approved') {
                return (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    ✓ Approved
                  </span>
                );
              }
              if (draft.status === 'ready') {
                return (
                  <span className="inline-flex items-center rounded-full bg-cyan-100 dark:bg-cyan-950/70 border border-cyan-300 dark:border-cyan-800 px-2.5 py-0.5 text-[11px] font-bold text-cyan-800 dark:text-cyan-300">
                    ✨ Gemini Done
                  </span>
                );
              }
              if (draft.status === 'rejected') {
                return (
                  <span className="inline-flex items-center rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300">
                    Rejected
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-800 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  Needs Gemini
                </span>
              );
            },
          },
          {
            key: 'actions',
            header: 'Actions',
            width: '280px',
            align: 'right',
            render: (draft) => {
              const linked = draft.linked_article || null;
              const isConverting = actionLoading[draft.id] === 'convert_with_gemini';
              const isApproving = actionLoading[draft.id] === 'approve';
              const isRejecting = actionLoading[draft.id] === 'reject';
              const isReopening = actionLoading[draft.id] === 'reopen';
              const isDraftConverting = actionLoading[draft.id] === 'convert_to_draft';
              const isFbLive = linked ? Boolean(socialRegistry[linked.id]?.facebook?.live) : false;
              const isIgLive = linked ? Boolean(socialRegistry[linked.id]?.instagram?.live) : false;

              return (
                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                  {/* View */}
                  {linked ? (
                    <Link
                      href={`/articles/${linked.id}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
                      title="View Article"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDraftId(draft.id);
                        setIsDrawerOpen(true);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                      title="Inspect / View Story"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    </button>
                  )}

                  {/* Edit */}
                  {linked ? (
                    <Link
                      href={`/articles/${linked.id}/edit`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
                      title="Edit Article"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDraftId(draft.id);
                        setIsDrawerOpen(true);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                      title="Edit Draft"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                  )}

                  {/* Facebook & Instagram CRUD (identical controls to Published & Stories) */}
                  {linked && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleShareToFacebook(linked)}
                        disabled={Boolean(sharingFacebookIds[linked.id])}
                        className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                          isFbLive
                            ? 'bg-blue-600 text-white border border-blue-500 shadow-sm shadow-blue-500/40 hover:bg-blue-700 ring-1 ring-blue-400/50'
                            : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-700'
                        }`}
                        title={
                          sharingFacebookIds[linked.id]
                            ? 'Updating Facebook...'
                            : isFbLive
                            ? `Posted on Facebook (Post ID: ${socialRegistry[linked.id]?.facebook?.postId || ''}) — Click to delete FB post`
                            : 'Post to Facebook Page'
                        }
                      >
                        {sharingFacebookIds[linked.id] ? (
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                        ) : (
                          <>
                            <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                            </svg>
                            {isFbLive && (
                              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border-2 border-white dark:border-slate-900" />
                              </span>
                            )}
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShareToInstagram(linked)}
                        disabled={Boolean(sharingInstagramIds[linked.id])}
                        className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                          isIgLive
                            ? 'bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white shadow-sm shadow-pink-500/40 border border-transparent hover:opacity-95 ring-1 ring-pink-400/50'
                            : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-pink-600 hover:border-pink-300 hover:bg-pink-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-pink-400 dark:hover:bg-slate-700'
                        }`}
                        title={
                          sharingInstagramIds[linked.id]
                            ? 'Updating Instagram...'
                            : isIgLive
                            ? `Posted on Instagram (Post ID: ${socialRegistry[linked.id]?.instagram?.postId || ''}) — Click to delete IG post`
                            : 'Post to Instagram'
                        }
                      >
                        {sharingInstagramIds[linked.id] ? (
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-pink-500 border-t-transparent" />
                        ) : (
                          <>
                            <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.13-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                            </svg>
                            {isIgLive && (
                              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border-2 border-white dark:border-slate-900" />
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    </>
                  )}

                  {/* Queue / Tab Primary Actions */}
                  {activeTab === 'pending' && draft.status === 'pending' && (
                    <button
                      type="button"
                      disabled={isConverting}
                      onClick={() => void handleConvertWithGemini(draft.id)}
                      className="rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-2.5 py-1.5 text-[11px] transition cursor-pointer disabled:opacity-50"
                    >
                      {isConverting ? 'Converting...' : '✨ Gemini'}
                    </button>
                  )}

                  {activeTab === 'pending' && draft.status === 'ready' && (
                    <>
                      <button
                        type="button"
                        disabled={isDraftConverting}
                        onClick={() => void handleOpenInArticleEditor(draft)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold px-2.5 py-1.5 text-[11px] transition cursor-pointer disabled:opacity-50"
                        title="Open as editable draft article"
                      >
                        📥 Draft
                      </button>
                      <button
                        type="button"
                        disabled={isApproving}
                        onClick={() => void handleApprove(draft)}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1.5 text-[11px] transition cursor-pointer disabled:opacity-50"
                      >
                        {isApproving ? 'Publishing...' : '✓ Approve'}
                      </button>
                    </>
                  )}

                  {activeTab === 'auto_approving' && (
                    <button
                      type="button"
                      disabled={isApproving || isRejecting}
                      onClick={() => void handlePublishNow(draft)}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1.5 text-[11px] transition cursor-pointer disabled:opacity-50"
                    >
                      {isApproving ? 'Publishing...' : '⚡ Publish'}
                    </button>
                  )}

                  {activeTab === 'rejected' && (
                    <button
                      type="button"
                      disabled={isReopening}
                      onClick={() => void handleReopen(draft.id)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold px-2.5 py-1.5 text-[11px] transition cursor-pointer disabled:opacity-50"
                    >
                      {isReopening ? 'Restoring...' : '↩ Restore'}
                    </button>
                  )}

                  {draft.source_url && (
                    <a
                      href={draft.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-cyan-600 shadow-2xs hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-400 dark:hover:bg-slate-700 transition"
                      title={`Original source: ${draft.source_url}`}
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                      </svg>
                    </a>
                  )}

                  {/* Delete / Reject */}
                  {activeTab === 'pending' || activeTab === 'auto_approving' ? (
                    <button
                      type="button"
                      disabled={isRejecting}
                      onClick={() => void handleReject(draft.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
                      title={activeTab === 'auto_approving' ? 'Cancel auto-publish' : 'Reject / Remove'}
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRequestDeleteRow(draft)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                      title={linked?.status === 'published' ? 'Permanently Delete Article (OTP Required)' : 'Delete Entry'}
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>
              );
            },
          },
        ];

        return (
          <div className="space-y-3">
            {selectedDraftIds.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 border border-slate-700/80 px-4 py-3 shadow-lg">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-xs font-bold border border-emerald-500/40">
                      {selectedDraftIds.length}
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      stor{selectedDraftIds.length === 1 ? 'y' : 'ies'} selected
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isBulkDeletingDrafts}
                      onClick={() => {
                        setSelectedDraftIds([]);
                        setAllMatchingDraftsSelected(false);
                      }}
                      className="text-slate-400 hover:text-white text-xs px-2 py-1 transition cursor-pointer"
                    >
                      Clear
                    </button>
                    {activeTab !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBulkDeletingDrafts}
                        onClick={() => void handleBulkRejectDrafts()}
                        className="flex items-center gap-1.5 rounded-lg border border-amber-800/60 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 text-xs px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        ✕ Reject Selected ({selectedDraftIds.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBulkDeletingDrafts}
                      onClick={() => setShowBulkDeleteDraftsModal(true)}
                      className="flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs px-3.5 py-1.5 shadow-md shadow-rose-950/40 transition cursor-pointer disabled:opacity-50"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Delete Selected ({selectedDraftIds.length})
                    </button>
                  </div>
                </div>

                {filteredDrafts.length > 0 &&
                  filteredDrafts.every((d) => selectedDraftIds.includes(d.id)) &&
                  (totalCount || filteredDrafts.length) > filteredDrafts.length &&
                  !allMatchingDraftsSelected && (
                    <div className="flex items-center justify-between rounded-lg bg-slate-800/90 border border-slate-700 px-4 py-2.5 text-xs text-slate-200">
                      <span>All {filteredDrafts.length} stories on this page are selected.</span>
                      <button
                        type="button"
                        disabled={isSelectingAllDrafts}
                        onClick={() => void selectAllMatchingDrafts()}
                        className="text-cyan-400 hover:text-cyan-300 font-semibold underline cursor-pointer"
                      >
                        {isSelectingAllDrafts
                          ? 'Loading matching stories...'
                          : `Select all ${totalCount} stories in this tab`}
                      </button>
                    </div>
                  )}
              </div>
            )}

            <DataTable<AIDraft>
            columns={columns}
            data={filteredDrafts}
            keyExtractor={(d) => d.id}
            isLoading={loading}
            rowClassName={(draft) => {
              if (draft.linked_article?.status === 'published' || draft.status === 'approved') return 'border-l-4 border-l-emerald-500';
              if (activeTab === 'auto_approving') return 'border-l-4 border-l-amber-500';
              if (draft.status === 'ready') return 'border-l-4 border-l-cyan-500';
              if (draft.status === 'rejected') return 'border-l-4 border-l-rose-500';
              return 'border-l-4 border-l-slate-300 dark:border-l-slate-700';
            }}
            emptyMessage={
              <div className="py-6 text-center space-y-3">
                <p className="text-2xl">📭</p>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No stories in {activeTab === 'pending' ? 'Rewrite News (Gemini Done)' : activeTab === 'auto_approving' ? 'Auto-approving queue' : 'Rejected'}
                </p>
                <p className="text-xs text-slate-500">
                  {activeTab === 'pending'
                    ? 'Run Gemini AI on News Latest stories (via Rewrite with Gemini or Scan Live Wires Now) to populate Rewrite News (Gemini Done).'
                    : activeTab === 'auto_approving'
                    ? 'Gemini-rewritten stories wait here during their countdown before publishing live.'
                    : 'AI-processed stories will appear here.'}
                </p>
                {activeTab === 'pending' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleSync(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
                    >
                      <span>✨</span>
                      <span>{syncing ? 'Running Gemini AI on News Latest...' : 'Run Gemini AI on News Latest Stories'}</span>
                    </button>
                  </div>
                )}
              </div>
            }
            pagination={{
              page,
              pageSize,
              totalCount: totalCount || filteredDrafts.length,
              pageSizeOptions: [10, 20, 30, 50],
              onPageChange: (p) => setPage(p),
              onPageSizeChange: (s) => {
                setPageSize(s);
                setPage(1);
              },
            }}
          />
          </div>
        );
      })()}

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
                  value={editedCategories[activeDraft.id] ?? activeDraft.category ?? 'Local News'}
                  onChange={(e) => {
                    setEditingDraftId(activeDraft.id);
                    setEditedCategories((p) => ({ ...p, [activeDraft.id]: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none cursor-pointer shadow-2xs"
                >
                  <option value="International">🌍 International (World, Foreign &amp; Global News)</option>
                  <option value="National">🇮🇳 National (India, Union Affairs &amp; National News)</option>
                  <option value="Local News">🏔️ Local News (Jammu &amp; Kashmir Ground Bureau)</option>
                  <option value="Problems">⚠️ Problems (Civic Grievances &amp; Public Issues)</option>
                  <option value="Politics">Politics (Governance &amp; Assemblies)</option>
                  <option value="Economy">Economy (Business, Markets &amp; Trade)</option>
                  <option value="Science & Technology">Science &amp; Technology (Innovation &amp; Digital)</option>
                  <option value="Sports">Sports (Athletics &amp; Regional)</option>
                  <option value="Culture">Culture (Heritage &amp; Arts)</option>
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
                    (() => {
                      const rawLead =
                        activeDraft.claims?.excerpt ||
                        (editingDraftId === activeDraft.id && editedSummaries[activeDraft.id] !== undefined
                          ? editedSummaries[activeDraft.id]
                          : activeDraft.summary || '');
                      return String(rawLead)
                        .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
                        .trim()
                        .slice(0, 260);
                    })()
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

      {/* 9. Delete Confirmation / OTP Modal for AI Queue & History */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {deleteTarget.article?.status === 'published'
                    ? 'Confirm Live Article Deletion'
                    : 'Delete Entry'}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {deleteTarget.article?.title || deleteTarget.draft.source_title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {deleteTarget.article?.status === 'published' ? (
              <div className="space-y-3 text-xs">
                <p className="text-rose-700 dark:text-rose-300 font-medium">
                  This story is currently live on the website (and any linked social posts will be unbroadcast). Enter the OTP sent to {deleteOtpMaskedEmail || 'your email'}:
                </p>
                <input
                  type="text"
                  value={deleteOtpCode}
                  onChange={(e) => setDeleteOtpCode(e.target.value)}
                  placeholder={deleteOtpSending ? 'Sending verification code...' : 'Enter 6-digit OTP'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:border-rose-500 focus:outline-none"
                />
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                This will permanently delete this AI queue entry{deleteTarget.article ? ' and its linked draft/inactive article' : ''}.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isDeletingRow ||
                  (deleteTarget.article?.status === 'published' && !deleteOtpCode.trim())
                }
                onClick={() => void handleExecuteDeleteRow()}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
              >
                {isDeletingRow ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. Bulk Draft Delete Modal for Rewrite News / Auto-approving / Rejected */}
      {showBulkDeleteDraftsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Delete {selectedDraftIds.length} Selected Stor{selectedDraftIds.length === 1 ? 'y' : 'ies'}?
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  This will permanently remove {selectedDraftIds.length} unpublished {selectedDraftIds.length === 1 ? 'entry' : 'entries'} from the AI queue.
                </p>
              </div>
              <button
                type="button"
                disabled={isBulkDeletingDrafts}
                onClick={() => setShowBulkDeleteDraftsModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isBulkDeletingDrafts}
                onClick={() => setShowBulkDeleteDraftsModal(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBulkDeletingDrafts}
                onClick={() => void handleExecuteBulkDeleteDrafts()}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
              >
                {isBulkDeletingDrafts ? 'Deleting...' : `Delete Selected (${selectedDraftIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Isolated 1-second timer so the full Newsroom Desk workspace never re-renders every second. */
function NextAutoTakeCountdown({
  autoApprovalEnabled,
  intervalMinutes,
  lastAutoScanAt,
  nextAutoScanAt,
  isTogglingAutoApproval,
}: {
  autoApprovalEnabled: boolean;
  intervalMinutes: number;
  lastAutoScanAt: string | null;
  nextAutoScanAt: string | null;
  isTogglingAutoApproval: boolean;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!autoApprovalEnabled) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [autoApprovalEnabled]);

  const targetMs = computeNextAutoTakeTargetMs({
    autoApprovalEnabled,
    intervalMinutes,
    lastAutoScanAt,
    nextAutoScanAt,
    nowMs,
  });
  const remainingSeconds = getRemainingSecondsToNextTake(targetMs, nowMs);

  if (!autoApprovalEnabled || remainingSeconds === null) return null;

  return (
    <span
      data-testid="auto-take-countdown"
      className="inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-100/90 dark:bg-emerald-900/60 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-950 dark:text-emerald-200 tabular-nums whitespace-nowrap"
      title="Live countdown until Auto-approve next scans feeds and takes fresh news"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
      <span>
        {isTogglingAutoApproval || remainingSeconds === 0
          ? 'Taking news...'
          : `Next in ${formatTakeCountdown(remainingSeconds)}`}
      </span>
    </span>
  );
}

/** Isolated 1-second timer for individual scheduled auto-approve rows. */
function DraftScheduledCountdown({ draft }: { draft: AIDraft }) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const countdown = getDraftCountdown(draft, nowMs);

  return (
    <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/80 border border-amber-200 dark:border-amber-800/80 px-2.5 py-1 rounded-lg whitespace-nowrap">
      <span className="inline-block animate-spin text-[11px]">⏱️</span>
      <span>{Math.floor(countdown.secondsLeft / 60)}m {countdown.secondsLeft % 60}s</span>
    </span>
  );
}
