'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { requiresMfa } from '@/lib/mfa';
import {
  fetchDynamicCategories,
  formatCategoryOptions,
  type DynamicCategoryItem,
} from '@/lib/taxonomy-options';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';
import { DataTable, type Column } from '@/components/DataTable';
import { getCorrespondentForArticle } from '@/lib/correspondents';

export type HistoryArticle = {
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

const DEFAULT_PAGE_SIZE = 10;

const RETRACTION_REASON_PRESETS = [
  'Reported as fake / false news',
  'Unverified claims requiring ground investigation',
  'Factual inaccuracies requiring editorial correction',
  'Retracted following official bureau verification',
  'Civic issue resolved by local authorities',
  'Legal or policy compliance notice',
];

interface ArticlesHistoryPanelProps {
  alwaysRequireDeleteOtp?: boolean;
  onTotalCountChange?: (totalCount: number) => void;
}

export function ArticlesHistoryPanel({
  alwaysRequireDeleteOtp = true,
  onTotalCountChange,
}: ArticlesHistoryPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCategory = searchParams?.get('category');
  const initialStatus = searchParams?.get('status') || 'all';
  const initialTopic: TopicMode =
    initialCategory === 'Local' ? 'civic' : (searchParams?.get('topic') as TopicMode) || 'all';

  const [permissions, setPermissions] = useState<string[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

  const [articles, setArticles] = useState<HistoryArticle[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categories, setCategories] = useState<DynamicCategoryItem[]>(() => formatCategoryOptions([]));
  const [topicFilter, setTopicFilter] = useState<TopicMode>(initialTopic);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory || 'all');
  const [districtFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const [statusCounts, setStatusCounts] = useState({
    published: 0,
    review: 0,
    draft: 0,
    archived: 0,
    all: 0,
  });

  const [retractArticle, setRetractArticle] = useState<HistoryArticle | null>(null);
  const [retractionPreset, setRetractionPreset] = useState(RETRACTION_REASON_PRESETS[0]);
  const [retractionNotes, setRetractionNotes] = useState('');
  const [reactivateArticleTarget, setReactivateArticleTarget] = useState<HistoryArticle | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingArticleId, setTogglingArticleId] = useState<string | null>(null);

  const [deleteTargetArticles, setDeleteTargetArticles] = useState<HistoryArticle[]>([]);
  const [isDeleteOtpModalOpen, setIsDeleteOtpModalOpen] = useState(false);
  const [isDeleteDraftModalOpen, setIsDeleteDraftModalOpen] = useState(false);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteOtpCountdown, setDeleteOtpCountdown] = useState(0);
  const [deleteOtpSending, setDeleteOtpSending] = useState(false);
  const [deleteOtpMaskedEmail, setDeleteOtpMaskedEmail] = useState('');
  const [deleteReasonInput, setDeleteReasonInput] = useState('');

  const [selectedArticleIds, setSelectedArticleIds] = useState<string[]>([]);
  const [isSelectAllMatchingLoading, setIsSelectAllMatchingLoading] = useState(false);
  const [allMatchingSelected, setAllMatchingSelected] = useState(false);

  const [sharingInstagramIds, setSharingInstagramIds] = useState<Record<string, boolean>>({});
  const [sharingFacebookIds, setSharingFacebookIds] = useState<Record<string, boolean>>({});
  const inFlightFacebookRef = useRef<Set<string>>(new Set());
  const inFlightInstagramRef = useRef<Set<string>>(new Set());
  const [socialRegistry, setSocialRegistry] = useState<
    Record<string, { facebook?: { live: boolean; postId?: string }; instagram?: { live: boolean; postId?: string } }>
  >({});

  const can = (permission: string) => permissions.includes(permission);

  const loadStatusCounts = async () => {
    try {
      const [
        { count: pubCount },
        { count: revCount },
        { count: draftCount },
        { count: archCount },
        { count: allCount },
      ] = await Promise.all([
        supabase.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'published'),
        supabase.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'review'),
        supabase.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
        supabase.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'archived'),
        supabase.from('articles').select('id', { count: 'exact', head: true }),
      ]);

      const total = allCount || 0;
      setStatusCounts({
        published: pubCount || 0,
        review: revCount || 0,
        draft: draftCount || 0,
        archived: archCount || 0,
        all: total,
      });
      onTotalCountChange?.(total);
    } catch (err) {
      console.warn('Failed to load article counts:', err);
    }
  };

  useEffect(() => {
    async function checkAuth() {
      const { data, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !data.session) {
        setIsAuthorized(false);
        return;
      }
      setUserId(data.session.user.id);

      const [roleResult, permResult] = await Promise.all([
        supabase.rpc('current_user_role'),
        supabase.rpc('current_user_permissions'),
      ]);
      if (roleResult.error || permResult.error || !roleResult.data) {
        setIsAuthorized(false);
        return;
      }

      const resolvedRole = roleResult.data as string;
      setUserRole(resolvedRole);
      if (requiresMfa(resolvedRole)) {
        const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel !== 'aal2') {
          router.push(aalData?.nextLevel === 'aal2' ? '/mfa/challenge' : '/mfa/enroll');
          return;
        }
      }

      setPermissions((permResult.data as string[] | null) ?? []);
      setIsAuthorized(true);

      try {
        const dynamicCats = await fetchDynamicCategories(supabase, true);
        if (dynamicCats && dynamicCats.length > 0) {
          setCategories(dynamicCats);
        }
      } catch (catErr) {
        console.warn('Failed to load categories:', catErr);
      }
    }
    void checkAuth();
  }, [router]);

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
      }
    } catch {
      // ignore non-fatal social status errors
    }
  };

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

    const { data, error: fetchErr, count } = await query;
    if (fetchErr) {
      setError(fetchErr.message);
    } else {
      setArticles((data || []) as HistoryArticle[]);
      if (count !== null) setTotalCount(count);
    }
    setIsLoading(false);
    void loadStatusCounts();
    void loadSocialStatus();
  };

  useEffect(() => {
    void loadArticles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, search, statusFilter, topicFilter, categoryFilter, districtFilter, page, pageSize]);

  useEffect(() => {
    const onArticlesUpdated = () => {
      void loadArticles();
    };
    window.addEventListener('articles-updated', onArticlesUpdated);
    return () => window.removeEventListener('articles-updated', onArticlesUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, search, statusFilter, topicFilter, categoryFilter, districtFilter, page, pageSize]);

  useEffect(() => {
    if (deleteOtpCountdown <= 0) return;
    const timer = setInterval(() => {
      setDeleteOtpCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [deleteOtpCountdown]);

  const handleToggleActive = async (article: HistoryArticle) => {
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
        const res = await fetch(`/api/articles/${article.id}/archive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ reason: 'Toggled offline from AI History' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to deactivate article.');
        toast.success('Story taken offline (Inactive).', { id: toastId });
      } else if (article.status === 'archived') {
        const res = await fetch(`/api/articles/${article.id}/reactivate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ target_status: 'published' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to reactivate article.');
        toast.success('Story published live!', { id: toastId });
      } else {
        const res = await fetch(`/api/articles/${article.id}/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to publish draft.');
        toast.success('Draft published live!', { id: toastId });
      }

      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadArticles();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    } finally {
      setTogglingArticleId(null);
    }
  };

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

      const results = await Promise.allSettled(
        selectedArticleIds.map((id) =>
          isActivating
            ? fetch(`/api/articles/${id}/reactivate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ target_status: 'published' }),
              })
            : fetch(`/api/articles/${id}/archive`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ reason: 'Bulk deactivated from AI History' }),
              })
        )
      );
      const successful = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
      toast.success(
        `Successfully ${isActivating ? 'activated' : 'deactivated'} ${successful} of ${selectedArticleIds.length} article(s).`,
        { id: toastId }
      );
      setSelectedArticleIds([]);
      setAllMatchingSelected(false);
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadArticles();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    }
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
      if (!response.ok) throw new Error(result.error || 'Failed to reactivate article.');
      toast.success(`Article "${article.title}" reactivated and published live!`, { id: toastId });
      setReactivateArticleTarget(null);
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadArticles();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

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
      if (!response.ok) throw new Error(result.error || 'Failed to deactivate article.');
      toast.success(`Article "${retractArticle.title}" deactivated.`, { id: toastId });
      setRetractArticle(null);
      setRetractionNotes('');
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadArticles();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendDeleteOtp = async (targets: HistoryArticle[]) => {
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
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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
    } catch {
      toast.error('Network error requesting authorization code.');
    } finally {
      setDeleteOtpSending(false);
    }
  };

  const handleRequestDelete = async (targets: HistoryArticle[]) => {
    if (!targets || targets.length === 0) return;
    setDeleteTargetArticles(targets);
    setDeleteOtpCode('');
    setDeleteReasonInput('');

    const needsOtp = alwaysRequireDeleteOtp || targets.some((a) => a.status === 'published');
    if (needsOtp) {
      setIsDeleteOtpModalOpen(true);
      await sendDeleteOtp(targets);
    } else {
      setIsDeleteDraftModalOpen(true);
    }
  };

  const handleExecuteDelete = async (withOtp = false) => {
    if (deleteTargetArticles.length === 0) return;
    setIsSubmitting(true);
    const toastId = toast.loading('Purging selected article(s)...');
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) throw new Error('Authentication expired. Please log in again.');

      const res = await fetch('/api/articles/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          articleIds: deleteTargetArticles.map((a) => a.id),
          otp: withOtp ? deleteOtpCode.trim() : undefined,
          requireOtp: alwaysRequireDeleteOtp || undefined,
          reason: deleteReasonInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deletion failed.');

      toast.success(data.message || 'Article(s) permanently purged from database.', { id: toastId });
      setIsDeleteOtpModalOpen(false);
      setIsDeleteDraftModalOpen(false);
      setDeleteTargetArticles([]);
      setSelectedArticleIds([]);
      setAllMatchingSelected(false);
      window.dispatchEvent(new CustomEvent('articles-updated'));
      await loadArticles();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err), { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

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
      let query = supabase
        .from('articles')
        .select('id, title, status, category, district, slug, author_id, author_display_name, created_at, updated_at')
        .limit(100);
      if (statusFilter !== 'all') query = query.eq('status', statusFilter);
      if (topicFilter === 'civic') {
        query = query.or('category.eq.Local,category.eq.Problems,category.ilike.%civic%');
      } else if (categoryFilter !== 'all') {
        query = query.eq('category', categoryFilter);
      }
      if (districtFilter !== 'all') query = query.eq('district', districtFilter);
      if (search && search.trim()) {
        const s = search.trim().replace(/,/g, '');
        query = query.or(`title.ilike.%${s}%,slug.ilike.%${s}%,district.ilike.%${s}%,author_display_name.ilike.%${s}%`);
      }

      const { data, error: fetchErr } = await query;
      if (fetchErr || !data) {
        toast.error('Failed to load all matching articles.');
        return;
      }
      setSelectedArticleIds(data.map((d) => d.id));
      setDeleteTargetArticles(data as HistoryArticle[]);
      setAllMatchingSelected(true);
      toast.success(`Selected ${data.length} articles (batch limit 100 per delete).`);
    } catch {
      toast.error('Error selecting matching articles.');
    } finally {
      setIsSelectAllMatchingLoading(false);
    }
  };

  const handleShareToFacebook = async (article: HistoryArticle) => {
    if (inFlightFacebookRef.current.has(article.id)) return;
    inFlightFacebookRef.current.add(article.id);
    setSharingFacebookIds((prev) => ({ ...prev, [article.id]: true }));
    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.facebook?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive ? `Turning OFF Facebook broadcast for "${shortTitle}"...` : `Broadcasting "${shortTitle}" to Facebook Page...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const endpoint = isCurrentlyLive ? '/api/social/facebook/unpublish' : '/api/social/facebook/publish';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ articleId: article.id }),
      });
      const json = await res.json();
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
            ? 'Facebook broadcast turned OFF'
            : json.skipped
              ? `Already on Facebook Page (Post ID: ${json.postId})`
              : `Broadcasted to Facebook Page! (Post ID: ${json.postId})`,
          { id: toastId }
        );
      } else {
        toast.error(json.error || 'Facebook broadcast failed.', { id: toastId });
      }
    } catch {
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

  const handleShareToInstagram = async (article: HistoryArticle) => {
    if (inFlightInstagramRef.current.has(article.id)) return;
    inFlightInstagramRef.current.add(article.id);
    setSharingInstagramIds((prev) => ({ ...prev, [article.id]: true }));
    const isCurrentlyLive = Boolean(socialRegistry[article.id]?.instagram?.live);
    const shortTitle = article.title.length > 28 ? `${article.title.slice(0, 28)}...` : article.title;
    const toastId = toast.loading(
      isCurrentlyLive ? `Turning OFF Instagram broadcast for "${shortTitle}"...` : `Broadcasting "${shortTitle}" card to Instagram...`
    );

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const endpoint = isCurrentlyLive ? '/api/social/instagram/unpublish' : '/api/social/instagram/publish';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ articleId: article.id }),
      });
      const json = await res.json();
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
            ? 'Instagram broadcast turned OFF'
            : json.skipped
              ? `Already on Instagram (Post ID: ${json.postId})`
              : `Broadcasted to Instagram! (Post ID: ${json.postId})`,
          { id: toastId }
        );
      } else {
        toast.error(json.error || 'Instagram broadcast failed.', { id: toastId });
      }
    } catch {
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
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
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

  function isAiAssisted(article: HistoryArticle): boolean {
    if (typeof article.ai_assisted === 'boolean') return article.ai_assisted;
    if (article.category === 'International') return true;
    const author = article.author_display_name || '';
    const src = article.source_name || '';
    if (
      src.includes('PIB') || src.includes('AIR') || src.includes('DD') ||
      src.includes('AI') || src.includes('Wire') || src.includes('Surveillance') ||
      src.includes('Radar') || src.includes('Greater Kashmir') || src.includes('Hindu')
    ) return true;
    if (
      author.includes('National Bureau') || author.includes('AI') ||
      author.includes('Desk') || author.includes('Wire') || author.includes('Surveillance')
    ) return true;
    return false;
  }

  function resolveDisplayAuthor(article: HistoryArticle): string {
    const author = article.author_display_name;
    const isGeneric =
      !author ||
      typeof author !== 'string' ||
      author === 'h264' ||
      author === 'Hafeez Zargar' ||
      author === 'Hafiz Zargar' ||
      author.startsWith('KJIN') ||
      author.includes('Bureau') ||
      author.includes('Team');
    return isGeneric ? getCorrespondentForArticle(article) : author;
  }

  const columns: Column<HistoryArticle>[] = [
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
            <div className="pt-0.5">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelectArticle(article.id)}
                aria-label={`Select article ${article.title}`}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
            </div>
            <div className="w-14 h-11 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden text-slate-400">
              {article.featured_image_url ? (
                <img src={article.featured_image_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-sm opacity-60 select-none">🖼️</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <Link
                href={`/articles/${article.id}`}
                className="font-serif font-bold text-slate-900 hover:text-cyan-700 text-sm sm:text-base leading-snug dark:text-white dark:hover:text-cyan-300 transition-colors block"
              >
                {article.title}
              </Link>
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
      render: (article) => (
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {resolveDisplayAuthor(article)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
            {formatRelativeTime(article.published_at || article.updated_at || article.created_at)}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '130px',
      render: (article) => {
        const isLive = article.status === 'published';
        const isArchived = article.status === 'archived';
        const isReview = article.status === 'review';
        const isToggling = togglingArticleId === article.id;
        const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);
        return (
          <div className="flex items-center gap-2">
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
                isLive ? 'bg-emerald-500 shadow-xs shadow-emerald-500/40' : isArchived ? 'bg-slate-300 dark:bg-slate-700' : 'bg-amber-400'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  isLive ? 'translate-x-4.5' : 'translate-x-0.5'
                } ${isToggling ? 'animate-pulse' : ''}`}
              />
            </button>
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
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : isArchived
                    ? 'text-slate-500 dark:text-slate-400'
                    : isReview
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {isToggling ? 'Updating...' : isLive ? 'Live' : isArchived ? 'Inactive' : isReview ? 'In Review' : 'Draft'}
              </span>
            </button>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      width: '185px',
      align: 'right',
      render: (article) => {
        const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);
        const isOwnDraft = article.author_id === userId && ['draft', 'review'].includes(article.status);
        const canEdit =
          can('article.review') || isOwnDraft || isRestrictedStaff || (article.status === 'draft' && can('article.create'));
        const isDeletePrivileged = !userRole || ['owner', 'superadmin', 'admin'].includes(userRole);
        const canDelete = isDeletePrivileged || can('article.delete');

        return (
          <div className="flex items-center justify-end gap-1.5">
            <Link
              href={`/articles/${article.id}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
              title="Read / View Article"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </Link>

            {canEdit && (
              <Link
                href={`/articles/${article.id}/edit`}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition"
                title="Edit Article"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            )}

            {article.status === 'published' && (() => {
              const isFbLive = Boolean(socialRegistry[article.id]?.facebook?.live);
              const postId = socialRegistry[article.id]?.facebook?.postId;
              return (
                <button
                  type="button"
                  onClick={() => void handleShareToFacebook(article)}
                  disabled={Boolean(sharingFacebookIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isFbLive
                      ? 'bg-blue-600 text-white border border-blue-500 shadow-sm hover:bg-blue-700'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800'
                  }`}
                  title={isFbLive ? `Posted on Facebook (${postId || ''}) — Click to remove` : 'Post to Facebook Page'}
                >
                  {sharingFacebookIds[article.id] ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                  ) : (
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                    </svg>
                  )}
                </button>
              );
            })()}

            {article.status === 'published' && (() => {
              const isIgLive = Boolean(socialRegistry[article.id]?.instagram?.live);
              const postId = socialRegistry[article.id]?.instagram?.postId;
              return (
                <button
                  type="button"
                  onClick={() => void handleShareToInstagram(article)}
                  disabled={Boolean(sharingInstagramIds[article.id])}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-60 ${
                    isIgLive
                      ? 'bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-400 shadow-2xs hover:text-pink-600 dark:border-slate-700 dark:bg-slate-800'
                  }`}
                  title={isIgLive ? `Posted on Instagram (${postId || ''}) — Click to remove` : 'Post to Instagram'}
                >
                  {sharingInstagramIds[article.id] ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-pink-500 border-t-transparent" />
                  ) : (
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.13-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                  )}
                </button>
              );
            })()}

            {article.source_url && (
              <a
                href={article.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-cyan-600 shadow-2xs hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-400 transition"
                title={`Open original source: ${article.source_url}`}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              </a>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => void handleRequestDelete([article])}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                title="Permanently Delete (OTP Required)"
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

  const renderMobileArticleCard = (article: HistoryArticle) => {
    const isSelected = selectedArticleIds.includes(article.id);
    const isRestrictedStaff = !!userRole && ['editor', 'author'].includes(userRole);
    const isOwnDraft = article.author_id === userId && ['draft', 'review'].includes(article.status);
    const canEdit =
      can('article.review') || isOwnDraft || isRestrictedStaff || (article.status === 'draft' && can('article.create'));
    const isDeletePrivileged = !userRole || ['owner', 'superadmin', 'admin'].includes(userRole);
    const canDelete = isDeletePrivileged || can('article.delete');
    const isLive = article.status === 'published';
    const isArchived = article.status === 'archived';
    const isToggling = togglingArticleId === article.id;
    const ai = isAiAssisted(article);

    return (
      <div
        className={`space-y-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
          isLive
            ? 'border-l-4 border-l-emerald-500'
            : article.status === 'review'
            ? 'border-l-4 border-l-amber-500'
            : isArchived
            ? 'border-l-4 border-l-rose-500'
            : 'border-l-4 border-l-slate-300 dark:border-l-slate-700'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => toggleSelectArticle(article.id)}
              aria-label={`Select article ${article.title}`}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <button
              type="button"
              role="switch"
              aria-checked={isLive}
              disabled={isToggling || isRestrictedStaff}
              onClick={() => void handleToggleActive(article)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                isLive ? 'bg-emerald-500' : isArchived ? 'bg-slate-700' : 'bg-amber-500'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                  isLive ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {isToggling ? 'Updating...' : isLive ? 'Live' : isArchived ? 'Inactive' : article.status === 'review' ? 'In Review' : 'Draft'}
            </span>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {formatRelativeTime(article.published_at || article.updated_at || article.created_at)}
          </span>
        </div>

        <div className="flex items-start gap-3">
          <div className="w-14 h-11 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center shrink-0 overflow-hidden text-slate-400">
            {article.featured_image_url ? (
              <img src={article.featured_image_url} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm opacity-60">🖼️</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <Link
              href={`/articles/${article.id}`}
              className="font-serif font-bold text-sm text-slate-950 dark:text-white line-clamp-2 leading-snug hover:text-cyan-700 dark:hover:text-cyan-400"
            >
              {article.title}
            </Link>
            <p className="mt-0.5 text-[10px] font-mono text-slate-400 truncate">/{article.slug.replace(/^\//, '')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {article.category && <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">{article.category}</span>}
          {article.district && <span className="text-xs text-slate-600 dark:text-slate-400 font-medium capitalize">{article.district}</span>}
          {ai && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-950/40 dark:border-purple-800 dark:text-purple-300">
              <span>🤖</span> AI-assisted
            </span>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[170px]">
            {resolveDisplayAuthor(article)}
          </span>
          <div className="flex items-center gap-1.5">
            <Link
              href={`/articles/${article.id}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              title="Read Article"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </Link>
            {canEdit && (
              <Link
                href={`/articles/${article.id}/edit`}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                title="Edit Article"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => void handleRequestDelete([article])}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-rose-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                title="Permanently Delete (OTP Required)"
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

  return (
    <div className="space-y-4">
      {/* Status Tabs matching Published & Stories */}
      <div className="flex items-center gap-6 sm:gap-8 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar text-xs sm:text-sm">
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
                setSelectedArticleIds([]);
                setAllMatchingSelected(false);
              }}
              className={`shrink-0 whitespace-nowrap pb-3 -mb-px flex items-center gap-1.5 transition-colors cursor-pointer ${
                isActive
                  ? 'border-b-2 border-cyan-500 text-slate-900 dark:text-white font-bold'
                  : 'border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <span>{tab.label}</span>
              <span className={isActive ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Category Filter Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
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
              setTopicFilter('all');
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

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-bold text-red-900">
          Error: {error}
        </div>
      )}

      {/* Selected Bulk Actions Bar */}
      {selectedArticleIds.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 border border-slate-700/80 px-4 py-3 shadow-lg">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-xs font-bold border border-emerald-500/40">
                {selectedArticleIds.length}
              </span>
              <span className="text-xs font-semibold text-slate-200">
                article{selectedArticleIds.length > 1 ? 's' : ''} selected
              </span>
              <span className="hidden sm:inline-block rounded-md bg-rose-950/60 text-rose-300 border border-rose-800/60 px-2 py-0.5 text-[11px] font-medium">
                🛡️ OTP Required to Delete
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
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
              {can('article.archive') && (
                <button
                  type="button"
                  onClick={() => void handleBulkToggle('archived')}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs px-3 py-1.5 transition cursor-pointer"
                >
                  ⏸️ Inactivate Selected
                </button>
              )}
              {can('article.publish') && (
                <button
                  type="button"
                  onClick={() => void handleBulkToggle('published')}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 text-xs px-3 py-1.5 transition cursor-pointer"
                >
                  ⚡ Activate Selected
                </button>
              )}
              {(!userRole || ['owner', 'superadmin', 'admin'].includes(userRole) || can('article.delete')) && (
                <button
                  type="button"
                  onClick={async () => {
                    let targets =
                      deleteTargetArticles.length === selectedArticleIds.length
                        ? deleteTargetArticles
                        : articles.filter((a) => selectedArticleIds.includes(a.id));
                    if (targets.length < selectedArticleIds.length) {
                      const { data } = await supabase
                        .from('articles')
                        .select('*')
                        .in('id', selectedArticleIds.slice(0, 100));
                      if (data) targets = data as HistoryArticle[];
                    }
                    await handleRequestDelete(targets);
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

          {selectedArticleIds.length === articles.length && totalCount > articles.length && !allMatchingSelected && (
            <div className="flex items-center justify-between rounded-lg bg-slate-800/90 border border-slate-700 px-4 py-2.5 text-xs text-slate-200">
              <span>All {articles.length} articles on this page are selected.</span>
              <button
                type="button"
                disabled={isSelectAllMatchingLoading}
                onClick={() => void selectAllMatchingArticles()}
                className="text-cyan-400 hover:text-cyan-300 font-semibold underline cursor-pointer"
              >
                {isSelectAllMatchingLoading
                  ? 'Loading matching items...'
                  : `Select up to ${Math.min(100, totalCount)} matching articles`}
              </button>
            </div>
          )}
        </div>
      )}

      <DataTable<HistoryArticle>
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
        emptyMessage={<p>No articles found matching filters.</p>}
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

      {/* Deactivate Modal */}
      {retractArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="text-amber-500">🚫</span> Deactivate Article
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Immediately pulls <strong className="text-slate-900 dark:text-white">{retractArticle.title}</strong> offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRetractArticle(null)}
                disabled={isSubmitting}
                className="rounded-[8px] p-1.5 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleRetractSubmit} className="mt-5 space-y-4">
              <label className="block text-sm text-slate-700 dark:text-slate-300">
                Reason for Inactivation:
                <select
                  value={retractionPreset}
                  onChange={(e) => setRetractionPreset(e.target.value)}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {RETRACTION_REASON_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>{preset}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm text-slate-700 dark:text-slate-300">
                Additional Editorial Notes:
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={retractionNotes}
                  onChange={(e) => setRetractionNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" size="md" onClick={() => setRetractArticle(null)} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" variant="amber" size="md" isLoading={isSubmitting}>
                  Confirm &amp; Deactivate
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* High-Security OTP Deletion Modal */}
      {isDeleteOtpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/60 bg-slate-900 p-6 shadow-2xl text-white">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold flex items-center gap-2 text-rose-400">
                  <span>🛡️</span> Security Authorization Required
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Authorizing permanent deletion of <strong>{deleteTargetArticles.length}</strong> article(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteOtpModalOpen(false)}
                disabled={isSubmitting}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs space-y-2">
                <div className="flex items-center gap-2 text-rose-300 font-bold uppercase tracking-wide">
                  <span>⚠️</span>
                  <span>
                    AI History Protected Deletion ({deleteTargetArticles.filter((a) => a.status === 'published').length} Live,{' '}
                    {deleteTargetArticles.length} Total)
                  </span>
                </div>
                <p className="text-rose-200/90 leading-relaxed">
                  Enter the 6-digit verification code sent to <strong className="text-white font-mono">{deleteOtpMaskedEmail || 'your verified email'}</strong> to confirm deletion.
                </p>
              </div>

              {deleteTargetArticles.length <= 3 && (
                <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3 space-y-1 text-xs">
                  <span className="text-slate-400 font-semibold block">Target articles:</span>
                  {deleteTargetArticles.map((a) => (
                    <p key={a.id} className="text-slate-200 truncate font-serif">
                      &bull; {a.title}{' '}
                      <span className={a.status === 'published' ? 'text-rose-400 font-sans font-bold' : 'text-slate-400 font-sans'}>
                        ({a.status})
                      </span>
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
                  className="w-full text-center tracking-[8px] font-mono font-bold text-2xl py-2.5 rounded-xl border border-rose-500/50 bg-slate-950 text-rose-300 placeholder-slate-700 focus:outline-none focus:border-rose-400"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                  <span>
                    {deleteOtpCountdown > 0 ? (
                      <span className="text-amber-400 font-mono">
                        ⏱️ Code expires in {Math.floor(deleteOtpCountdown / 60)}:{String(deleteOtpCountdown % 60).padStart(2, '0')}
                      </span>
                    ) : (
                      <span className="text-rose-400">Code expired or pending. Request a new code if needed.</span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={deleteOtpSending || isSubmitting}
                    onClick={() => void sendDeleteOtp(deleteTargetArticles)}
                    className="text-cyan-400 hover:text-cyan-300 font-semibold underline disabled:opacity-50 cursor-pointer"
                  >
                    {deleteOtpSending ? 'Sending...' : 'Resend Code'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Editorial Reason (Audit Trail):
                </label>
                <input
                  type="text"
                  value={deleteReasonInput}
                  onChange={(e) => setDeleteReasonInput(e.target.value)}
                  placeholder="e.g., Duplicate wire entry or editorial retraction"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <Button type="button" variant="secondary" size="md" onClick={() => setIsDeleteOtpModalOpen(false)} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  disabled={isSubmitting || deleteOtpCode.trim().length !== 6}
                  isLoading={isSubmitting}
                  onClick={() => void handleExecuteDelete(true)}
                >
                  Authorize &amp; Purge ({deleteTargetArticles.length})
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isDeleteDraftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-white">
            <h2 className="text-lg font-bold">Confirm Article Deletion</h2>
            <p className="mt-2 text-sm text-slate-300">
              Permanently delete <strong>{deleteTargetArticles.length}</strong> selected item(s)?
            </p>
            <div className="flex justify-end gap-3 mt-5 pt-3 border-t border-slate-800">
              <Button type="button" variant="secondary" size="md" onClick={() => setIsDeleteDraftModalOpen(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="button" variant="danger" size="md" disabled={isSubmitting} isLoading={isSubmitting} onClick={() => void handleExecuteDelete(false)}>
                Permanently Delete
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(reactivateArticleTarget)}
        onClose={() => setReactivateArticleTarget(null)}
        onConfirm={executeReactivate}
        title="Reactivate Article"
        description={`Reactivate "${reactivateArticleTarget?.title}" and publish live?`}
        confirmText="Reactivate Article"
        variant="emerald"
        icon="✨"
        isLoading={isSubmitting}
      />
    </div>
  );
}
