'use client';

import { FormEvent, useEffect, useState, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { requiresMfa } from '@/lib/mfa';
import {
  CATEGORY_OPTIONS,
  DISTRICT_GROUPS,
  fetchDynamicCategories,
  formatCategoryOptions,
  type DynamicCategoryItem,
} from '@/lib/taxonomy-options';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { DataTable, Column } from '@/components/DataTable';
import { getCorrespondentForArticle } from '@/lib/correspondents';
import AiDraftsWorkspace from '@/app/newsroom/ai-drafts/page';

type Article = {
  id: string;
  title: string;
  slug: string;
  status: 'draft' | 'review' | 'published' | 'archived';
  district: string | null;
  category: string;
  author_display_name: string;
  created_at: string;
  updated_at: string;
  author_id: string;
  archive_reason?: string | null;
  archived_at?: string | null;
  featured_image_url?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  published_at?: string | null;
  ai_assisted?: boolean | null;
};

type TopicMode = 'news' | 'civic' | 'all';

const DEFAULT_PAGE_SIZE = 20;

const RETRACTION_REASON_PRESETS = [
  'Reported as fake / false news',
  'Unverified claims requiring ground investigation',
  'Factual inaccuracies requiring editorial correction',
  'Retracted following official bureau verification',
  'Civic issue resolved by local authorities',
  'Legal or policy compliance notice',
];

function ArticlesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCategory = searchParams?.get('category');
  const initialStatus = searchParams?.get('status') || 'all';
  const initialTopic: TopicMode =
    initialCategory === 'Local' ? 'civic' : (searchParams?.get('topic') as TopicMode) || 'all';
  const initialView = (searchParams?.get('view') === 'ai' || searchParams?.get('view') === 'wire') ? 'ai' : 'articles';
  const [deskView, setDeskView] = useState<'articles' | 'ai'>(initialView);

  useEffect(() => {
    const v = searchParams?.get('view');
    if (v === 'ai' || v === 'wire') {
      setDeskView('ai');
    } else if (v === 'articles') {
      setDeskView('articles');
    }
  }, [searchParams]);
  
  // Auth & Permissions State
  const [permissions, setPermissions] = useState<string[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState('Loading workspace...');
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

  // Data State
  const [articles, setArticles] = useState<Article[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Topic Architecture & Filters State (Default is 'news'!)
  const [categories, setCategories] = useState<DynamicCategoryItem[]>(() => formatCategoryOptions([]));
  const [topicFilter, setTopicFilter] = useState<TopicMode>(initialTopic);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory || 'all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  // Status Counts for Clean Header UI
  const [statusCounts, setStatusCounts] = useState({
    published: 0,
    review: 0,
    draft: 0,
    archived: 0,
    all: 0,
  });
  const [pendingAiDraftsCount, setPendingAiDraftsCount] = useState(0);
  const [isImportingAiDrafts, setIsImportingAiDrafts] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const loadStatusCounts = async () => {
    try {
      const { data } = await supabase
        .from('articles')
        .select('id, status, source_name, source_url');
      if (data) {
        const pub = data.filter((a) => a.status === 'published');
        setStatusCounts({
          published: pub.length,
          review: data.filter((a) => a.status === 'review').length,
          draft: data.filter((a) => a.status === 'draft').length,
          archived: data.filter((a) => a.status === 'archived').length,
          all: data.length,
        });
      }

      // Check pending AI drafts count
      const { count: aiCount } = await supabase
        .from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
      setPendingAiDraftsCount(aiCount || 0);
    } catch (err) {
      console.warn('Failed to load status counts:', err);
    }
  };

  // Sync state if URL query params change (e.g. clicking sidebar links)
  useEffect(() => {
    let s = searchParams?.get('status') || 'all';
    if (['editor', 'author'].includes(userRole || '') && s === 'review') {
      s = 'published';
    }
    setStatusFilter(s);
    const cat = searchParams?.get('category') || 'all';
    setCategoryFilter(cat);
    if (cat === 'Local') {
      setTopicFilter('civic');
    }
    setPage(1);
  }, [searchParams, userRole]);

  // Modal States
  const [retractArticle, setRetractArticle] = useState<Article | null>(null);
  const [retractionPreset, setRetractionPreset] = useState(RETRACTION_REASON_PRESETS[0]);
  const [retractionNotes, setRetractionNotes] = useState('');
  const [deleteArticle, setDeleteArticle] = useState<Article | null>(null);
  const [confirmDeleteInput, setConfirmDeleteInput] = useState('');
  const [reactivateArticleTarget, setReactivateArticleTarget] = useState<Article | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingArticleId, setTogglingArticleId] = useState<string | null>(null);

  // Deletion & OTP Security States
  const [deleteTargetArticles, setDeleteTargetArticles] = useState<Article[]>([]);
  const [isDeleteOtpModalOpen, setIsDeleteOtpModalOpen] = useState(false);
  const [isDeleteDraftModalOpen, setIsDeleteDraftModalOpen] = useState(false);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteOtpCountdown, setDeleteOtpCountdown] = useState(0);
  const [deleteOtpSending, setDeleteOtpSending] = useState(false);
  const [deleteOtpMaskedEmail, setDeleteOtpMaskedEmail] = useState('');
  const [deleteReasonInput, setDeleteReasonInput] = useState('');

  const can = (permission: string) => permissions.includes(permission);

  // Load Auth
  useEffect(() => {
    async function checkAuth() {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) {
        setAuthStatus('Sign in required.');
        setIsAuthorized(false);
        return;
      }
      setUserId(data.session.user.id);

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
      setUserRole(userRole);
      
      if (requiresMfa(userRole)) {
        const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel !== 'aal2') {
          router.push(aalData?.nextLevel === 'aal2' ? '/mfa/challenge' : '/mfa/enroll');
          return;
        }
      }

      setPermissions((permResult.data as string[] | null) ?? []);
      setIsAuthorized(true);

      // Load dynamic categories for filtering
      try {
        const dynamicCats = await fetchDynamicCategories(supabase, true);
        if (dynamicCats && dynamicCats.length > 0) {
          setCategories(dynamicCats);
        }
      } catch (catErr) {
        console.warn('Failed to load categories for filtering:', catErr);
      }
    }
    checkAuth();
  }, [router]);

  // Load Articles with topic segregation
  const loadArticles = async () => {
    if (isAuthorized !== true) return;
    setIsLoading(true);
    setError(null);
    
    let query = supabase.from('articles').select('*', { count: 'exact' });
    
    if (search && search.trim()) {
      const s = search.trim().replace(/,/g, '');
      query = query.or(`title.ilike.%${s}%,slug.ilike.%${s}%,district.ilike.%${s}%,author_display_name.ilike.%${s}%`);
    }
    if (statusFilter !== 'all') {
      if (['editor', 'author'].includes(userRole || '') && statusFilter === 'review') {
        query = query.eq('status', 'published');
      } else {
        query = query.eq('status', statusFilter);
      }
    }

    // Apply Topic segregation
    if (topicFilter === 'civic') {
      query = query.or('category.eq.Local,category.eq.Problems,category.ilike.%civic%');
    } else if (categoryFilter !== 'all') {
      query = query.eq('category', categoryFilter);
    }

    if (districtFilter !== 'all') {
      query = query.eq('district', districtFilter);
    }
    
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    
    // Order strictly by latest publication time near current time first, then descending
    if (statusFilter === 'published' || statusFilter === 'all') {
      query = query
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(from, to);
    } else {
      query = query
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, to);
    }
    
    const { data, error, count } = await query;
    
    if (error) {
      setError(error.message);
    } else {
      setArticles(data as Article[]);
      if (count !== null) setTotalCount(count);
    }
    setIsLoading(false);
    void loadStatusCounts();
    void loadSocialStatus();
  };

  useEffect(() => {
    loadArticles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, search, statusFilter, topicFilter, categoryFilter, districtFilter, page, pageSize, deskView]);

  useEffect(() => {
    const onArticlesUpdated = () => {
      void loadArticles();
    };
    window.addEventListener('articles-updated', onArticlesUpdated);
    return () => window.removeEventListener('articles-updated', onArticlesUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, search, statusFilter, topicFilter, categoryFilter, districtFilter, page, pageSize]);

  // Instant Row-Level Toggle Active ⟷ Inactive
  const handleToggleActive = async (article: Article) => {
    if (togglingArticleId) return;
    setTogglingArticleId(article.id);
    const isCurrentlyActive = article.status === 'published';
    const toastId = toast.loading(
      isCurrentlyActive
        ? `Deactivating "${article.title.slice(0, 30)}..."`
        : `Activating "${article.title.slice(0, 30)}..." live`
    );

    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) throw new Error('Session expired. Please log in again.');

      if (isCurrentlyActive) {
        // Archive / Deactivate (pull offline)
        const res = await fetch(`/api/articles/${article.id}/archive`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: 'Toggled offline from newsroom dashboard' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to deactivate article.');
        toast.success(`Story taken offline (Inactive). ⏸️`, { id: toastId });
      } else if (article.status === 'archived') {
        // Reactivate archived story
        const res = await fetch(`/api/articles/${article.id}/reactivate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ target_status: 'published' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to reactivate article.');
        toast.success(`Story published live! ✨`, { id: toastId });
      } else {
        // Draft or review article -> publish live
        const res = await fetch(`/api/articles/${article.id}/publish`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to publish draft.');
        toast.success(`Draft published live! ✨`, { id: toastId });
      }

      await Promise.all([loadArticles(), loadStatusCounts()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg, { id: toastId });
    } finally {
      setTogglingArticleId(null);
    }
  };

  // Bulk Toggle Active ⟷ Inactive for Selected Articles
  const handleBulkToggle = async (targetStatus: 'published' | 'archived') => {
    if (selectedArticleIds.length === 0) return;
    const isActivating = targetStatus === 'published';
    const toastId = toast.loading(
      isActivating
        ? `Activating ${selectedArticleIds.length} article(s)...`
        : `Deactivating ${selectedArticleIds.length} article(s)...`
    );

    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) throw new Error('Session expired. Please log in again.');

      const promises = selectedArticleIds.map((id) => {
        if (isActivating) {
          return fetch(`/api/articles/${id}/reactivate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ target_status: 'published' }),
          });
        } else {
          return fetch(`/api/articles/${id}/archive`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ reason: 'Bulk deactivated from editorial dashboard' }),
          });
        }
      });

      const results = await Promise.allSettled(promises);
      const successful = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;

      toast.success(
        `Successfully ${isActivating ? 'activated' : 'deactivated'} ${successful} of ${selectedArticleIds.length} article(s).`,
        { id: toastId }
      );
      setSelectedArticleIds([]);
      await Promise.all([loadArticles(), loadStatusCounts()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg, { id: toastId });
    }
  };

  // Handle Quick Reactivate
  const handleReactivate = (article: Article) => {
    setReactivateArticleTarget(article);
  };

  const executeReactivate = async () => {
    if (!reactivateArticleTarget) return;
    const article = reactivateArticleTarget;
    setIsSubmitting(true);
    const toastId = toast.loading('Reactivating article live...');
    try {
      const { data: session } = await supabase.auth.getSession();
      const response = await fetch(`/api/articles/${article.id}/reactivate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.session?.access_token}`,
        },
        body: JSON.stringify({ target_status: 'published' }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Failed to reactivate article.');
      }
      const successMsg = `Article "${article.title}" reactivated and published live! ✨`;
      toast.success(successMsg, { id: toastId, title: 'Article Reactivated' });
      setReactivateArticleTarget(null);
      await loadArticles();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      toast.error(errorMsg, { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Retract/Inactivate Confirm
  const handleRetractSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!retractArticle) return;
    setIsSubmitting(true);
    const toastId = toast.loading('Deactivating and pulling article offline...');
    try {
      const combinedReason = retractionNotes.trim()
        ? `${retractionPreset}: ${retractionNotes.trim()}`
        : retractionPreset;

      const { data: session } = await supabase.auth.getSession();
      const response = await fetch(`/api/articles/${retractArticle.id}/archive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.session?.access_token}`,
        },
        body: JSON.stringify({ reason: combinedReason }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Failed to deactivate article.');
      }
      const successMsg = `Article "${retractArticle.title}" deactivated and pulled offline.`;
      toast.success(successMsg, { id: toastId, title: 'Article Deactivated' });
      setRetractArticle(null);
      setRetractionNotes('');
      await loadArticles();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      toast.error(errorMsg, { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  // OTP Countdown timer
  useEffect(() => {
    if (deleteOtpCountdown <= 0) return;
    const timer = setInterval(() => {
      setDeleteOtpCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [deleteOtpCountdown]);

  // Request & Dispatch OTP for live article deletion
  const sendDeleteOtp = async (targets: Article[]) => {
    try {
      setDeleteOtpSending(true);
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        toast.error('Authentication expired. Please sign in again.');
        return;
      }

      const res = await fetch('/api/articles/otp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ articleIds: targets.map((a) => a.id) }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to dispatch verification code.');
        return;
      }

      setDeleteOtpMaskedEmail(data.maskedEmail || 'your registered email');
      setDeleteOtpCountdown(data.expiresInSeconds || 300);
      toast.success(data.message || 'Verification code dispatched to your email.');
    } catch (err) {
      console.error('Error dispatching deletion OTP:', err);
      toast.error('Network error requesting authorization code.');
    } finally {
      setDeleteOtpSending(false);
    }
  };

  // Open deletion modal: Routes to OTP modal if ANY target is live, or to Direct Confirm if all are drafts/archived
  const handleRequestDelete = async (targets: Article[]) => {
    if (!targets || targets.length === 0) return;
    setDeleteTargetArticles(targets);
    setDeleteOtpCode('');
    setDeleteReasonInput('');

    const hasLive = targets.some((a) => a.status === 'published');
    if (hasLive) {
      setIsDeleteOtpModalOpen(true);
      await sendDeleteOtp(targets);
    } else {
      setIsDeleteDraftModalOpen(true);
    }
  };

  // Execute article deletion
  const handleExecuteDelete = async (withOtp = false) => {
    if (deleteTargetArticles.length === 0) return;
    setIsSubmitting(true);
    const toastId = toast.loading('Purging selected article(s)...');

    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        throw new Error('Authentication expired. Please log in again.');
      }

      const res = await fetch('/api/articles/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          articleIds: deleteTargetArticles.map((a) => a.id),
          otp: withOtp ? deleteOtpCode.trim() : undefined,
          reason: deleteReasonInput.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Deletion failed.');
      }

      toast.success(data.message || 'Article(s) permanently purged from database.', { id: toastId });
      setIsDeleteOtpModalOpen(false);
      setIsDeleteDraftModalOpen(false);
      setDeleteTargetArticles([]);
      setSelectedArticleIds([]);
      await Promise.all([loadArticles(), loadStatusCounts()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg, { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Importing All Pending AI Drafts into Articles as Drafts
  const handleImportAiDraftsToArticles = async () => {
    if (pendingAiDraftsCount === 0) {
      toast.info('No pending AI drafts waiting in queue.');
      return;
    }

    setIsImportingAiDrafts(true);
    const toastId = toast.loading(`Importing ${pendingAiDraftsCount} AI stories into Draft Articles...`);
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session?.session) {
        toast.error('Session expired. Please log in.', { id: toastId });
        return;
      }

      const res = await fetch('/api/newsroom/ai-drafts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.session.access_token}`,
        },
        body: JSON.stringify({ action: 'convert_all_to_drafts' }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to import AI drafts.');
      }

      toast.success(json.message || `Successfully imported stories into Draft Articles!`, { id: toastId });
      setStatusFilter('draft');
      await Promise.all([loadArticles(), loadStatusCounts()]);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      toast.error(errorMsg, { id: toastId });
    } finally {
      setIsImportingAiDrafts(false);
    }
  };

  // Selection State
  const [selectedArticleIds, setSelectedArticleIds] = useState<string[]>([]);

  const [isSelectAllMatchingLoading, setIsSelectAllMatchingLoading] = useState(false);
  const [allMatchingSelected, setAllMatchingSelected] = useState(false);

  const toggleSelectArticle = (id: string) => {
    setSelectedArticleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedArticleIds.length === articles.length && articles.length > 0) {
      setSelectedArticleIds([]);
      setAllMatchingSelected(false);
    } else {
      setSelectedArticleIds(articles.map((a) => a.id));
      setDeleteTargetArticles(articles);
    }
  };

  const selectAllMatchingArticles = async () => {
    try {
      setIsSelectAllMatchingLoading(true);
      let query = supabase.from('articles').select('id, title, status, category, district, slug, author_id, author_display_name, view_count, created_at, updated_at');
      if (statusFilter !== 'all') query = query.eq('status', statusFilter);
      if (categoryFilter !== 'all') query = query.eq('category', categoryFilter);
      if (districtFilter !== 'all') query = query.eq('district', districtFilter);
      if (search) query = query.or(`title.ilike.%${search}%,slug.ilike.%${search}%`);
      const { data, error } = await query;
      if (error || !data) {
        toast.error('Failed to load all matching articles.');
        return;
      }
      setSelectedArticleIds(data.map((d) => d.id));
      setDeleteTargetArticles(data as Article[]);
      setAllMatchingSelected(true);
      toast.success(`Selected all ${data.length} articles matching filter.`);
    } catch (err) {
      toast.error('Error selecting all matching articles.');
    } finally {
      setIsSelectAllMatchingLoading(false);
    }
  };

  const [sharingInstagramIds, setSharingInstagramIds] = useState<Record<string, boolean>>({});
  const [sharingFacebookIds, setSharingFacebookIds] = useState<Record<string, boolean>>({});
  const inFlightFacebookRef = useRef<Set<string>>(new Set());
  const inFlightInstagramRef = useRef<Set<string>>(new Set());

  // Social Distribution Live Registry & Auto-Post Settings
  const [socialRegistry, setSocialRegistry] = useState<
    Record<string, { facebook?: { live: boolean; postId?: string }; instagram?: { live: boolean; postId?: string } }>
  >({});
  const [autoPostSettings, setAutoPostSettings] = useState({
    facebook: false,
    instagram: false,
  });
  const [isTogglingAutoPost, setIsTogglingAutoPost] = useState<{ facebook?: boolean; instagram?: boolean }>({});

  const loadSocialStatus = async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/social/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        if (json.registry) setSocialRegistry(json.registry);
        if (json.autoPost) setAutoPostSettings(json.autoPost);
      }
    } catch (err) {
      console.warn('Could not load social status:', err);
    }
  };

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
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg, { id: toastId });
    } finally {
      setIsTogglingAutoPost((prev) => ({ ...prev, [platform]: false }));
    }
  };

  const handleShareToFacebook = async (article: Article) => {
    // Strictly block concurrent in-flight requests for the exact same article
    if (inFlightFacebookRef.current.has(article.id)) return;
    inFlightFacebookRef.current.add(article.id);
    setSharingFacebookIds((prev) => ({ ...prev, [article.id]: true }));

    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.facebook?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive
        ? `Turning OFF Facebook broadcast for "${shortTitle}"...`
        : `Broadcasting "${shortTitle}" to Facebook Page...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      if (isCurrentlyLive) {
        // Toggle OFF: Delete from social registry and unpublish
        const res = await fetch('/api/social/facebook/unpublish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ articleId: article.id }),
        });

        const json = await res.json();
        if (res.ok && json.success) {
          toast.success('Facebook broadcast turned OFF (color removed)', { id: toastId });
          setSocialRegistry((prev) => ({
            ...prev,
            [article.id]: {
              ...prev[article.id],
              facebook: { live: false, postId: undefined },
            },
          }));
        } else {
          toast.error(json.error || 'Failed to turn off Facebook broadcast.', { id: toastId });
        }
      } else {
        // Toggle ON: Publish freshly to Facebook (Duplicate guard active: do not force)
        const res = await fetch('/api/social/facebook/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ articleId: article.id }),
        });

        const json = await res.json();
        if (res.ok && json.success) {
          if (json.skipped) {
            toast.info(json.message || `Already on Facebook Page (Post ID: ${json.postId})`, { id: toastId });
          } else {
            toast.success(`Broadcasted to Facebook Page successfully! (Post ID: ${json.postId})`, { id: toastId });
          }
          setSocialRegistry((prev) => ({
            ...prev,
            [article.id]: {
              ...prev[article.id],
              facebook: { live: true, postId: json.postId },
            },
          }));
        } else {
          toast.error(json.error || 'Failed to broadcast to Facebook. Check Settings ➔ Facebook Broadcast.', { id: toastId });
        }
      }
    } catch (err: any) {
      toast.error('Error toggling Facebook broadcast.', { id: toastId });
    } finally {
      inFlightFacebookRef.current.delete(article.id);
      setSharingFacebookIds((prev) => {
        const next = { ...prev };
        delete next[article.id];
        return next;
      });
    }
  };

  const handleShareToInstagram = async (article: Article) => {
    // Strictly block concurrent in-flight requests for the exact same article
    if (inFlightInstagramRef.current.has(article.id)) return;
    inFlightInstagramRef.current.add(article.id);
    setSharingInstagramIds((prev) => ({ ...prev, [article.id]: true }));

    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.instagram?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive
        ? `Turning OFF Instagram broadcast for "${shortTitle}"...`
        : `Broadcasting "${shortTitle}" card to Instagram...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      if (isCurrentlyLive) {
        // Toggle OFF: Delete from social registry and unpublish
        const res = await fetch('/api/social/instagram/unpublish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ articleId: article.id }),
        });

        const json = await res.json();
        if (res.ok && json.success) {
          toast.success('Instagram broadcast turned OFF (color removed)', { id: toastId });
          setSocialRegistry((prev) => ({
            ...prev,
            [article.id]: {
              ...prev[article.id],
              instagram: { live: false, postId: undefined },
            },
          }));
        } else {
          toast.error(json.error || 'Failed to turn off Instagram broadcast.', { id: toastId });
        }
      } else {
        // Toggle ON: Publish freshly to Instagram (Duplicate guard active: do not force)
        const res = await fetch('/api/social/instagram/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ articleId: article.id }),
        });

        const json = await res.json();
        if (res.ok && json.success) {
          if (json.skipped) {
            toast.info(json.message || `Already on Instagram (Post ID: ${json.postId})`, { id: toastId });
          } else {
            toast.success(`Broadcasted to Instagram successfully! (Post ID: ${json.postId})`, { id: toastId });
          }
          setSocialRegistry((prev) => ({
            ...prev,
            [article.id]: {
              ...prev[article.id],
              instagram: { live: true, postId: json.postId },
            },
          }));
        } else {
          toast.error(json.error || 'Failed to broadcast to Instagram. Check Settings ➔ Instagram Broadcast.', { id: toastId });
        }
      }
    } catch (err: any) {
      toast.error('Error toggling Instagram broadcast.', { id: toastId });
    } finally {
      inFlightInstagramRef.current.delete(article.id);
      setSharingInstagramIds((prev) => {
        const next = { ...prev };
        delete next[article.id];
        return next;
      });
    }
  };

  function formatRelativeTime(dateString?: string | null): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return `${diffDays} d ago`;
    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths < 12) return `${diffMonths} mo ago`;
    return `${Math.floor(diffMonths / 12)} y ago`;
  }

  function isAiAssisted(article: Article): boolean {
    if (typeof article.ai_assisted === 'boolean') return article.ai_assisted;

    // Keep the existing heuristic only for articles created before AI provenance was recorded.
    if (article.category === 'International') return true;
    const author = article.author_display_name || '';
    const src = article.source_name || '';
    if (
      src.includes('PIB') ||
      src.includes('AIR') ||
      src.includes('DD') ||
      src.includes('AI') ||
      src.includes('Wire') ||
      src.includes('Surveillance') ||
      src.includes('Radar') ||
      src.includes('Greater Kashmir') ||
      src.includes('Hindu')
    ) {
      return true;
    }
    if (
      author.includes('National Bureau') ||
      author.includes('AI') ||
      author.includes('Desk') ||
      author.includes('Wire') ||
      author.includes('Surveillance')
    ) {
      return true;
    }
    return false;
  }

  const columns: Column<Article>[] = [
    {
      key: 'article',
      header: (
        <div className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={articles.length > 0 && selectedArticleIds.length === articles.length}
            onChange={toggleSelectAll}
            aria-label="Select all articles"
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
          />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            {articles.length} of {totalCount} article{totalCount === 1 ? '' : 's'}
          </span>
        </div>
      ),
      render: (article) => {
        const isSelected = selectedArticleIds.includes(article.id);
        const ai = isAiAssisted(article);

        return (
          <div className="flex items-start gap-3.5">
            {/* Selection Checkbox */}
            <div className="pt-0.5">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelectArticle(article.id)}
                aria-label={`Select article ${article.title}`}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
            </div>

            {/* Thumbnail Box */}
            <div className="w-14 h-11 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden text-slate-400">
              {article.featured_image_url ? (
                <img
                  src={article.featured_image_url}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-sm opacity-60 select-none">
                  🖼️
                </span>
              )}
            </div>

            {/* Title, Slug & Badges */}
            <div className="min-w-0 flex-1">
              <Link
                href={`/articles/${article.id}`}
                className="font-serif font-bold text-slate-900 hover:text-cyan-700 text-sm sm:text-base leading-snug dark:text-white dark:hover:text-cyan-300 transition-colors block"
              >
                {article.title}
              </Link>

              {/* Badges row with inline slug */}
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                {article.category && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                      article.category.toLowerCase().includes('international')
                        ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/60'
                        : article.category.toLowerCase().includes('national')
                        ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50'
                    }`}
                  >
                    {article.category}
                  </span>
                )}
                {article.district && (
                  <span className="rounded-md bg-cyan-50 dark:bg-slate-800 text-cyan-800 dark:text-slate-300 border border-cyan-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold capitalize">
                    📍 {article.district}
                  </span>
                )}
                {ai && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800/60 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-300">
                    <span>🤖</span> AI-assisted
                  </span>
                )}
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                  /{article.slug.replace(/^\//, '')}
                </span>
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'author_bureau',
      header: '',
      width: '180px',
      render: (article) => {
        const author = article.author_display_name;
        const isGenericOrOwnerAuthor =
          !author ||
          typeof author !== 'string' ||
          author === 'Hafeez Zargar' ||
          author.startsWith('KJIN') ||
          author.includes('Bureau') ||
          author.includes('Team');
        const displayAuthor = isGenericOrOwnerAuthor
          ? getCorrespondentForArticle(article)
          : author;

        return (
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {displayAuthor}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {formatRelativeTime(article.published_at || article.updated_at || article.created_at)}
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '130px',
      render: (article) => {
        const isLive = article.status === 'published';
        const isArchived = article.status === 'archived';
        const isReview = article.status === 'review';
        const isDraft = article.status === 'draft';
        const isToggling = togglingArticleId === article.id;
        const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);

        return (
          <div className="flex items-center gap-2">
            {/* Interactive Toggle Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={isLive}
              disabled={isToggling || isRestrictedStaff}
              onClick={() => handleToggleActive(article)}
              title={
                isLive
                  ? 'Active / Live — Click to Deactivate (take offline)'
                  : isArchived
                  ? 'Inactive — Click to Reactivate Live'
                  : 'Draft — Click to Publish Live'
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-hidden focus:ring-2 focus:ring-cyan-500 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
                isLive
                  ? 'bg-emerald-500 shadow-xs shadow-emerald-500/40'
                  : isArchived
                  ? 'bg-slate-300 dark:bg-slate-700'
                  : 'bg-amber-400'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  isLive ? 'translate-x-4.5' : 'translate-x-0.5'
                } ${isToggling ? 'animate-pulse' : ''}`}
              />
            </button>

            {/* Status Label (also clickable) */}
            <button
              type="button"
              disabled={isToggling || isRestrictedStaff}
              onClick={() => handleToggleActive(article)}
              className="text-left select-none cursor-pointer group"
              title={isLive ? 'Click to deactivate' : 'Click to activate'}
            >
              <span
                className={`text-xs font-semibold block transition-colors ${
                  isLive
                    ? 'text-emerald-700 dark:text-emerald-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-300'
                    : isArchived
                    ? 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'
                    : isReview
                    ? 'text-amber-600 dark:text-amber-400 group-hover:text-amber-500'
                    : 'text-slate-600 dark:text-slate-400 group-hover:text-cyan-400'
                }`}
              >
                {isToggling ? (
                  <span className="flex items-center gap-1 text-[11px] text-cyan-400">
                    <span className="h-2 w-2 animate-spin rounded-full border border-cyan-400 border-t-transparent" />
                    Updating
                  </span>
                ) : isLive ? (
                  'Live'
                ) : isArchived ? (
                  'Inactive'
                ) : isReview ? (
                  'In Review'
                ) : (
                  'Draft'
                )}
              </span>
            </button>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      width: '160px',
      align: 'right',
      render: (article) => {
        const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);
        const isOwnDraft =
          article.author_id === userId && ['draft', 'review'].includes(article.status);
        const canEdit =
          can('article.review') ||
          isOwnDraft ||
          isRestrictedStaff ||
          (article.status === 'draft' && can('article.create'));
        const isDeletePrivileged = !userRole || ['owner', 'superadmin', 'admin'].includes(userRole);
        const canDelete = isDeletePrivileged || can('article.delete');

        return (
          <div className="flex items-center justify-end gap-1.5">
            {/* View */}
            <Link
              href={`/articles/${article.id}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
              title="View Article"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </Link>

            {/* Edit */}
            {canEdit && (
              <Link
                href={`/articles/${article.id}/edit`}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
                title="Edit Article"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            )}


            {/* Broadcast to Facebook */}
            {article.status === 'published' && (() => {
              const isFbLive = Boolean(socialRegistry[article.id]?.facebook?.live);
              const postId = socialRegistry[article.id]?.facebook?.postId;
              return (
                <button
                  type="button"
                  onClick={() => handleShareToFacebook(article)}
                  disabled={Boolean(sharingFacebookIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isFbLive
                      ? 'bg-blue-600 text-white border border-blue-500 shadow-sm shadow-blue-500/40 hover:bg-blue-700 ring-1 ring-blue-400/50'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-700'
                  }`}
                  title={
                    sharingFacebookIds[article.id]
                      ? 'Broadcasting to Facebook in progress...'
                      : isFbLive
                      ? `Facebook broadcast is ON (Post ID: ${postId || ''}) — Click to turn OFF`
                      : 'Facebook broadcast is OFF — Click to turn ON (Broadcast now)'
                  }
                >
                  {sharingFacebookIds[article.id] ? (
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
              );
            })()}

            {/* Broadcast to Instagram */}
            {article.status === 'published' && (() => {
              const isIgLive = Boolean(socialRegistry[article.id]?.instagram?.live);
              const postId = socialRegistry[article.id]?.instagram?.postId;
              return (
                <button
                  type="button"
                  onClick={() => handleShareToInstagram(article)}
                  disabled={Boolean(sharingInstagramIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isIgLive
                      ? 'bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white shadow-sm shadow-pink-500/40 border border-transparent hover:opacity-95 ring-1 ring-pink-400/50'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-pink-600 hover:border-pink-300 hover:bg-pink-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-pink-400 dark:hover:bg-slate-700'
                  }`}
                  title={
                    sharingInstagramIds[article.id]
                      ? 'Broadcasting to Instagram in progress...'
                      : isIgLive
                      ? `Instagram broadcast is ON (@kjcpl.network — Post ID: ${postId || ''}) — Click to turn OFF`
                      : 'Instagram broadcast is OFF — Click to turn ON (Broadcast now)'
                  }
                >
                  {sharingInstagramIds[article.id] ? (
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
              );
            })()}

            {/* Original Source Link */}
            {article.source_url && (
              <a
                href={article.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-cyan-600 shadow-2xs hover:bg-cyan-50 hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-400 dark:hover:bg-slate-700 transition"
                title={`Open original source: ${article.source_url}`}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              </a>
            )}

            {/* Delete */}
            {canDelete && (
              <button
                type="button"
                onClick={() => handleRequestDelete([article])}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
                title={article.status === 'published' ? 'Permanently Delete (OTP Required)' : 'Permanently Delete Draft'}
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

  const renderMobileArticleCard = (article: Article) => {
    const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);
    const isOwnDraft =
      article.author_id === userId && ['draft', 'review'].includes(article.status);
    const canEdit =
      can('article.review') ||
      isOwnDraft ||
      isRestrictedStaff ||
      (article.status === 'draft' && can('article.create'));
    const isDeletePrivileged = !userRole || ['owner', 'superadmin', 'admin'].includes(userRole);
    const canDelete = isDeletePrivileged || can('article.delete');
    const isLive = article.status === 'published';
    const isArchived = article.status === 'archived';
    const isToggling = togglingArticleId === article.id;

    const author = article.author_display_name;
    const isGenericOrOwnerAuthor =
      !author ||
      typeof author !== 'string' ||
      author === 'Hafeez Zargar' ||
      author === 'Hafiz Zargar' ||
      author.startsWith('KJIN') ||
      author.includes('Bureau') ||
      author.includes('Team');
    const displayAuthor = isGenericOrOwnerAuthor
      ? getCorrespondentForArticle(article)
      : author;
    const ai = isAiAssisted(article);

    return (
      <div className={`space-y-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        article.status === 'published'
          ? 'border-l-4 border-l-emerald-500'
          : article.status === 'review'
          ? 'border-l-4 border-l-amber-500'
          : article.status === 'archived'
          ? 'border-l-4 border-l-rose-500'
          : 'border-l-4 border-l-slate-300 dark:border-l-slate-700'
      }`}>
        {/* Top: Status Toggle & Relative Time */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={isLive}
              disabled={isToggling || isRestrictedStaff}
              onClick={() => handleToggleActive(article)}
              title={
                isLive
                  ? 'Active / Live — Tap to de-activate'
                  : isArchived
                  ? 'Inactive — Tap to make live'
                  : 'Draft — Tap to publish live'
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out ${
                isLive
                  ? 'bg-emerald-500 shadow-xs shadow-emerald-500/40'
                  : isArchived
                  ? 'bg-slate-700'
                  : 'bg-amber-500'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  isLive ? 'translate-x-4.5' : 'translate-x-0.5'
                } ${isToggling ? 'animate-pulse' : ''}`}
              />
            </button>
            <span
              onClick={() => !isRestrictedStaff && handleToggleActive(article)}
              className={`text-xs font-bold cursor-pointer ${
                isLive
                  ? 'text-emerald-400'
                  : isArchived
                  ? 'text-slate-400'
                  : article.status === 'review'
                  ? 'text-amber-400'
                  : 'text-slate-300'
              }`}
            >
              {isToggling ? 'Updating...' : isLive ? 'Live' : isArchived ? 'Inactive' : article.status === 'review' ? 'In Review' : 'Draft'}
            </span>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {formatRelativeTime(article.published_at || article.updated_at || article.created_at)}
          </span>
        </div>

        {/* Middle: Thumbnail + Title + Badges */}
        <div className="flex items-start gap-3">
          <div className="w-14 h-11 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center shrink-0 overflow-hidden text-slate-400">
            {article.featured_image_url ? (
              <img src={article.featured_image_url} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-[10px] text-slate-400 font-medium">No image</span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <Link
              href={`/articles/${article.id}`}
              className="font-serif font-bold text-sm text-slate-950 dark:text-white line-clamp-2 leading-snug hover:text-cyan-700 dark:hover:text-cyan-400 transition-colors"
            >
              {article.title}
            </Link>
            <p className="mt-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
              /{article.slug.replace(/^\//, '')}
            </p>
          </div>
        </div>

        {/* Badges row */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {article.category && (
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              {article.category}
            </span>
          )}
          {article.district && (
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium capitalize">
              {article.district}
            </span>
          )}
          {ai && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-950/40 dark:border-purple-800 dark:text-purple-300">
              <span>🤖</span> AI-assisted
            </span>
          )}
        </div>

        {/* Bottom: Author & Icon Action Buttons */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[170px]">
            {displayAuthor}
          </span>

          <div className="flex items-center gap-1.5">
            <Link
              href={`/articles/${article.id}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition"
              title="View Article"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </Link>

            {canEdit && (
              <Link
                href={`/articles/${article.id}/edit`}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition"
                title="Edit Article"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            )}


            {/* Broadcast to Facebook */}
            {article.status === 'published' && (() => {
              const isFbLive = Boolean(socialRegistry[article.id]?.facebook?.live);
              const postId = socialRegistry[article.id]?.facebook?.postId;
              return (
                <button
                  type="button"
                  onClick={() => handleShareToFacebook(article)}
                  disabled={Boolean(sharingFacebookIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isFbLive
                      ? 'bg-blue-600 text-white border border-blue-500 shadow-sm shadow-blue-500/40 hover:bg-blue-700 ring-1 ring-blue-400/50'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-700'
                  }`}
                  title={
                    sharingFacebookIds[article.id]
                      ? 'Broadcasting to Facebook in progress...'
                      : isFbLive
                      ? `Facebook broadcast is ON (Post ID: ${postId || ''}) — Click to turn OFF`
                      : 'Facebook broadcast is OFF — Click to turn ON (Broadcast now)'
                  }
                >
                  {sharingFacebookIds[article.id] ? (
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
              );
            })()}

            {/* Broadcast to Instagram */}
            {article.status === 'published' && (() => {
              const isIgLive = Boolean(socialRegistry[article.id]?.instagram?.live);
              const postId = socialRegistry[article.id]?.instagram?.postId;
              return (
                <button
                  type="button"
                  onClick={() => handleShareToInstagram(article)}
                  disabled={Boolean(sharingInstagramIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isIgLive
                      ? 'bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white shadow-sm shadow-pink-500/40 border border-transparent hover:opacity-95 ring-1 ring-pink-400/50'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-pink-600 hover:border-pink-300 hover:bg-pink-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-pink-400 dark:hover:bg-slate-700'
                  }`}
                  title={
                    sharingInstagramIds[article.id]
                      ? 'Broadcasting to Instagram in progress...'
                      : isIgLive
                      ? `Instagram broadcast is ON (@kjcpl.network — Post ID: ${postId || ''}) — Click to turn OFF`
                      : 'Instagram broadcast is OFF — Click to turn ON (Broadcast now)'
                  }
                >
                  {sharingInstagramIds[article.id] ? (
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
              );
            })()}

            {article.source_url && (
              <a
                href={article.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-cyan-600 shadow-2xs hover:bg-cyan-50 dark:border-slate-800 dark:bg-slate-900 dark:text-cyan-400 transition"
                title={`Open original source: ${article.source_url}`}
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              </a>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => handleRequestDelete([article])}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs hover:bg-rose-50 hover:text-rose-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition"
                title={article.status === 'published' ? 'Permanently Delete (OTP Required)' : 'Permanently Delete Draft'}
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>
    );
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
        {/* Unified Top Bar: Workspace Switcher (Left) + Social Auto & New Article (Right) on One Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
          {/* Unified Switcher: Published & Stories vs AI Queue & History */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs shrink-0">
            <button
              type="button"
              onClick={() => {
                setDeskView('articles');
                router.replace('/articles?view=articles', { scroll: false });
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                deskView === 'articles'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>📰</span>
              <span>Published &amp; Stories</span>
              <span className="rounded-md bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 font-mono text-[10px]">
                {statusCounts.all}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDeskView('ai');
                router.replace('/articles?view=ai', { scroll: false });
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                deskView === 'ai'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span>🤖</span>
              <span>AI Queue &amp; History</span>
              {pendingAiDraftsCount > 0 && (
                <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                  deskView === 'ai'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                }`}>
                  {pendingAiDraftsCount}
                </span>
              )}
            </button>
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
                onClick={() => handleToggleAutoPost('facebook')}
                title={
                  autoPostSettings.facebook
                    ? 'Facebook Auto-Broadcast is ON (new articles post automatically) — Click to Turn OFF'
                    : 'Facebook Auto-Broadcast is OFF — Click to Turn ON'
                }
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
                onClick={() => handleToggleAutoPost('instagram')}
                title={
                  autoPostSettings.instagram
                    ? 'Instagram Auto-Broadcast is ON (new articles post automatically) — Click to Turn OFF'
                    : 'Instagram Auto-Broadcast is OFF — Click to Turn ON'
                }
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

        {deskView === 'ai' ? (
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-3 sm:p-5 shadow-2xs">
            <AiDraftsWorkspace />
          </div>
        ) : (
        <>
        {/* Horizontal Status Tabs with Cyan Active Indicator Line */}
        <div className="flex items-center gap-6 sm:gap-8 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar mb-4 text-xs sm:text-sm">
          {[
            { id: 'published', label: 'Live', count: statusCounts.published },
            ...(!['editor', 'author'].includes(userRole || '')
              ? [{ id: 'review', label: 'Needs review', count: statusCounts.review }]
              : []),
            { id: 'draft', label: 'Drafts', count: statusCounts.draft },
            ...(!['editor', 'author'].includes(userRole || '')
              ? [{ id: 'archived', label: 'Inactive', count: statusCounts.archived }]
              : []),
            { id: 'all', label: 'All', count: statusCounts.all },
          ].map((tab) => {
            const isActive = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`shrink-0 whitespace-nowrap pb-3 -mb-px flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-b-2 border-cyan-500 text-slate-900 dark:text-white font-bold'
                    : 'border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-medium'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={
                    isActive
                      ? 'font-bold text-slate-900 dark:text-white'
                      : 'text-slate-400 dark:text-slate-500'
                  }
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Clean Single-Row Search & Category Toolbar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-4">
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 dark:text-slate-500">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search title, district or author"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 shadow-2xs"
            />
          </div>

          <div className="w-full sm:w-56 shrink-0">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-medium focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 shadow-2xs cursor-pointer"
            >
              <option value="all">All categories</option>
              {categories.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Error notification if query fails */}
        {error ? (
          <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-bold text-red-900">
            Error: {error}
          </div>
        ) : null}

        {/* Selected Articles Toolbar */}
        {selectedArticleIds.length > 0 && (
          <div className="mb-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 border border-slate-700/80 px-4 py-3 shadow-lg">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-xs font-bold border border-emerald-500/40">
                {selectedArticleIds.length}
              </span>
              <span className="text-xs font-semibold text-slate-200">
                article{selectedArticleIds.length > 1 ? 's' : ''} selected
              </span>
              {(() => {
                const selectedItems = articles.filter((a) => selectedArticleIds.includes(a.id));
                const liveCount = selectedItems.filter((a) => a.status === 'published').length;
                const draftCount = selectedItems.length - liveCount;
                return (
                  <div className="hidden sm:flex items-center gap-1.5 text-[11px]">
                    {liveCount > 0 && (
                      <span className="rounded-md bg-rose-950/60 text-rose-300 border border-rose-800/60 px-2 py-0.5 font-medium">
                        🛡️ {liveCount} Live (OTP Required)
                      </span>
                    )}
                    {draftCount > 0 && (
                      <span className="rounded-md bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 font-medium">
                        📝 {draftCount} Draft/Archived (Direct Delete)
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedArticleIds([]);
                  setAllMatchingSelected(false);
                }}
                className="text-slate-400 hover:text-white text-xs px-2 py-1 transition cursor-pointer"
              >
                Clear
              </button>
              {/* Bulk Inactivate */}
              {can('article.archive') && (
                <button
                  type="button"
                  onClick={() => handleBulkToggle('archived')}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs px-3 py-1.5 transition cursor-pointer"
                  title="Pull selected articles offline"
                >
                  ⏸️ Inactivate Selected
                </button>
              )}
              {/* Bulk Activate */}
              {can('article.publish') && (
                <button
                  type="button"
                  onClick={() => handleBulkToggle('published')}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 text-xs px-3 py-1.5 transition cursor-pointer"
                  title="Publish selected articles live"
                >
                  ⚡ Activate Selected
                </button>
              )}
              {(!userRole || ['owner', 'superadmin', 'admin'].includes(userRole) || can('article.delete')) && (
                <button
                  type="button"
                  onClick={async () => {
                    let targets = deleteTargetArticles.length === selectedArticleIds.length
                      ? deleteTargetArticles
                      : articles.filter((a) => selectedArticleIds.includes(a.id));
                    if (targets.length < selectedArticleIds.length) {
                      const { data } = await supabase.from('articles').select('*').in('id', selectedArticleIds);
                      if (data) targets = data as Article[];
                    }
                    handleRequestDelete(targets);
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs px-3.5 py-1.5 shadow-md shadow-rose-950/40 transition cursor-pointer"
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete Selected ({selectedArticleIds.length})
                </button>
              )}
            </div>
          </div>

          {/* Select all across pages banner */}
          {selectedArticleIds.length === articles.length && totalCount > articles.length && !allMatchingSelected && (
            <div className="flex items-center justify-between rounded-lg bg-slate-800/90 border border-slate-700 px-4 py-2.5 text-xs text-slate-200 mt-2">
              <span>All {articles.length} articles on this page are selected.</span>
              <button
                type="button"
                disabled={isSelectAllMatchingLoading}
                onClick={selectAllMatchingArticles}
                className="text-cyan-400 hover:text-cyan-300 font-semibold underline cursor-pointer"
              >
                {isSelectAllMatchingLoading ? 'Loading all items...' : `Select all ${totalCount} articles across all pages`}
              </button>
            </div>
          )}
        </div>
      )}

        {/* Reusable Data Table with Native Mobile Card View */}
        <DataTable<Article>
          columns={columns}
          data={articles}
          keyExtractor={(a) => a.id}
          isLoading={isLoading}
          rowClassName={(article) =>
            article.status === 'published'
              ? 'border-l-4 border-l-emerald-500'
              : article.status === 'review'
              ? 'border-l-4 border-l-amber-500'
              : article.status === 'archived'
              ? 'border-l-4 border-l-rose-500'
              : 'border-l-4 border-l-slate-300 dark:border-l-slate-700'
          }
          emptyMessage={
            <div>
              {statusFilter === 'draft' && pendingAiDraftsCount > 0 ? (
                <div className="py-6 text-center space-y-2">
                  <span className="text-2xl block">📝</span>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    No articles under Drafts, but {pendingAiDraftsCount} AI draft{pendingAiDraftsCount > 1 ? 's are' : ' is'} waiting!
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Click below to import them into Draft Articles so you can edit headline, text, category, and district in one place.
                  </p>
                  <div className="pt-2 flex items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleImportAiDraftsToArticles}
                      disabled={isImportingAiDrafts}
                      className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-4 py-2 text-xs font-bold transition cursor-pointer shadow-2xs"
                    >
                      📥 Import {pendingAiDraftsCount} AI Draft{pendingAiDraftsCount > 1 ? 's' : ''} to Articles
                    </button>
                    <Link
                      href="/newsroom/ai-drafts"
                      className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition"
                    >
                      Go to Pending AI Drafts →
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <p>No articles found matching filters.</p>
                  {categoryFilter === 'Local' ? (
                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-300 font-bold">
                      No articles under &quot;Local — Civic Issues &amp; Ground Reporting&quot; found. You can create one with the New Article button above.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          }
          pagination={{
            page,
            pageSize,
            totalCount,
            pageSizeOptions: [10, 20, 50, 100],
            onPageChange: (p) => setPage(p),
            onPageSizeChange: (s) => {
              setPageSize(s);
              setPage(1);
            },
          }}
          mobileCardRender={renderMobileArticleCard}
        />


        {/* Retraction / Inactivate Modal */}
        {retractArticle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-150" role="dialog" aria-modal="true">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="text-amber-500">🚫</span> Deactivate Article
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Immediately pulls <strong className="text-slate-900 dark:text-white">{retractArticle.title}</strong> offline from the public website.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRetractArticle(null)}
                  disabled={isSubmitting}
                  className="rounded-[8px] p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleRetractSubmit} className="mt-5 space-y-4">
                <label className="block text-sm text-slate-700 dark:text-slate-300">
                  Select Reason for Inactivation / Retraction:
                  <select
                    value={retractionPreset}
                    onChange={(e) => setRetractionPreset(e.target.value)}
                    className="mt-1.5 w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {RETRACTION_REASON_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>{preset}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm text-slate-700 dark:text-slate-300">
                  Additional Editorial Notes <span className="text-xs text-slate-500">(Optional explanation for audit records)</span>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={retractionNotes}
                    onChange={(e) => setRetractionNotes(e.target.value)}
                    placeholder="Details about disputed claims, fake report findings, or facts being re-investigated..."
                    className="mt-1.5 w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder-slate-500"
                  />
                </label>

                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setRetractArticle(null)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="amber"
                    size="md"
                    isLoading={isSubmitting}
                  >
                    Confirm &amp; Deactivate
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* High-Security OTP Deletion Modal (Required when deleting ANY Live/Published article) */}
        {isDeleteOtpModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs animate-in fade-in duration-150" role="dialog" aria-modal="true">
            <div className="w-full max-w-lg rounded-2xl border border-rose-500/60 bg-slate-900 p-6 shadow-2xl text-white">
              <div className="flex items-start justify-between border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2 text-rose-400">
                    <span>🛡️</span> Security Authorization Required
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    High-consequence action: Authorizing permanent deletion of <strong>{deleteTargetArticles.length}</strong> article(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDeleteOtpModalOpen(false)}
                  disabled={isSubmitting}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs space-y-2">
                  <div className="flex items-center gap-2 text-rose-300 font-bold uppercase tracking-wide">
                    <span>⚠️</span>
                    <span>Contains {deleteTargetArticles.filter((a) => a.status === 'published').length} LIVE Public Article(s)</span>
                  </div>
                  <p className="text-rose-200/90 leading-relaxed">
                    Published articles are live on the public web and indexed by search engines. To prevent accidental or unauthorized destruction of news, enter the 6-digit verification code dispatched to <strong className="text-white font-mono">{deleteOtpMaskedEmail || 'your verified email'}</strong>.
                  </p>
                </div>

                {deleteTargetArticles.length <= 3 && (
                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3 space-y-1 text-xs">
                    <span className="text-slate-400 font-semibold block">Target articles:</span>
                    {deleteTargetArticles.map((a) => (
                      <p key={a.id} className="text-slate-200 truncate font-serif">
                        &bull; {a.title} {a.status === 'published' ? <span className="text-rose-400 font-sans font-bold">(Live)</span> : <span className="text-slate-400 font-sans">({a.status})</span>}
                      </p>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Enter 6-Digit Email Authorization Code:
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    autoFocus
                    value={deleteOtpCode}
                    onChange={(e) => setDeleteOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full text-center tracking-[8px] font-mono font-bold text-2xl py-2.5 rounded-xl border border-rose-500/50 bg-slate-950 text-rose-300 placeholder-slate-700 focus:outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400"
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {deleteOtpCountdown > 0 ? (
                        <span className="text-amber-400 font-mono">
                          ⏱️ Code expires in {Math.floor(deleteOtpCountdown / 60)}:{String(deleteOtpCountdown % 60).padStart(2, '0')}
                        </span>
                      ) : (
                        <span className="text-rose-400">Code expired. Please request a new code.</span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={deleteOtpSending || isSubmitting}
                      onClick={() => sendDeleteOtp(deleteTargetArticles)}
                      className="text-cyan-400 hover:text-cyan-300 font-semibold underline disabled:opacity-50 cursor-pointer"
                    >
                      {deleteOtpSending ? 'Sending...' : 'Resend Code'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Editorial Justification / Reason (Recorded in Audit Trail):
                  </label>
                  <input
                    type="text"
                    value={deleteReasonInput}
                    onChange={(e) => setDeleteReasonInput(e.target.value)}
                    placeholder="e.g., Retracted by editorial board / duplicate wire entry"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:border-slate-700 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setIsDeleteOtpModalOpen(false)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="md"
                    disabled={isSubmitting || deleteOtpCode.trim().length !== 6}
                    isLoading={isSubmitting}
                    onClick={() => handleExecuteDelete(true)}
                  >
                    Authorize &amp; Purge from DB
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Low-Risk Draft / Inactive Deletion Modal (Zero OTP Required) */}
        {isDeleteDraftModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-150" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-white">
              <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                <h2 className="text-lg font-bold flex items-center gap-2 text-slate-100">
                  <span>🗑️</span> Confirm Draft Deletion
                </h2>
                <button
                  type="button"
                  onClick={() => setIsDeleteDraftModalOpen(false)}
                  disabled={isSubmitting}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <p className="text-sm text-slate-300">
                  Are you sure you want to permanently delete <strong className="text-white">{deleteTargetArticles.length}</strong> draft/archived article{deleteTargetArticles.length > 1 ? 's' : ''}?
                </p>
                <p className="text-xs text-slate-400">
                  Because these articles are internal drafts (not live), no OTP is required. They will be immediately purged from the database.
                </p>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setIsDeleteDraftModalOpen(false)}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="md"
                    disabled={isSubmitting}
                    isLoading={isSubmitting}
                    onClick={() => handleExecuteDelete(false)}
                  >
                    Permanently Delete
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        <ConfirmModal
          isOpen={Boolean(reactivateArticleTarget)}
          onClose={() => setReactivateArticleTarget(null)}
          onConfirm={executeReactivate}
          title="Reactivate Article"
          description={`Reactivate "${reactivateArticleTarget?.title}"? It will immediately be restored and published live on the public website.`}
          confirmText="Reactivate Article"
          variant="emerald"
          icon="✨"
          isLoading={isSubmitting}
        />
        </>
        )}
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
            <span className="font-mono text-sm text-slate-400">Loading newsroom editorial desks...</span>
          </div>
        </main>
      }
    >
      <ArticlesPageContent />
    </Suspense>
  );
}
