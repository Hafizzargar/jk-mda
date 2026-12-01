'use client';

import { useState, useEffect, useRef, FormEvent, DragEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import {
  getRecommendedEditorialImage,
  determineDatelineForScope,
  sanitizeDatelineForScope,
  EditorialImageOption,
} from '@/lib/newsroom/ai-synthesizer';
import {
  getCanonicalCategory,
  DISTRICT_GROUPS,
  NEWS_SCOPES,
  NEWS_TOPICS,
} from '@/lib/taxonomy-options';

export interface AutonomousScanLog {
  id: string;
  timestamp: string;
  status: 'generated' | 'skipped' | 'cooldown' | 'error';
  beat?: string;
  district?: string;
  headline?: string;
  reason: string;
  ageHours?: number | null;
  articleId?: string;
  sourceUrl?: string;
}

interface YouTubeSource {
  id: string;
  channel_name: string;
  channel_url: string;
  channel_id: string;
  country: string;
  region: string;
  language: string;
  category: string;
  is_active: boolean;
  collection_frequency_minutes: number;
  last_checked_at: string | null;
  last_video_published_at: string | null;
  last_error: string | null;
  video_count?: number;
  created_at: string;
}

interface YouTubeVideo {
  id: string;
  source_id: string;
  video_id: string;
  title: string;
  description: string;
  thumbnail_url: string;
  video_url: string;
  published_at: string;
  processing_status: 'discovered' | 'analyzing' | 'draft_proposed' | 'approved' | 'rejected' | 'manual_review_needed' | 'failed';
  has_transcript: boolean;
  proposed_headline: string | null;
  proposed_summary: string | null;
  proposed_category: string | null;
  article_id: string | null;
  ai_analysis: {
    headline?: string;
    summary?: string;
    category?: string;
    scope?: 'International' | 'National' | 'State (Jammu & Kashmir)' | 'Chenab Valley' | 'Local News (J&K)' | string;
    district?: string | null;
    division?: string;
    keyFacts?: string[];
    articleBodyMarkdown?: string;
    featured_image_url?: string;
    uncertaintyNotes?: string;
    is_multi_story_bulletin?: boolean;
    stories?: Array<{
      headline: string;
      scope: string;
      category: string;
      summary: string;
      keyFacts?: string[];
    }>;
  } | null;
  youtube_sources?: {
    channel_name: string;
    country: string;
    region: string;
    language: string;
    category: string;
  };
}

export interface DistrictQuotaConfig {
  min: number;
  max: number;
  priority?: 'high' | 'normal' | 'low';
}

export interface BeatQuotaConfig {
  min: number;
  max: number;
  districts?: Record<string, DistrictQuotaConfig>;
}

export interface BeatDefinition {
  min: number;
  max: number;
  name: string;
  subtitle: string;
  priority?: boolean;
  districts?: Record<string, { min: number; max: number; name: string; priority: 'high' | 'normal' | 'low' }>;
}

const DEFAULT_BEAT_QUOTAS: Record<string, BeatDefinition> = {
  chenab_valley: {
    min: 3,
    max: 6,
    name: 'Chenab Valley',
    subtitle: 'Doda, Kishtwar, Ramban',
    priority: true,
    districts: {
      doda: { min: 1, max: 2, name: 'Doda', priority: 'high' },
      kishtwar: { min: 1, max: 2, name: 'Kishtwar', priority: 'high' },
      ramban: { min: 1, max: 2, name: 'Ramban', priority: 'normal' },
    },
  },
  jammu: {
    min: 2,
    max: 5,
    name: 'Jammu Plains',
    subtitle: 'Jammu, Samba, Kathua',
    districts: {
      jammu: { min: 1, max: 2, name: 'Jammu', priority: 'high' },
      samba: { min: 0, max: 1, name: 'Samba', priority: 'normal' },
      kathua: { min: 0, max: 1, name: 'Kathua', priority: 'normal' },
      udhampur: { min: 0, max: 1, name: 'Udhampur', priority: 'normal' },
      reasi: { min: 0, max: 1, name: 'Reasi', priority: 'normal' },
    },
  },
  kashmir: {
    min: 2,
    max: 5,
    name: 'Kashmir Valley',
    subtitle: 'Srinagar & Valley',
    districts: {
      srinagar: { min: 1, max: 2, name: 'Srinagar', priority: 'high' },
      anantnag: { min: 0, max: 1, name: 'Anantnag', priority: 'normal' },
      baramulla: { min: 0, max: 1, name: 'Baramulla', priority: 'normal' },
      pulwama: { min: 0, max: 1, name: 'Pulwama', priority: 'normal' },
      kupwara: { min: 0, max: 1, name: 'Kupwara', priority: 'normal' },
      budgam: { min: 0, max: 1, name: 'Budgam', priority: 'normal' },
      ganderbal: { min: 0, max: 1, name: 'Ganderbal', priority: 'normal' },
      kulgam: { min: 0, max: 1, name: 'Kulgam', priority: 'normal' },
      bandipora: { min: 0, max: 1, name: 'Bandipora', priority: 'normal' },
      shopian: { min: 0, max: 1, name: 'Shopian', priority: 'normal' },
    },
  },
  leh_ladakh: {
    min: 2,
    max: 3,
    name: 'Leh & Ladakh',
    subtitle: 'Leh, Kargil (UT)',
    districts: {
      leh: { min: 1, max: 2, name: 'Leh', priority: 'normal' },
      kargil: { min: 1, max: 2, name: 'Kargil', priority: 'normal' },
    },
  },
  pir_panjal: {
    min: 2,
    max: 3,
    name: 'Pir Panjal',
    subtitle: 'Poonch, Rajouri',
    districts: {
      poonch: { min: 1, max: 2, name: 'Poonch', priority: 'normal' },
      rajouri: { min: 1, max: 2, name: 'Rajouri', priority: 'normal' },
    },
  },
  national: { min: 2, max: 5, name: 'National (India)', subtitle: 'Pan-India Policy' },
  international: { min: 4, max: 5, name: 'International', subtitle: 'Global Diplomacy' },
};

export function YouTubeMonitorWorkspace({ hideHeaderSwitcher = false }: { hideHeaderSwitcher?: boolean }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'radar' | 'drafts' | 'channels' | 'approved' | 'pending_review'>('radar');
  const [draftSubFilter, setDraftSubFilter] = useState<'pending' | 'fresh' | 'approved' | 'all'>('pending');
  const [channels, setChannels] = useState<YouTubeSource[]>([]);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryStats, setDiscoveryStats] = useState<{
    publishedToday?: number;
    discoveredToday: number;
    regionalCount?: number;
    nationalInternationalCount?: number;
    regionalSharePercent?: number;
    dailyTarget: number;
    minDailyTotal?: number;
    maxDailyTotal?: number;
  } | null>(null);
  const [discoveryRegions, setDiscoveryRegions] = useState<Array<{
    id: string;
    name: string;
    shortName: string;
    current: number;
    published?: number;
    min: number;
    max: number;
    deficit: number;
    isMet: boolean;
    isMaxReached: boolean;
    isRegional: boolean;
    districts?: Array<{
      id: string;
      name: string;
      current: number;
      published?: number;
      min: number;
      max: number;
      priority: 'high' | 'normal' | 'low';
      deficit: number;
      isMet: boolean;
      isMaxReached: boolean;
    }>;
  }>>([]);
  const [discoveredArticles, setDiscoveredArticles] = useState<Array<{
    id: string;
    title: string;
    slug: string;
    status: string;
    category: string;
    district: string | null;
    created_at: string;
    source_name: string | null;
    source_url: string | null;
    isAiDraft?: boolean;
    summary?: string | null;
    division?: string | null;
    published_at?: string | null;
  }>>([]);
  const [autoPublishEnabled, setAutoPublishEnabled] = useState(false);
  const [autoPublishDelayMinutes, setAutoPublishDelayMinutes] = useState(5);
  const [isApprovalGuideOpen, setIsApprovalGuideOpen] = useState(false);
  const [publishingArticleId, setPublishingArticleId] = useState<string | null>(null);
  const [scheduledQueue, setScheduledQueue] = useState<Array<{
    articleId: string;
    headline: string;
    category: string;
    district?: string | null;
    scope?: string;
    scheduledFor: string;
    createdAt: string;
    status: 'pending' | 'published' | 'cancelled';
    publishedAt?: string;
  }>>([]);
  const [isTogglingAutoPublish, setIsTogglingAutoPublish] = useState(false);
  const [civicProblems, setCivicProblems] = useState<{
    currentToday: number;
    maxDaily: number;
    lastProblemAt: string | null;
    canDiscoverNow: boolean;
    hoursSinceLastProblem: number | null;
    hoursUntilNextAllowed: number;
  } | null>(null);
  const [isDiscoveringCivic, setIsDiscoveringCivic] = useState(false);
  const [nowTimestamp, setNowTimestamp] = useState(Date.now());
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterScope, setFilterScope] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [showStats, setShowStats] = useState(false);
  const [isRegionalExpanded, setIsRegionalExpanded] = useState(false);
  const [isScanLogsExpanded, setIsScanLogsExpanded] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [addUrl, setAddUrl] = useState('');
  const [addName, setAddName] = useState('');
  const [addCountry, setAddCountry] = useState('India');
  const [addRegion, setAddRegion] = useState('Jammu & Kashmir');
  const [addLanguage, setAddLanguage] = useState('Hindi / Urdu / English');
  const [addCategory, setAddCategory] = useState('Local News');
  const [isAddingChannel, setIsAddingChannel] = useState(false);
  const [wireFeeds, setWireFeeds] = useState<Array<{ name: string; url: string; region?: string; category?: string; status?: string; pollInterval?: string }>>([]);
  const [deletingWire, setDeletingWire] = useState<string | null>(null);
  const [togglingWire, setTogglingWire] = useState<string | null>(null);
  const [hasDisabledWires, setHasDisabledWires] = useState<boolean>(false);
  const [showAddWireModal, setShowAddWireModal] = useState<boolean>(false);
  const [newWireName, setNewWireName] = useState<string>('');
  const [newWireUrl, setNewWireUrl] = useState<string>('');
  const [newWireRegion, setNewWireRegion] = useState<string>('Jammu & Kashmir');
  const [newWireCategory, setNewWireCategory] = useState<string>('Regional Wire');
  const [isAddingWire, setIsAddingWire] = useState<boolean>(false);

  const CHANNEL_PRESETS = [
    {
      label: 'Al Jazeera English',
      url: 'https://www.youtube.com/@aljazeeraenglish',
      name: 'Al Jazeera English',
      country: 'International',
      region: 'Global',
      language: 'English',
      category: 'International',
    },
    {
      label: 'BBC News',
      url: 'https://www.youtube.com/@BBCNews',
      name: 'BBC News',
      country: 'United Kingdom',
      region: 'Global',
      language: 'English',
      category: 'International',
    },
    {
      label: 'WION News',
      url: 'https://www.youtube.com/@WION',
      name: 'WION',
      country: 'India',
      region: 'Global',
      language: 'English',
      category: 'International',
    },
    {
      label: 'The Kashmir Crown',
      url: 'https://www.youtube.com/@thekashmircrown',
      name: 'The Kashmir Crown',
      country: 'India',
      region: 'Jammu & Kashmir',
      language: 'Kashmiri / Urdu',
      category: 'Local News',
    },
    {
      label: 'DD News',
      url: 'https://www.youtube.com/@DDNewsOfficial',
      name: 'DD News',
      country: 'India',
      region: 'National',
      language: 'Hindi / English',
      category: 'National Affairs & Analysis',
    },
    {
      label: 'Abhisar Sharma',
      url: 'https://www.youtube.com/@abhisar_sharma',
      name: 'Abhisar Sharma',
      country: 'India',
      region: 'National',
      language: 'Hindi',
      category: 'National Affairs & Analysis',
    },
  ];

  const applyChannelPreset = (p: typeof CHANNEL_PRESETS[0]) => {
    setAddUrl(p.url);
    setAddName(p.name);
    setAddCountry(p.country);
    setAddRegion(p.region);
    setAddLanguage(p.language);
    setAddCategory(p.category);
  };

  const [reviewVideo, setReviewVideo] = useState<YouTubeVideo | null>(null);
  const [editHeadline, setEditHeadline] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editCategory, setEditCategory] = useState('Politics');
  const [editScope, setEditScope] = useState<'Local News (J&K)' | 'National' | 'International'>('National');
  const [editDistrict, setEditDistrict] = useState('');
  const [editBody, setEditBody] = useState('');
  const [showEditBody, setShowEditBody] = useState(false);
  const [editImage, setEditImage] = useState('');
  const [imageAlternatives, setImageAlternatives] = useState<EditorialImageOption[]>([]);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadImageError, setUploadImageError] = useState<string | null>(null);
  const [isImageDragging, setIsImageDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [quickSocialUrl, setQuickSocialUrl] = useState('');
  const [quickSocialText, setQuickSocialText] = useState('');
  const [isQuickIngesting, setIsQuickIngesting] = useState(false);
  const [showQuickIngestBox, setShowQuickIngestBox] = useState(false);

  const [autoPilot, setAutoPilot] = useState<boolean>(true);
  const [autoPilotIntervalMinutes, setAutoPilotIntervalMinutes] = useState<number>(3);
  const [freshnessHours, setFreshnessHours] = useState<number>(6);
  const [geminiCooldownMinutes, setGeminiCooldownMinutes] = useState(20);
  const [isSavingGeminiCooldown, setIsSavingGeminiCooldown] = useState(false);
  const [countdown, setCountdown] = useState<number>(180);
  const isSyncingRef = useRef(false);
  const isDiscoveringRef = useRef(false);
  const discoveryAbortControllerRef = useRef<AbortController | null>(null);
  const nextScanTimestampRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedAutoPilot = localStorage.getItem('kjin_autopilot_enabled');
    if (savedAutoPilot !== null) {
      setAutoPilot(savedAutoPilot === 'true');
    }
    const savedInterval = localStorage.getItem('kjin_autopilot_interval');
    if (savedInterval && !isNaN(Number(savedInterval))) {
      setAutoPilotIntervalMinutes(Number(savedInterval));
    }
    const savedFreshness = localStorage.getItem('kjin_freshness_hours');
    if (savedFreshness && !isNaN(Number(savedFreshness))) {
      setFreshnessHours(Number(savedFreshness));
    }
    const savedNext = localStorage.getItem('kjin_autopilot_next_scan_timestamp');
    if (savedNext && !isNaN(Number(savedNext))) {
      const diff = Math.ceil((Number(savedNext) - Date.now()) / 1000);
      if (diff > 0) {
        setCountdown(diff);
        nextScanTimestampRef.current = Number(savedNext);
      }
    }
  }, []);

  const [beatQuotas, setBeatQuotas] = useState<Record<string, BeatQuotaConfig>>({
    chenab_valley: {
      min: 3,
      max: 6,
      districts: {
        doda: { min: 1, max: 2, priority: 'high' },
        kishtwar: { min: 1, max: 2, priority: 'high' },
        ramban: { min: 1, max: 2, priority: 'normal' },
      },
    },
    jammu: {
      min: 2,
      max: 5,
      districts: {
        jammu: { min: 1, max: 2, priority: 'high' },
        samba: { min: 0, max: 1, priority: 'normal' },
        kathua: { min: 0, max: 1, priority: 'normal' },
        udhampur: { min: 0, max: 1, priority: 'normal' },
        reasi: { min: 0, max: 1, priority: 'normal' },
      },
    },
    kashmir: {
      min: 2,
      max: 5,
      districts: {
        srinagar: { min: 1, max: 2, priority: 'high' },
        anantnag: { min: 0, max: 1, priority: 'normal' },
        baramulla: { min: 0, max: 1, priority: 'normal' },
        pulwama: { min: 0, max: 1, priority: 'normal' },
        kupwara: { min: 0, max: 1, priority: 'normal' },
        budgam: { min: 0, max: 1, priority: 'normal' },
        ganderbal: { min: 0, max: 1, priority: 'normal' },
        kulgam: { min: 0, max: 1, priority: 'normal' },
        bandipora: { min: 0, max: 1, priority: 'normal' },
        shopian: { min: 0, max: 1, priority: 'normal' },
      },
    },
    leh_ladakh: {
      min: 2,
      max: 3,
      districts: {
        leh: { min: 1, max: 2, priority: 'normal' },
        kargil: { min: 1, max: 2, priority: 'normal' },
      },
    },
    pir_panjal: {
      min: 2,
      max: 3,
      districts: {
        poonch: { min: 1, max: 2, priority: 'normal' },
        rajouri: { min: 1, max: 2, priority: 'normal' },
      },
    },
    national: { min: 2, max: 5 },
    international: { min: 4, max: 5 },
  });
  const [isQuotasModalOpen, setIsQuotasModalOpen] = useState(false);
  const [isSavingQuotas, setIsSavingQuotas] = useState(false);
  const [editingQuotas, setEditingQuotas] = useState<Record<string, BeatQuotaConfig>>({});
  const [civicMaxDaily, setCivicMaxDaily] = useState<number>(2);
  const [civicIntervalHours, setCivicIntervalHours] = useState<number>(6);
  const [isCivicModalOpen, setIsCivicModalOpen] = useState(false);
  const [isSavingCivicSettings, setIsSavingCivicSettings] = useState(false);
  const [expandedBeatDistricts, setExpandedBeatDistricts] = useState<Record<string, boolean>>({
    chenab_valley: true,
  });
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [scanLogs, setScanLogs] = useState<AutonomousScanLog[]>([]);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);
  const [isClearingLogs, setIsClearingLogs] = useState(false);

  function formatScanTimestamp(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return iso;
    }
  }

  function formatScanRelativeTime(iso: string): string {
    try {
      const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (diffSec < 45) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHours = Math.floor(diffMin / 60);
      return `${diffHours}h ago`;
    } catch {
      return '';
    }
  }

  function formatTimeAgo(iso?: string): string {
    if (!iso) return '12 min ago';
    try {
      const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin} min ago`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours} hr ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return '12 min ago';
    }
  }

  async function handleRefreshScanLogs() {
    setIsRefreshingLogs(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/discovery/run', {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.scanLogs)) {
          setScanLogs(data.scanLogs.slice(0, 10));
        }
      }
    } catch (err) {
      console.error('Error refreshing scan logs:', err);
    } finally {
      setIsRefreshingLogs(false);
    }
  }

  async function handleClearScanLogs() {
    setIsClearingLogs(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/discovery/run', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (res.ok) {
        setScanLogs([]);
        setFeedback({ text: 'Scan diagnostic log cleared.', type: 'success' });
      }
    } catch (err: any) {
      setFeedback({ text: err.message || 'Failed to clear scan logs.', type: 'error' });
    } finally {
      setIsClearingLogs(false);
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      if (tabParam === 'drafts' || tabParam === 'channels' || tabParam === 'radar' || tabParam === 'approved' || tabParam === 'pending_review') {
        setActiveTab(tabParam as any);
      } else {
        const savedTab = localStorage.getItem('kjin_newsroom_active_tab');
        if (savedTab === 'drafts' || savedTab === 'channels' || savedTab === 'radar' || savedTab === 'approved' || savedTab === 'pending_review') {
          setActiveTab(savedTab as any);
        }
      }
    }
  }, []);

  const handleTabChange = (tab: 'radar' | 'drafts' | 'channels' | 'approved' | 'pending_review') => {
    setActiveTab(tab);
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      localStorage.setItem('kjin_newsroom_active_tab', tab);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.toString());
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const now = Date.now();
    if (!nextScanTimestampRef.current || nextScanTimestampRef.current <= now) {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('kjin_autopilot_next_scan_timestamp') : null;
      if (saved && !isNaN(Number(saved)) && Number(saved) > now) {
        nextScanTimestampRef.current = Number(saved);
      } else {
        nextScanTimestampRef.current = now + autoPilotIntervalMinutes * 60 * 1000;
        if (typeof window !== 'undefined') {
          localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(nextScanTimestampRef.current));
        }
      }
    }

    const ticker = setInterval(() => {
      const current = Date.now();
      setNowTimestamp(current);

      if (autoPilot) {
        if (!nextScanTimestampRef.current || nextScanTimestampRef.current <= current) {
          if (!isDiscoveringRef.current) {
            handleDiscoverNow(true);
          }
          if (!isSyncingRef.current) {
            handleSyncNow(true);
          }
          const nextTarget = current + autoPilotIntervalMinutes * 60 * 1000;
          nextScanTimestampRef.current = nextTarget;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(nextTarget));
          }
        }

        const remainingSecs = Math.max(0, Math.ceil((nextScanTimestampRef.current - current) / 1000));
        setCountdown(remainingSecs);
      }
    }, 1000);

    return () => clearInterval(ticker);
  }, [autoPilot, autoPilotIntervalMinutes]);

  function formatCountdownTime(totalSeconds: number): string {
    if (totalSeconds >= 3600) {
      const hours = Math.floor(totalSeconds / 3600);
      const mins = Math.floor((totalSeconds % 3600) / 60);
      return `${hours}h ${mins}m`;
    }
    if (totalSeconds >= 60) {
      const mins = Math.floor(totalSeconds / 60);
      const secs = totalSeconds % 60;
      return `${mins}m ${secs.toString().padStart(2, '0')}s`;
    }
    return `${totalSeconds}s`;
  }

  async function handleUpdateAutoPilotSettings(newInterval: number, newEnabled: boolean) {
    setAutoPilotIntervalMinutes(newInterval);
    setAutoPilot(newEnabled);
    const newNextMs = Date.now() + newInterval * 60 * 1000;
    nextScanTimestampRef.current = newNextMs;
    setCountdown(newInterval * 60);
    if (typeof window !== 'undefined') {
      localStorage.setItem('kjin_autopilot_interval', String(newInterval));
      localStorage.setItem('kjin_autopilot_enabled', String(newEnabled));
      localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(newNextMs));
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          interval_minutes: newInterval,
          auto_pilot_enabled: newEnabled,
          next_scan_at: new Date(newNextMs).toISOString(),
          beat_quotas: beatQuotas,
        }),
      });
      setFeedback({
        text: `Autonomous Radar schedule updated: Running discovery & sync every ${newInterval >= 60 ? `${newInterval / 60} hour(s)` : `${newInterval} minute(s)`} (${newEnabled ? 'Active' : 'Paused'}).`,
        type: 'success',
      });
      if (newEnabled) {
        handleDiscoverNow(true);
      }
    } catch (err) {
      console.error('Failed to save auto-pilot settings:', err);
    }
  }

  function handleStopScanning() {
    if (discoveryAbortControllerRef.current) {
      discoveryAbortControllerRef.current.abort();
      discoveryAbortControllerRef.current = null;
    }
    setIsDiscovering(false);
    isDiscoveringRef.current = false;
    setFeedback({
      text: '🛑 Discovery scan stopped.',
      type: 'success',
    });
  }

  async function handleStopRadar() {
    handleStopScanning();
    await handleUpdateAutoPilotSettings(autoPilotIntervalMinutes, false);
  }

  function formatFreshnessBadgeText(hours: number): string {
    if (hours < 1) {
      const mins = Math.round(hours * 60);
      return `< ${mins}m`;
    }
    return `< ${hours}h`;
  }

  async function handleUpdateFreshnessHours(newHours: number) {
    const clamped = Math.max(0.08, Math.min(72, Number(newHours) || 6));
    setFreshnessHours(clamped);
    if (typeof window !== 'undefined') {
      localStorage.setItem('kjin_freshness_hours', String(clamped));
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          freshness_hours: clamped,
        }),
      });
      const badge = formatFreshnessBadgeText(clamped);
      const label = clamped < 1 ? `${Math.round(clamped * 60)} minute(s)` : `${clamped} hour(s)`;
      setFeedback({
        text: `Freshness Window updated to ${badge}. News older than ${label} will be strictly rejected.`,
        type: 'success',
      });
    } catch (err) {
      console.error('Failed to update freshness window:', err);
    }
  }

  async function handleUpdateGeminiCooldownMinutes(newMinutes: number) {
    const previousMinutes = geminiCooldownMinutes;
    setGeminiCooldownMinutes(newMinutes);
    setIsSavingGeminiCooldown(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Sign in to update Gemini cooldown settings.');
      const response = await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ gemini_cooldown_minutes: newMinutes }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Failed to update Gemini cooldown.');
      }

      setFeedback({
        text: `Gemini quota cooldown set to ${newMinutes} minutes. ${
          result.active_cooldown_updated
            ? 'The current cooldown was updated too.'
            : 'This applies the next time Gemini reports a quota limit.'
        }`,
        type: 'success',
      });
    } catch (error) {
      setGeminiCooldownMinutes(previousMinutes);
      console.error('Failed to update Gemini cooldown:', error);
      setFeedback({
        text: error instanceof Error ? error.message : 'Failed to update Gemini cooldown.',
        type: 'error',
      });
    } finally {
      setIsSavingGeminiCooldown(false);
    }
  }

  async function handleSaveBeatQuotas(newQuotas: Record<string, BeatQuotaConfig>) {
    setIsSavingQuotas(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          interval_minutes: autoPilotIntervalMinutes,
          auto_pilot_enabled: autoPilot,
          beat_quotas: newQuotas,
        }),
      });
      if (!res.ok) throw new Error('Failed to save beat quotas.');
      setBeatQuotas(newQuotas);
      setIsQuotasModalOpen(false);
      setFeedback({
        text: '✅ Editorial Beat and District Target Quotas updated! Radar will discover news according to your exact regional & district limits.',
        type: 'success',
      });
      await loadData();
    } catch (err: any) {
      console.error('Failed to save beat quotas:', err);
      setFeedback({ text: err.message || 'Failed to save beat quotas.', type: 'error' });
    } finally {
      setIsSavingQuotas(false);
    }
  }

  async function handleSaveCivicSettings(maxDaily: number, intervalHours: number) {
    setIsSavingCivicSettings(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/youtube/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          civic_max_daily: maxDaily,
          civic_interval_hours: intervalHours,
        }),
      });
      if (!res.ok) throw new Error('Failed to save civic settings.');
      setCivicMaxDaily(maxDaily);
      setCivicIntervalHours(intervalHours);
      setIsCivicModalOpen(false);
      setFeedback({
        text: `✅ Ground problems policy updated: ${maxDaily} problems/day with ${intervalHours}h auto-pacing. Manual publishing remains instant!`,
        type: 'success',
      });
      await loadData();
    } catch (err: any) {
      console.error('Failed to save civic settings:', err);
      setFeedback({ text: err.message || 'Failed to save civic settings.', type: 'error' });
    } finally {
      setIsSavingCivicSettings(false);
    }
  }

  async function handleDiscoverDistrict(beatId: string, districtId: string) {
    if (isDiscoveringRef.current || isDiscovering) return;
    isDiscoveringRef.current = true;
    setIsDiscovering(true);
    setFeedback({
      text: `🛰️ Radar searching web for verified news specifically in ${districtId.toUpperCase()} (${beatId})...`,
      type: 'success',
    });
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/discovery/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ beat_id: beatId, district_id: districtId, force: true }),
      });
      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok && data.success && data.discovered) {
        setFeedback({
          text: `✨ Discovered breaking story for ${districtId.toUpperCase()}: "${data.headline}"! Sent to Pending Approval queue.`,
          type: 'success',
        });
        await loadData();
      } else {
        if (data.skipped) {
          setFeedback({ text: `ℹ️ ${data.reason}`, type: 'success' });
        } else {
          setFeedback({ text: data.reason || data.error || `Discovery complete for ${districtId}. No new breaking events found.`, type: 'error' });
        }
      }
    } catch (err: any) {
      setFeedback({ text: err.message || 'Discovery network error.', type: 'error' });
    } finally {
      setIsDiscovering(false);
      isDiscoveringRef.current = false;
    }
  }

  async function handleDiscoverCivicProblem(districtId?: string) {
    if (isDiscoveringRef.current || isDiscovering || isDiscoveringCivic) return;
    setIsDiscoveringCivic(true);
    setFeedback({
      text: `🚨 Investigating grassroots civic issues & public grievances${districtId ? ` in ${districtId.toUpperCase()}` : ' across J&K / Ladakh'} (water, electricity, internet blackouts in remote pockets like Sarthal/Bani)...`,
      type: 'success',
    });
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/discovery/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ topic: 'civic_problems', district_id: districtId, force: true }),
      });
      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (data?.civicProblemsStatus) {
        setCivicProblems(data.civicProblemsStatus);
      }
      if (res.ok && data.success && data.discovered) {
        setFeedback({
          text: `🚨 Discovered ground grievance report: "${data.headline}" (${data.district || 'J&K'})! Deposited into editorial desk.`,
          type: 'success',
        });
        await loadData();
      } else {
        if (data.skipped) {
          setFeedback({ text: `ℹ️ ${data.reason}`, type: 'success' });
        } else {
          setFeedback({ text: data.reason || data.error || 'Civic issue surveillance complete. No new unaddressed breakdowns reported.', type: 'error' });
        }
      }
    } catch (err: any) {
      setFeedback({ text: err.message || 'Civic discovery network error.', type: 'error' });
    } finally {
      setIsDiscoveringCivic(false);
    }
  }

  const handleToggleAutoPublish = async (override?: boolean, customDelay?: number) => {
    const nextState = override !== undefined ? override : !autoPublishEnabled;
    const delayToUse = customDelay !== undefined ? customDelay : autoPublishDelayMinutes;
    setIsTogglingAutoPublish(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Not authenticated.');

      const res = await fetch('/api/newsroom/auto-publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'toggle',
          enabled: nextState,
          delay_minutes: delayToUse,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to update auto-publish state.');
      }

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      setAutoPublishEnabled(Boolean(data.enabled));
      if (data.delay_minutes) {
        setAutoPublishDelayMinutes(Number(data.delay_minutes));
      }
      setFeedback({
        type: 'success',
        text: data.enabled
          ? `⚡ Autonomous Auto-Approval ENABLED: Stories will auto-publish after a ${data.delay_minutes || delayToUse}-minute safety buffer with immediate email alert.`
          : '✋ Manual Review Mode ENABLED: Stories wait in queue for your manual review and approval before going live.',
      });
      setTimeout(() => setFeedback(null), 6000);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not update approval mode setting.',
      });
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setIsTogglingAutoPublish(false);
    }
  };

  const handlePublishNow = async (articleId: string) => {
    setPublishingArticleId(articleId);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error('Not authenticated.');

      const res = await fetch('/api/newsroom/auto-publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'publish_now',
          article_id: articleId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to publish story.');
      }

      setDiscoveredArticles((prev) =>
        prev.map((item) => (item.id === articleId ? { ...item, status: 'published' } : item))
      );
      setFeedback({
        type: 'success',
        text: '🚀 Breaking story approved & published live to the public website immediately!',
      });
      setTimeout(() => setFeedback(null), 4000);
      await loadData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Publish now failed.',
      });
      setTimeout(() => setFeedback(null), 4000);
    } finally {
      setPublishingArticleId(null);
    }
  };

  const handleDismissArticle = async (articleId: string) => {
    try {
      const art = discoveredArticles.find((a) => a.id === articleId);
      if (art?.isAiDraft) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (token) {
          fetch('/api/newsroom/ai-drafts', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ draft_id: articleId, action: 'reject' }),
          }).catch(() => {});
        }
      }
      setDiscoveredArticles((prev) => prev.filter((a) => a.id !== articleId));
      setFeedback({
        type: 'success',
        text: 'Story dismissed from pending review queue.',
      });
      setTimeout(() => setFeedback(null), 3000);
    } catch {
      setDiscoveredArticles((prev) => prev.filter((a) => a.id !== articleId));
    }
  };

  async function loadData() {
    setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push('/login');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role_key')
        .eq('id', sessionData.session.user.id)
        .single();

      if (!profile || ['editor', 'author'].includes(profile.role_key)) {
        router.push('/');
        return;
      }
      const token = sessionData.session.access_token;

      const [channelsRes, videosRes, settingsRes, discoveryRes] = await Promise.all([
        fetch('/api/newsroom/youtube/channels', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/newsroom/youtube/videos?limit=40', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/newsroom/youtube/settings', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/newsroom/discovery/run', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (discoveryRes && discoveryRes.ok) {
        const dData = await discoveryRes.json();
        if (dData.stats) {
          setDiscoveryStats(dData.stats);
        }
        if (Array.isArray(dData.regions)) {
          setDiscoveryRegions(dData.regions);
        }
        if (Array.isArray(dData.recentDiscoveries)) {
          setDiscoveredArticles(dData.recentDiscoveries);
        }
        if (dData.autoPublish) {
          setAutoPublishEnabled(Boolean(dData.autoPublish.enabled));
          setAutoPublishDelayMinutes(Number(dData.autoPublish.delayMinutes) || 5);
          if (Array.isArray(dData.autoPublish.scheduledQueue)) {
            setScheduledQueue(dData.autoPublish.scheduledQueue);
          }
        }
        if (dData.civicProblems) {
          setCivicProblems(dData.civicProblems);
        }
        if (Array.isArray(dData.scanLogs)) {
          setScanLogs(dData.scanLogs.slice(0, 10));
        }
      }

      if (settingsRes.ok) {
        const sData = await settingsRes.json();
        if (Array.isArray(sData.scan_logs) && sData.scan_logs.length > 0) {
          setScanLogs((prev) => (prev.length === 0 ? sData.scan_logs.slice(0, 10) : prev));
        }
        const mins = sData.interval_minutes !== undefined && !isNaN(Number(sData.interval_minutes))
          ? Number(sData.interval_minutes)
          : 3;
        const enabled = sData.auto_pilot_enabled !== false;
        setAutoPilotIntervalMinutes(mins);
        setAutoPilot(enabled);

        if (sData.freshness_hours !== undefined && !isNaN(Number(sData.freshness_hours))) {
          const hours = Math.max(0.08, Math.min(72, Number(sData.freshness_hours)));
          setFreshnessHours(hours);
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_freshness_hours', String(hours));
          }
        }
        if (sData.gemini_cooldown_minutes !== undefined) {
          setGeminiCooldownMinutes(Number(sData.gemini_cooldown_minutes));
        }

        let targetNextMs = 0;
        if (sData.next_scan_at) {
          const parsed = new Date(sData.next_scan_at).getTime();
          if (!isNaN(parsed) && parsed > Date.now()) {
            targetNextMs = parsed;
          }
        }

        if (!targetNextMs) {
          const localSaved = typeof window !== 'undefined' ? localStorage.getItem('kjin_autopilot_next_scan_timestamp') : null;
          if (localSaved && !isNaN(Number(localSaved)) && Number(localSaved) > Date.now()) {
            targetNextMs = Number(localSaved);
          }
        }

        if (!targetNextMs) {
          const remainingSecs = sData.remaining_seconds && Number(sData.remaining_seconds) > 0
            ? Number(sData.remaining_seconds)
            : mins * 60;
          targetNextMs = Date.now() + remainingSecs * 1000;
        }

        nextScanTimestampRef.current = targetNextMs;
        const remainingSecs = Math.max(0, Math.ceil((targetNextMs - Date.now()) / 1000));
        setCountdown(remainingSecs);

        if (typeof window !== 'undefined') {
          localStorage.setItem('kjin_autopilot_interval', String(mins));
          localStorage.setItem('kjin_autopilot_enabled', String(enabled));
          localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(targetNextMs));
        }
        if (sData.beat_quotas) {
          setBeatQuotas((prev) => ({ ...prev, ...sData.beat_quotas }));
        }
        if (sData.civic_max_daily !== undefined) {
          setCivicMaxDaily(Number(sData.civic_max_daily));
        }
        if (sData.civic_interval_hours !== undefined) {
          setCivicIntervalHours(Number(sData.civic_interval_hours));
        }
        if (sData.auto_publish_enabled !== undefined) {
          setAutoPublishEnabled(Boolean(sData.auto_publish_enabled));
        }
        if (sData.auto_publish_delay_minutes !== undefined) {
          setAutoPublishDelayMinutes(Number(sData.auto_publish_delay_minutes) || 5);
        }
        if (Array.isArray(sData.scheduled_queue)) {
          setScheduledQueue(sData.scheduled_queue);
        }
      }

      if (channelsRes.ok) {
        const cData = await channelsRes.json();
        setChannels(cData.channels || []);
        if (Array.isArray(cData.wireFeeds)) {
          setWireFeeds(cData.wireFeeds);
        }
        setHasDisabledWires(Boolean(cData.hasDisabledWires));
      }

      if (videosRes.ok) {
        const vData = await videosRes.json();
        setVideos(vData.videos || []);
      }
    } catch (err) {
      console.error(err);
      setFeedback({ text: 'Failed to load YouTube monitor data.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function handleSyncNow(silent = false) {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    if (!silent) {
      setIsSyncing(true);
      setFeedback(null);
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok) {
        if (!silent || (data.newVideosFound && data.newVideosFound > 0)) {
          setFeedback({
            text: `Sync complete! Checked ${data.channelsChecked} channels. Discovered ${data.newVideosFound} new videos (${data.draftsProposed} Gemini drafts generated, ${data.articlesPublished || 0} auto-published).`,
            type: 'success',
          });
        }
        await loadData();
      } else if (!silent) {
        setFeedback({ text: data.error || 'Sync failed.', type: 'error' });
      }
    } catch (err: any) {
      if (!silent) {
        setFeedback({ text: err.message || 'Sync network error.', type: 'error' });
      }
    } finally {
      setIsSyncing(false);
      isSyncingRef.current = false;
    }
  }

  async function handleDiscoverNow(silent?: boolean | unknown) {
    const isSilent = silent === true;
    if (isDiscoveringRef.current || isDiscovering) return;
    isDiscoveringRef.current = true;
    if (!isSilent) {
      setIsDiscovering(true);
      setFeedback(null);
    }
    const abortController = new AbortController();
    discoveryAbortControllerRef.current = abortController;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/discovery/run', {
        method: 'POST',
        signal: abortController.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok && data.success && data.discovered) {
        setFeedback({
          text: `✨ Discovered breaking story: "${data.headline}" (${data.scope} • ${data.beat})! Sent to Pending Approval queue.`,
          type: 'success',
        });
        await loadData();
      } else if (!isSilent) {
        if (data.skipped) {
          setFeedback({ text: `ℹ️ ${data.reason}`, type: 'success' });
        } else {
          setFeedback({ text: data.reason || data.error || 'Discovery cycle finished. No new breaking events detected.', type: 'error' });
        }
      } else {
        await loadData();
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return;
      }
      if (!isSilent) {
        setFeedback({ text: err.message || 'Discovery network error.', type: 'error' });
      }
    } finally {
      setIsDiscovering(false);
      isDiscoveringRef.current = false;
      discoveryAbortControllerRef.current = null;
    }
  }

  async function handleAddChannel(e: FormEvent) {
    e.preventDefault();
    if (!addUrl.trim()) return;

    setIsAddingChannel(true);
    setFeedback(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          url: addUrl.trim(),
          channel_name: addName.trim() || undefined,
          country: addCountry,
          region: addRegion,
          language: addLanguage,
          category: addCategory,
        }),
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok) {
        setFeedback({
          text: `Channel "${data.channel.channel_name}" successfully registered for surveillance!`,
          type: 'success',
        });
        setShowAddModal(false);
        setAddUrl('');
        setAddName('');
        await loadData();
      } else {
        setFeedback({ text: data.error || 'Failed to add channel.', type: 'error' });
      }
    } catch (err: any) {
      setFeedback({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setIsAddingChannel(false);
    }
  }

  async function handleToggleChannel(channel: YouTubeSource) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const nextActive = !channel.is_active;
      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ id: channel.id, is_active: nextActive }),
      });

      if (res.ok) {
        setChannels((prev) =>
          prev.map((c) => (c.id === channel.id ? { ...c, is_active: nextActive } : c))
        );
        setFeedback({
          text: `Channel ${channel.channel_name} is now ${nextActive ? 'Active' : 'Paused'}.`,
          type: 'success',
        });
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDeleteChannel(channel: YouTubeSource) {
    if (!confirm(`Are you sure you want to remove ${channel.channel_name}? Previously drafted articles will remain intact.`)) {
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch(`/api/newsroom/youtube/channels?id=${channel.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      if (res.ok) {
        setChannels((prev) => prev.filter((c) => c.id !== channel.id));
        setFeedback({ text: `Channel ${channel.channel_name} removed.`, type: 'success' });
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleToggleWireFeed(wf: { name: string; url: string; status?: string }) {
    const nextEnabled = wf.status === 'disabled';
    setTogglingWire(wf.url);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'toggle_wire',
          wire_url: wf.url,
          wire_name: wf.name,
          enabled: nextEnabled,
        }),
      });

      if (res.ok) {
        const nextStatus = nextEnabled ? 'active' : 'disabled';
        setWireFeeds((prev) =>
          prev.map((item) =>
            item.url === wf.url && item.name === wf.name ? { ...item, status: nextStatus } : item
          )
        );
        setFeedback({
          text: `Source "${wf.name}" is now ${nextEnabled ? 'Active' : 'Disabled'}.`,
          type: 'success',
        });
      } else {
        const err = await res.json().catch(() => ({}));
        setFeedback({ text: err.error || 'Failed to update wire feed status.', type: 'error' });
      }
    } catch {
      setFeedback({ text: 'Network error while updating wire feed status.', type: 'error' });
    } finally {
      setTogglingWire(null);
    }
  }

  async function handleDeleteWireFeed(wf: { name: string; url: string }) {
    if (!window.confirm(`Are you sure you want to remove "${wf.name}" from wire monitoring? It will no longer be polled.`)) {
      return;
    }
    setDeletingWire(wf.url);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch(`/api/newsroom/youtube/channels?wire_url=${encodeURIComponent(wf.url)}&wire_name=${encodeURIComponent(wf.name)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      if (res.ok) {
        setWireFeeds((prev) => prev.filter((item) => item.url !== wf.url && item.name !== wf.name));
        setHasDisabledWires(true);
        setFeedback({ text: `Wire feed "${wf.name}" removed successfully.`, type: 'success' });
      } else {
        const err = await res.json().catch(() => ({}));
        setFeedback({ text: err.error || 'Failed to remove wire feed.', type: 'error' });
      }
    } catch {
      setFeedback({ text: 'Network error while removing wire feed.', type: 'error' });
    } finally {
      setDeletingWire(null);
    }
  }

  async function handleRestoreWireFeeds() {
    if (!window.confirm('Restore all default wire feeds? Any deleted default feeds will become active again.')) {
      return;
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/channels?reset_wires=true', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      if (res.ok) {
        setFeedback({ text: 'Default wire feeds restored successfully.', type: 'success' });
        await loadData();
      } else {
        setFeedback({ text: 'Failed to restore default wire feeds.', type: 'error' });
      }
    } catch {
      setFeedback({ text: 'Network error while restoring feeds.', type: 'error' });
    }
  }

  async function handleAddCustomWireFeed(e: React.FormEvent) {
    e.preventDefault();
    if (!newWireName.trim() || !newWireUrl.trim()) return;
    setIsAddingWire(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          type: 'wire',
          name: newWireName.trim(),
          url: newWireUrl.trim(),
          region: newWireRegion,
          category: newWireCategory,
        }),
      });

      if (res.ok) {
        setShowAddWireModal(false);
        setNewWireName('');
        setNewWireUrl('');
        setFeedback({ text: `Wire feed "${newWireName.trim()}" registered successfully.`, type: 'success' });
        await loadData();
      } else {
        const err = await res.json().catch(() => ({}));
        setFeedback({ text: err.error || 'Failed to add wire feed.', type: 'error' });
      }
    } catch {
      setFeedback({ text: 'Network error adding wire feed.', type: 'error' });
    } finally {
      setIsAddingWire(false);
    }
  }

  async function handleSynthesizeWithAi(targetVideo?: YouTubeVideo) {
    const video = targetVideo || reviewVideo;
    if (!video) return;

    setIsSynthesizing(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/youtube/synthesize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ video_id: video.id }),
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok && data.draft) {
        let synthScope: 'Local News (J&K)' | 'National' | 'International' = 'National';
        const rawScope = (data.draft.scope || '').toLowerCase();
        if (rawScope.includes('international') || rawScope.includes('global') || rawScope.includes('world')) {
          synthScope = 'International';
        } else if (
          rawScope.includes('state') ||
          rawScope.includes('kashmir') ||
          rawScope.includes('jammu') ||
          rawScope.includes('chenab') ||
          rawScope.includes('local')
        ) {
          synthScope = 'Local News (J&K)';
        } else {
          synthScope = 'National';
        }

        const canonical = getCanonicalCategory(data.draft.category, synthScope);
        const topic = (canonical.name === 'National' || canonical.name === 'International') ? 'Politics' : canonical.name;

        setEditHeadline(data.draft.headline);
        setEditSummary(data.draft.summary);
        setEditCategory(topic);
        setEditScope(synthScope);
        setEditDistrict(synthScope === 'Local News (J&K)' ? (data.draft.district || '') : '');
        setEditBody(data.draft.body_markdown);
        setEditImage(data.draft.featured_image_url || '');
        setImageAlternatives(data.draft.alternative_images || []);

        setVideos((prev) =>
          prev.map((v) =>
            v.id === video.id
              ? {
                  ...v,
                  proposed_headline: data.draft.headline,
                  proposed_summary: data.draft.summary,
                  proposed_category: canonical.name,
                  ai_analysis: {
                    ...v.ai_analysis,
                    headline: data.draft.headline,
                    summary: data.draft.summary,
                    category: canonical.name,
                    scope: synthScope,
                    articleBodyMarkdown: data.draft.body_markdown,
                    featured_image_url: data.draft.featured_image_url,
                  },
                }
              : v
          )
        );
      } else {
        alert(data.error || 'Failed to synthesize English draft.');
      }
    } catch (err: any) {
      alert(err.message || 'Translation/Synthesis error.');
    } finally {
      setIsSynthesizing(false);
    }
  }

  async function handleQuickSocialIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!quickSocialUrl && !quickSocialText) {
      setFeedback({ text: 'Please enter a Facebook, Instagram, or YouTube URL or paste news text.', type: 'error' });
      return;
    }
    setIsQuickIngesting(true);
    setFeedback(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch('/api/newsroom/social/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          url: quickSocialUrl,
          raw_text: quickSocialText,
        }),
      });
      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (!res.ok) throw new Error(data.error || 'Failed to synthesize social post.');

      const mockVideo: any = {
        id: `social-${Date.now()}`,
        title: data.draft.headline,
        description: data.draft.summary,
        video_url: quickSocialUrl || 'https://kjin.in',
        published_at: new Date().toISOString(),
        processing_status: 'draft_proposed',
        proposed_headline: data.draft.headline,
        proposed_summary: data.draft.summary,
        proposed_category: data.draft.category,
        has_transcript: true,
        ai_analysis: {
          ...data.draft,
          articleBodyMarkdown: data.draft.articleBodyMarkdown,
        },
        youtube_sources: {
          channel_name: `${data.platform.toUpperCase()} Wire`,
          country: 'India',
          region: data.draft.division || 'Jammu & Kashmir',
          category: data.draft.category,
        },
      };

      setVideos((prev) => [mockVideo, ...prev]);
      openReviewModal(mockVideo);
      setQuickSocialUrl('');
      setQuickSocialText('');
      setShowQuickIngestBox(false);
      setFeedback({ text: `✨ Successfully synthesized ${data.platform.toUpperCase()} news draft! Review and approve below.`, type: 'success' });
    } catch (err: any) {
      setFeedback({ text: err.message || 'Error processing social news post.', type: 'error' });
    } finally {
      setIsQuickIngesting(false);
    }
  }

  function openReviewModal(video: YouTubeVideo) {
    setReviewVideo(video);
    setShowEditBody(false);

    const rawScope = (video.ai_analysis?.scope as string) || '';
    let scope: 'Local News (J&K)' | 'National' | 'International' = 'National';
    if (
      rawScope === 'International' ||
      rawScope.toLowerCase().includes('international') ||
      rawScope.toLowerCase().includes('global') ||
      video.youtube_sources?.country?.toLowerCase() !== 'india'
    ) {
      scope = 'International';
    } else if (
      rawScope === 'State (Jammu & Kashmir)' ||
      rawScope === 'Chenab Valley' ||
      rawScope.toLowerCase().includes('kashmir') ||
      rawScope.toLowerCase().includes('chenab') ||
      rawScope.toLowerCase().includes('state')
    ) {
      scope = 'Local News (J&K)';
    } else {
      scope = 'National';
    }
    setEditScope(scope);

    const canonical = getCanonicalCategory(
      video.proposed_category || video.youtube_sources?.category,
      scope
    );
    setEditCategory(canonical.name);

    setEditDistrict(scope === 'Local News (J&K)' ? (video.ai_analysis?.district?.toLowerCase() || '') : '');

    setImageAlternatives([]);
    const initialImage = video.ai_analysis?.featured_image_url || '';
    setEditImage(initialImage);

    const rawBody = video.ai_analysis?.articleBodyMarkdown || video.description || '';
    const cleanBody = rawBody
      .replace(/#[a-zA-Z0-9_\u0900-\u097F]+/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/[^\s]+/g, '')
      .trim();

    setEditHeadline(video.proposed_headline || video.title);
    const targetDateline = determineDatelineForScope(
      scope === 'Local News (J&K)' ? 'State (Jammu & Kashmir)' : scope,
      `${video.proposed_headline || video.title} ${video.proposed_summary || video.description || ''}`
    );
    const cleanSummary = sanitizeDatelineForScope(
      video.proposed_summary || video.description?.slice(0, 300) || '',
      scope === 'Local News (J&K)' ? 'State (Jammu & Kashmir)' : scope,
      targetDateline
    );
    setEditSummary(cleanSummary);
    setEditBody(cleanBody);

    const hasNonEnglish = /[\u0900-\u097F\u0600-\u06FF]/.test(
      (video.proposed_headline || video.title) + (video.proposed_summary || video.description)
    );
    const hasHashtags = (video.ai_analysis?.articleBodyMarkdown || video.description || '').includes('#');

    if (hasNonEnglish || hasHashtags || !video.ai_analysis?.articleBodyMarkdown) {
      handleSynthesizeWithAi(video);
    }
  }

  async function handleManualImageUpload(file: File) {
    setUploadImageError(null);
    if (!file.type.startsWith('image/')) {
      setUploadImageError('Please select a valid image file (JPG, PNG, WebP, AVIF, GIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadImageError('Image file size exceeds the 10 MB limit.');
      return;
    }

    setIsUploadingImage(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      const formData = new FormData();
      formData.append('file', file);

      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload image.');
      }

      if (data.url) {
        setEditImage(data.url);
      }
    } catch (err: unknown) {
      console.error('Manual image upload error:', err);
      setUploadImageError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setIsUploadingImage(false);
    }
  }

  async function handleApproveDraft(targetStatus: 'review' | 'draft') {
    if (!reviewVideo) return;
    setIsApproving(true);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const isLocal = editScope === 'Local News (J&K)';
      const finalCategory = isLocal
        ? editCategory
        : (editScope === 'International' ? 'International' : 'National');

      const res = await fetch('/api/newsroom/youtube/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          video_id: reviewVideo.id,
          headline: editHeadline,
          summary: editSummary,
          category: finalCategory,
          topic: editCategory,
          scope: isLocal ? 'State (Jammu & Kashmir)' : editScope,
          district: isLocal ? (editDistrict || null) : null,
          body_markdown: editBody,
          featured_image_url: editImage,
          target_status: targetStatus,
        }),
      });

      const data = await res.json();

      if (Array.isArray(data.scanLogs)) {
        setScanLogs(data.scanLogs.slice(0, 10));
      }

      if (data.next_scan_at) {
        const parsed = new Date(data.next_scan_at).getTime();
        if (!isNaN(parsed) && parsed > Date.now()) {
          nextScanTimestampRef.current = parsed;
          if (typeof window !== 'undefined') {
            localStorage.setItem('kjin_autopilot_next_scan_timestamp', String(parsed));
          }
        }
      }
      if (res.ok) {
        setFeedback({
          text: `Draft approved into official articles (${targetStatus === 'review' ? 'Awaiting Editorial Approval' : 'Saved as Draft'})!`,
          type: 'success',
        });
        setReviewVideo(null);
        await loadData();
      } else {
        alert(data.error || 'Failed to approve draft.');
      }
    } catch (err: any) {
      alert(err.message || 'Network error.');
    } finally {
      setIsApproving(false);
    }
  }

  const approvedVideos = videos.filter((v) => v.processing_status === 'approved');
  const pendingVideos = videos.filter((v) => v.processing_status === 'draft_proposed');
  const freshVideos = videos.filter((v) => (Date.now() - new Date(v.published_at).getTime()) <= 6 * 60 * 60 * 1000);
  const approvedVideosCount = approvedVideos.length;
  const pendingDraftsCount = pendingVideos.length;
  const freshVideosCount = freshVideos.length;
  const pendingReviewArticles = discoveredArticles.filter((a) => a.status === 'review' || a.status === 'draft' || a.isAiDraft);

  const filteredVideos = videos.filter((v) => {
    if (draftSubFilter === 'pending' && v.processing_status !== 'draft_proposed') return false;
    if (draftSubFilter === 'approved' && v.processing_status !== 'approved') return false;
    if (draftSubFilter === 'fresh') {
      const ageMs = Date.now() - new Date(v.published_at).getTime();
      if (ageMs > 6 * 60 * 60 * 1000) return false;
    }
    if (filterStatus !== 'all' && v.processing_status !== filterStatus) return false;
    if (filterScope !== 'all') {
      const scope = v.ai_analysis?.scope || (
        v.youtube_sources?.region?.toLowerCase().includes('chenab')
          ? 'Chenab Valley'
          : v.youtube_sources?.country?.toLowerCase() !== 'india'
          ? 'International'
          : v.youtube_sources?.region?.toLowerCase().includes('kashmir') || v.youtube_sources?.region?.toLowerCase().includes('jammu')
          ? 'State (Jammu & Kashmir)'
          : 'National'
      );
      if (scope !== filterScope) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredVideos.length / itemsPerPage));
  const paginatedVideos = filteredVideos.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="space-y-5 sm:space-y-6 pr-1">
      {/* Unified Switcher: Published & Stories vs AI Queue & History vs Wire & Sources */}
      {!hideHeaderSwitcher && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs shrink-0">
            <Link
              href="/articles?view=articles"
              className="px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <span>📰</span>
              <span>Published &amp; Stories</span>
            </Link>
            <Link
              href="/articles?view=ai"
              className="px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <span>🤖</span>
              <span>AI Queue &amp; History</span>
            </Link>
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap bg-amber-600 text-white shadow-xs"
            >
              <span>⚡</span>
              <span>Wire &amp; Sources</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Global Live Radar Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] text-slate-700 dark:text-slate-300 flex items-center gap-2.5 shadow-2xs">
          <span className={`h-2 w-2 rounded-full ${autoPilot ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          <span suppressHydrationWarning className="flex items-center gap-1.5 font-medium">
            <strong className="font-bold text-slate-900 dark:text-white">Radar is on</strong>
            <span className="text-slate-400">·</span>
            <span suppressHydrationWarning className="text-slate-600 dark:text-slate-300">
              Next scan in {formatCountdownTime(countdown)}
            </span>
          </span>
          <select
            aria-label="Change radar scan interval"
            value={autoPilotIntervalMinutes}
            onChange={(e) => handleUpdateAutoPilotSettings(Number(e.target.value), autoPilot)}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-xs px-2 py-0.5 outline-none cursor-pointer hover:bg-slate-100 transition"
            title="How often the radar scans for fresh news"
          >
            <option value={2}>Every 2 min</option>
            <option value={5}>Every 5 min</option>
            <option value={10}>Every 10 min</option>
            <option value={15}>Every 15 min</option>
            <option value={20}>Every 20 min</option>
            <option value={30}>Every 30 min</option>
            <option value={60}>Every 1 hour</option>
            <option value={120}>Every 2 hours</option>
            <option value={180}>Every 3 hours</option>
            <option value={240}>Every 4 hours</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {isDiscovering ? (
            <div className="px-3.5 py-1.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-xs whitespace-nowrap">
              <span className="animate-spin text-xs">⏳</span>
              <span>Scanning...</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleDiscoverNow(false)}
              className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white hover:bg-slate-50 text-xs font-semibold shadow-2xs transition active:scale-95 cursor-pointer"
            >
              Scan now
            </button>
          )}

          {autoPilot ? (
            <button
              type="button"
              onClick={handleStopRadar}
              className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c] border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/40 transition cursor-pointer active:scale-95 shadow-2xs"
              title="Stop background autonomous radar"
            >
              Stop radar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleUpdateAutoPilotSettings(autoPilotIntervalMinutes, true)}
              className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/40 transition cursor-pointer active:scale-95 shadow-2xs"
              title="Start background autonomous radar"
            >
              Start radar
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3 text-xs font-medium flex items-center justify-between ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 ml-4 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Primary Newsroom Navigation Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-8 overflow-x-auto pt-2">
        <button
          type="button"
          onClick={() => handleTabChange('radar')}
          className={`flex items-center gap-2 pb-3 text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'radar'
              ? 'border-b-2 border-cyan-500 dark:border-cyan-400 text-slate-900 dark:text-white font-bold'
              : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <span>Ground radar</span>
          <span className="text-xs font-semibold text-slate-400">
            {discoveredArticles.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('drafts')}
          className={`flex items-center gap-2 pb-3 text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'drafts'
              ? 'border-b-2 border-cyan-500 dark:border-cyan-400 text-slate-900 dark:text-white font-bold'
              : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <span>Video &amp; social</span>
          <span className="text-xs font-semibold text-slate-400">
            {pendingDraftsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('channels')}
          className={`flex items-center gap-2 pb-3 text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'channels'
              ? 'border-b-2 border-cyan-500 dark:border-cyan-400 text-slate-900 dark:text-white font-bold'
              : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <span>Monitored sources</span>
          <span className="text-xs font-semibold text-slate-400">
            {channels.length + (wireFeeds.length || 13)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('approved')}
          className={`flex items-center gap-2 pb-3 text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'approved'
              ? 'border-b-2 border-cyan-500 dark:border-cyan-400 text-slate-900 dark:text-white font-bold'
              : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <span>Approved articles</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('pending_review')}
          className={`flex items-center gap-2 pb-3 text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'pending_review'
              ? 'border-b-2 border-amber-500 dark:border-amber-400 text-slate-900 dark:text-white font-bold'
              : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
          }`}
        >
          <span>⏳ Pending approval</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold border ${
            pendingReviewArticles.length > 0
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border-amber-300 dark:border-amber-700 animate-pulse'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
          }`}>
            {pendingReviewArticles.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Ground Radar */}
      {activeTab === 'radar' && (
      <div className="space-y-5 sm:space-y-6">
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-xs text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Stories from</span>
              <select
                id="radar-freshness-select"
                value={freshnessHours}
                onChange={(e) => handleUpdateFreshnessHours(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-50 dark:bg-[#131c2e] text-slate-900 dark:text-white font-medium text-xs px-3 py-1.5 outline-none cursor-pointer focus:ring-1 focus:ring-cyan-500 shadow-2xs"
              >
                <option value={0.167}>Last 10 mins</option>
                <option value={0.333}>Last 20 mins</option>
                <option value={0.5}>Last 30 mins</option>
                <option value={1}>Last 1 hour</option>
                <option value={2}>Last 2 hours</option>
                <option value={3}>Last 3 hours</option>
                <option value={6}>Last 6 hours</option>
                <option value={12}>Last 12 hours</option>
                <option value={24}>Last 24 hours</option>
                <option value={48}>Last 48 hours</option>
              </select>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Tab: Pending Approval Queue */}
      {activeTab === 'pending_review' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>⏳ Pending Approval Queue ({pendingReviewArticles.length})</span>
              </h3>
              <p className="text-xs text-slate-500">
                Discovered breaking stories from autonomous radar dispatches &amp; wire feeds awaiting editorial review.
              </p>
            </div>
          </div>

          {pendingReviewArticles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500 space-y-2">
              <p className="text-3xl">📭</p>
              <p className="text-sm font-semibold text-slate-300">No stories in Pending Approval queue</p>
              <p className="text-xs text-slate-500">
                When new breaking events are discovered by the radar, they appear here for your review.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {pendingReviewArticles.map((art) => (
                <div
                  key={art.id}
                  className="rounded-xl border border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/20 p-4.5 space-y-3 flex flex-col justify-between shadow-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-700 dark:text-amber-400">
                        📍 {art.district ? art.district.toUpperCase() : art.category}
                      </span>
                      <span className="text-slate-400">{formatTimeAgo(art.created_at)}</span>
                    </div>

                    <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                      {art.title}
                    </h4>

                    {art.summary && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                        {art.summary}
                      </p>
                    )}

                    <div className="text-[11px] text-slate-400 truncate">
                      Source: {art.source_name || 'Ground Radar Wire'}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-amber-200/50 dark:border-amber-900/40 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={publishingArticleId === art.id}
                      onClick={() => handlePublishNow(art.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition cursor-pointer disabled:opacity-50"
                    >
                      {publishingArticleId === art.id ? 'Publishing...' : '⚡ Publish Live Now'}
                    </button>

                    <Link
                      href={`/articles/${art.id}`}
                      className="text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Edit →
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDismissArticle(art.id)}
                      className="text-xs text-rose-500 hover:text-rose-400 font-semibold cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
