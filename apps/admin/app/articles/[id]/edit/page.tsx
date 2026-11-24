'use client';

export const dynamic = 'force-dynamic';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  DISTRICT_GROUPS,
  IMAGE_PRESETS,
  fetchDynamicCategories,
  formatCategoryOptions,
  getCanonicalCategory,
  type DynamicCategoryItem,
} from '@/lib/taxonomy-options';
import { ImageUploader } from '@/components/ImageUploader';
import { TRUSTED_CORRESPONDENTS } from '@/lib/correspondents';
import { RichTextEditor } from '@/components/RichTextEditor';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';

type Article = {
  id: string;
  title: string;
  slug: string;
  status: 'draft' | 'review' | 'published' | 'archived';
  district: string | null;
  category: string;
  excerpt: string | null;
  content: string;
  source_name: string | null;
  source_url: string | null;
  featured_image_url: string | null;
  author_id: string;
  author_display_name?: string | null;
};

export default function EditArticlePage() {
  const router = useRouter();
  const routeParams = useParams<{ id: string }>();
  const id = routeParams?.id || '';

  const [authStatus, setAuthStatus] = useState('Checking authorization...');
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Controlled title, slug, excerpt, and body content state for AI enhancement
  const [titleValue, setTitleValue] = useState('');
  const [excerptValue, setExcerptValue] = useState('');
  const [slugValue, setSlugValue] = useState('');
  const [contentValue, setContentValue] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isEnhancingBody, setIsEnhancingBody] = useState(false);
  const [isRewritingAll, setIsRewritingAll] = useState(false);
  const [enhancedSuggestions, setEnhancedSuggestions] = useState<Array<{ style: string; title: string; excerpt: string }>>([]);
  const [showEnhanceModal, setShowEnhanceModal] = useState(false);

  // Image mode state & live preview
  const [hasFeaturedImage, setHasFeaturedImage] = useState(true);
  const [imageUrl, setImageUrl] = useState('');
  const [categories, setCategories] = useState<DynamicCategoryItem[]>(() => formatCategoryOptions([]));
  const [selectedCategory, setSelectedCategory] = useState('Local');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [authorDisplayName, setAuthorDisplayName] = useState('');

  useEffect(() => {
    async function init() {
      setIsLoading(true);
      
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) {
        setAuthStatus('Sign in required.');
        setIsAuthorized(false);
        return;
      }
      const userId = data.session.user.id;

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

      const permissions = (permResult.data as string[] | null) ?? [];
      const hasReviewPermission = permissions.includes('article.review');
      const hasCreatePermission = permissions.includes('article.create');

      const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!UUID_REGEX.test(id)) {
        setAuthStatus('Invalid article ID format.');
        setIsAuthorized(false);
        setIsLoading(false);
        return;
      }

      // Fetch article
      const { data: articleData, error: articleError } = await supabase
        .from('articles')
        .select('*')
        .eq('id', id)
        .single();

      if (articleError || !articleData) {
        setAuthStatus('Article not found or access denied.');
        setIsAuthorized(false);
        return;
      }

      const a = articleData as Article;
      
      // Verify edit authorization:
      // Owner and Superadmin have unconditional edit permissions across all states
      // Admin and Editor can edit drafts, in-review, published, and archived articles
      // Authors can edit their own draft articles
      const isPrivilegedStaff = ['owner', 'superadmin', 'admin', 'editor'].includes(userRole);
      const isAuthorOfDraft = a.author_id === userId && a.status === 'draft';
      const canEdit = 
        isPrivilegedStaff ||
        (hasReviewPermission && ['draft', 'review', 'published', 'archived'].includes(a.status)) ||
        (isAuthorOfDraft && (hasCreatePermission || userRole === 'author'));

      if (!canEdit) {
        setAuthStatus('You do not have permission to edit this article in its current state.');
        setIsAuthorized(false);
        return;
      }

      setArticle(a);
      setTitleValue(a.title || '');
      setExcerptValue(a.excerpt || '');
      setSlugValue(a.slug || '');
      setContentValue(a.content || '');
      setHasFeaturedImage(Boolean(a.featured_image_url));
      setImageUrl(a.featured_image_url ?? '');
      setSelectedCategory(a.category || 'General');
      setSelectedDistrict(a.district || '');
      setAuthorDisplayName(a.author_display_name || TRUSTED_CORRESPONDENTS[0].name);

      // Load dynamic categories from database, ensuring article's current category is retained
      try {
        const dynamicCats = await fetchDynamicCategories(supabase, true);
        const canonical = getCanonicalCategory(a.category);
        const matched = dynamicCats.find(
          (c) =>
            c.value.toLowerCase() === (a.category || '').toLowerCase() ||
            c.value.toLowerCase() === canonical.name.toLowerCase() ||
            c.slug.toLowerCase() === canonical.slug.toLowerCase()
        );
        if (matched) {
          setSelectedCategory(matched.value);
        } else if (a.category) {
          dynamicCats.unshift({
            value: a.category,
            label: `${a.category} (Current)`,
            slug: a.category.toLowerCase().replace(/\s+/g, '-'),
            description: 'Assigned article category',
            is_active: true,
          });
          setSelectedCategory(a.category);
        } else {
          setSelectedCategory('General');
        }
        if (dynamicCats && dynamicCats.length > 0) {
          setCategories(dynamicCats);
        }
      } catch (catErr) {
        console.warn('Failed to load dynamic categories:', catErr);
      }

      setIsAuthorized(true);
      setIsLoading(false);
    }
    
    init();
  }, [router, id]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    
    let slug = String(form.get('slug') ?? '').trim();
    if (!slug && article) {
      slug = article.slug;
    }
    const title = String(form.get('title') ?? '').trim();
    
    if (!slug && title) {
      slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    }

    const rawDistrict = form.get('district');
    const districtValue = rawDistrict && String(rawDistrict).trim() ? String(rawDistrict).trim().toLowerCase() : null;

    const rawImageUrl = form.get('featured_image_url') || imageUrl;
    const finalImageUrl = hasFeaturedImage && rawImageUrl && String(rawImageUrl).trim() ? String(rawImageUrl).trim() : null;

    const payload = {
      title,
      slug,
      content: String(form.get('content') ?? ''),
      excerpt: form.get('excerpt') ? String(form.get('excerpt')) : null,
      category: form.get('category') ? String(form.get('category')) : 'General',
      district: districtValue,
      author_display_name: authorDisplayName.trim() || null,
      source_name: form.get('source_name') ? String(form.get('source_name')) : null,
      source_url: form.get('source_url') ? String(form.get('source_url')) : null,
      featured_image_url: finalImageUrl,
    };

    const toastId = toast.loading('Saving article revisions...');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch(`/api/articles/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session?.access_token}`,
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        const errorMsg = result.error ?? 'Failed to update article';
        setError(errorMsg);
        toast.error(errorMsg, { id: toastId });
        setIsSubmitting(false);
      } else {
        toast.success('Article revisions saved successfully!', { id: toastId });
        router.push(`/articles/${id}`);
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      setError(errorMsg);
      toast.error(errorMsg, { id: toastId });
      setIsSubmitting(false);
    }
  };

  const handleEnhanceWithAI = async () => {
    if (!titleValue && !article?.content) {
      toast.error('Please enter a title or article content first');
      return;
    }
    setIsEnhancing(true);
    const toastId = toast.loading('Generating attractive headline & description options...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/newsroom/enhance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: titleValue,
          excerpt: excerptValue,
          content: article?.content,
          category: selectedCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to generate suggestions', { id: toastId });
        return;
      }
      if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        setEnhancedSuggestions(data.suggestions);
        setShowEnhanceModal(true);
        toast.success('Generated 3 attractive options!', { id: toastId });
      } else {
        toast.error('No suggestions were returned', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || 'Error connecting to AI service', { id: toastId });
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleEnhanceBodyWithAI = async () => {
    if (!titleValue && !contentValue && !excerptValue) {
      toast.error('Please enter a headline, excerpt, or notes first');
      return;
    }
    setIsEnhancingBody(true);
    const toastId = toast.loading('Gemini AI is writing an in-depth, structured news article...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/newsroom/enhance-body', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: titleValue,
          excerpt: excerptValue,
          content: contentValue || article?.content,
          category: selectedCategory,
          district: selectedDistrict,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to generate body content', { id: toastId });
        return;
      }

      if (data.content && typeof data.content === 'string') {
        setContentValue(data.content);
        toast.success('✨ Full in-depth story generated and formatted!', { id: toastId });
      } else {
        toast.error('No content returned from AI', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || 'Error connecting to AI service', { id: toastId });
    } finally {
      setIsEnhancingBody(false);
    }
  };

  const handleRewriteAllWithAI = async () => {
    if (!titleValue && !contentValue && !excerptValue) {
      toast.error('Please enter a headline, excerpt, notes, or raw news text first');
      return;
    }
    setIsRewritingAll(true);
    const toastId = toast.loading('Gemini AI is comprehending the news and rewriting in its own simple words...');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch('/api/newsroom/rewrite-all', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: titleValue,
          excerpt: excerptValue,
          content: contentValue || article?.content,
          category: selectedCategory,
          district: selectedDistrict,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to rewrite story', { id: toastId });
        return;
      }

      if (data.title) {
        setTitleValue(data.title);
        if (article && article.status !== 'published' && article.status !== 'archived') {
          const newSlug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
          setSlugValue(newSlug);
        }
      }
      if (data.excerpt) {
        setExcerptValue(data.excerpt);
      }
      if (data.content) {
        setContentValue(data.content);
      }
      if (data.suggestedCategory && (!selectedCategory || selectedCategory === 'General' || selectedCategory === 'Local')) {
        setSelectedCategory(data.suggestedCategory);
      }
      if (data.suggestedDistrict && !selectedDistrict) {
        setSelectedDistrict(data.suggestedDistrict);
      }
      toast.success('✨ News fully understood and rewritten in simple, original words!', { id: toastId });
    } catch (err: any) {
      toast.error(err.message || 'Error connecting to AI service', { id: toastId });
    } finally {
      setIsRewritingAll(false);
    }
  };

  const applySuggestion = (s: { title: string; excerpt: string }) => {
    setTitleValue(s.title);
    setExcerptValue(s.excerpt);
    if (article && article.status !== 'published' && article.status !== 'archived') {
      const newSlug = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      setSlugValue(newSlug);
    }
    setShowEnhanceModal(false);
    toast.success('Applied exciting headline & description!');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        const formEl = document.getElementById('edit-article-form') as HTMLFormElement | null;
        if (formEl) {
          formEl.requestSubmit();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (isAuthorized === false) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-8 text-white">
        <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-200">
          <p className="text-sm uppercase tracking-[0.2em] text-cyan-300">Access required</p>
          <h1 className="mt-4 text-2xl font-bold">{authStatus}</h1>
          <Link href="/articles" className="mt-6 inline-block rounded-full bg-cyan-500 px-5 py-2.5 font-semibold text-slate-950 hover:bg-cyan-400">
            Back to Articles
          </Link>
        </div>
      </main>
    );
  }

  if (isAuthorized === null || isLoading || !article) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-8 text-white">
        <div className="text-slate-400">Loading article...</div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-slate-950/50 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 relative">
      {/* Right-Side Floating Action Dock (Pinned on the right side while scrolling) */}
      <aside
        aria-label="Publishing Actions Desk"
        className="hidden lg:flex fixed right-6 top-20 z-30 flex-col gap-3 w-52 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xl backdrop-blur-md animate-in fade-in slide-in-from-right-4 duration-200"
      >
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800/80">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Publishing Desk
          </span>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              article.status === 'published'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : article.status === 'archived'
                  ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
            }`}
          >
            {article.status}
          </span>
        </div>

        <div className="space-y-2">
          <Button
            type="submit"
            form="edit-article-form"
            variant="primary"
            size="md"
            disabled={isSubmitting}
            isLoading={isSubmitting}
            icon={<span>💾</span>}
            className="w-full justify-center font-bold shadow-sm"
          >
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>

          <Button
            href={`/articles/${id}`}
            variant="secondary"
            size="md"
            className="w-full justify-center"
          >
            Cancel
          </Button>
        </div>

        <div className="pt-2 text-[10px] text-slate-400 dark:text-slate-500 leading-tight border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between">
          <span>Shortcut:</span>
          <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[9px] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">Ctrl + S</kbd>
        </div>
      </aside>

      <div className="mx-auto max-w-4xl lg:mr-60 space-y-4 sm:space-y-6 transition-all">


        {error && (
          <div className="rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 p-4 text-red-700 dark:text-red-200 font-medium text-sm flex items-center gap-3 shadow-xs">
            <span className="text-xl">⚠️</span>
            <div className="flex-1">{error}</div>
          </div>
        )}

        <form id="edit-article-form" onSubmit={handleSubmit} className="space-y-6">
          {/* Card 1: Core Content */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800/80 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400 font-bold text-base">
                  ✍️
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Core Content</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Headline, permanent URL identifier, and full story body.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleRewriteAllWithAI}
                  disabled={isRewritingAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                  title="AI reads raw news, deeply understands it, and rewrites headline, excerpt, and full story in simple, 100% original language"
                >
                  <span>{isRewritingAll ? '⏳ AI Comprehending & Rewriting...' : '✨ AI Rewrite All (In Simple Words)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleEnhanceBodyWithAI}
                  disabled={isEnhancingBody}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                  title="AI transforms rough notes or brief into a full, captivating 500-750 word news story"
                >
                  <span>{isEnhancingBody ? '⏳ Writing Story...' : '✨ AI Write Body'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-5">
              <label className="block">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Title <span className="text-rose-500">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleEnhanceWithAI}
                    disabled={isEnhancing}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                    title="Generate exciting, high-engagement headlines and descriptions with AI"
                  >
                    <span>{isEnhancing ? '⏳ Analyzing...' : '✨ Make Title & Description Attractive'}</span>
                  </button>
                </div>
                <input
                  name="title"
                  value={titleValue}
                  onChange={(e) => setTitleValue(e.target.value)}
                  required
                  maxLength={255}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-base font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                  placeholder="Enter story headline..."
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    URL Slug
                  </span>
                  {(article.status === 'published' || article.status === 'archived') && (
                    <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      🔒 Locked after publication
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 focus-within:border-cyan-500 focus-within:ring-2 focus-within:ring-cyan-500/20 focus-within:bg-white dark:focus-within:bg-slate-950 overflow-hidden transition shadow-2xs">
                  <span className="inline-flex items-center px-3.5 text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-900/80 border-r border-slate-200 dark:border-slate-800 select-none">
                    kjin.org/
                  </span>
                  <input
                    name="slug"
                    value={slugValue}
                    onChange={(e) => setSlugValue(e.target.value)}
                    maxLength={255}
                    pattern="^[a-z0-9-]+$"
                    title="Only lowercase letters, numbers, and hyphens are allowed"
                    className="w-full bg-transparent px-3 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
                    disabled={article.status === 'published' || article.status === 'archived'}
                  />
                </div>
              </label>

              <label className="block">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Lead Summary / Excerpt
                  </span>
                  <button
                    type="button"
                    onClick={handleEnhanceWithAI}
                    disabled={isEnhancing}
                    className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <span>✨ AI Polish Excerpt</span>
                  </button>
                </div>
                <textarea
                  name="excerpt"
                  value={excerptValue}
                  onChange={(e) => setExcerptValue(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                  placeholder="Key highlight or teaser summary..."
                />
              </label>

              <div className="block">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Body Content <span className="text-rose-500">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleEnhanceBodyWithAI}
                    disabled={isEnhancingBody}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                    title="AI writes a rich, comprehensive, multi-paragraph news story with headings and key highlights"
                  >
                    <span>{isEnhancingBody ? '⏳ Writing Story...' : '✨ AI Generate & Format Full Story'}</span>
                  </button>
                </div>
                <RichTextEditor
                  name="content"
                  defaultValue={article.content}
                  value={contentValue}
                  onChange={setContentValue}
                  onAiEnhance={handleEnhanceBodyWithAI}
                  isAiLoading={isEnhancingBody}
                  required
                />
              </div>
            </div>
          </div>

          {/* Card 2: Visual Media Option */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 space-y-5">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400 font-bold text-base">
                🖼️
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Visual Media Option</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choose whether this story features a lead photograph or will publish as a text-only editorial dispatch.
                </p>
              </div>
            </div>

            {/* Segmented Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setHasFeaturedImage(true)}
                className={`py-2.5 px-4 rounded-[8px] text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2 ${
                  hasFeaturedImage
                    ? 'bg-white text-slate-900 shadow-xs font-bold dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <span>🖼️</span>
                <span>Article With Photo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHasFeaturedImage(false);
                  setImageUrl('');
                }}
                className={`py-2.5 px-4 rounded-[8px] text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2 ${
                  !hasFeaturedImage
                    ? 'bg-white text-slate-900 shadow-xs font-bold dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <span>📄</span>
                <span>Text-Only Editorial</span>
              </button>
            </div>

            {/* Option A: With Image Selected */}
            {hasFeaturedImage ? (
              <div className="pt-2">
                <ImageUploader value={imageUrl} onChange={setImageUrl} presets={IMAGE_PRESETS} />
              </div>
            ) : (
              /* Option B: Text-Only Selected */
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 p-6 text-center space-y-2">
                <input type="hidden" name="featured_image_url" value="" />
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-lg shadow-2xs">
                  📰
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Text-Only Editorial Mode Active</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  No image will be assigned. On the public site, this dispatch will be rendered in traditional broadsheet typography with prominent headline prominence and drop-caps.
                </p>
                <div className="pt-1">
                  <span className="inline-block text-[11px] font-mono text-cyan-700 dark:text-cyan-300 bg-cyan-100 dark:bg-cyan-950/60 border border-cyan-300 dark:border-cyan-800/60 px-3 py-1 rounded-full">
                    Layout: Broadsheet Typographic Anchor
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 3: Regional Taxonomy & Classification */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex items-center gap-3 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800/80">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400 font-bold text-base">
                🏷️
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Classification &amp; Area Tagging</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Accurate category and district tagging ensures your ground report appears in the right regional feeds.
                </p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Category <span className="text-rose-500">*</span>
                </span>
                <select
                  name="category"
                  value={selectedCategory}
                  onChange={(e) => {
                    const newCat = e.target.value;
                    setSelectedCategory(newCat);
                    const lower = newCat.toLowerCase();
                    if (lower === 'international' || lower === 'national') {
                      setSelectedDistrict('');
                    }
                  }}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                >
                  {categories.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-cyan-600 dark:text-cyan-400 mt-1.5">
                  {selectedCategory.toLowerCase() === 'international' ? (
                    <span>🌐 <strong>International Wire:</strong> Global diplomacy &amp; diaspora relations (No J&amp;K district).</span>
                  ) : selectedCategory.toLowerCase() === 'national' ? (
                    <span>🇮🇳 <strong>National Wire:</strong> Union policy &amp; pan-India governance (No J&amp;K district).</span>
                  ) : selectedCategory.toLowerCase() === 'problems' ? (
                    <span className="text-red-600 dark:text-red-400 font-medium">⚠️ <strong>Problems • Civic Issues:</strong> In-depth articles on public grievances (roads, water crisis, power cuts, hospital shortages). Automatically featured in the red &quot;Problems • Civic Issues&quot; radar on the homepage.</span>
                  ) : (
                    <span>⭐ <strong>J&amp;K Local News:</strong> Daily ground reporting, district events &amp; regional headlines.</span>
                  )}
                </p>
              </label>

              {/* Adaptive Geographic Area Tagging based on Category */}
              {selectedCategory.toLowerCase() === 'international' ? (
                <div className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Geographic Scope</span>
                    <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono font-bold">🌐 World Wire</span>
                  </span>
                  <div className="mt-1.5 flex items-center gap-3 rounded-[8px] border border-dashed border-cyan-300/80 dark:border-cyan-800 bg-cyan-50/50 dark:bg-cyan-950/30 px-3.5 py-3 text-sm text-cyan-900 dark:text-cyan-200">
                    <span className="text-xl shrink-0">🌍</span>
                    <div>
                      <p className="font-bold text-xs">Global Wire — No J&amp;K District Required</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Published directly to the International Desk feed. Never pinned to local J&amp;K maps or district pages.</p>
                    </div>
                  </div>
                  <input type="hidden" name="district" value="" />
                </div>
              ) : selectedCategory.toLowerCase() === 'national' ? (
                <div className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Geographic Scope</span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono font-bold">🇮🇳 Pan-India</span>
                  </span>
                  <div className="mt-1.5 flex items-center gap-3 rounded-[8px] border border-dashed border-amber-300/80 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 px-3.5 py-3 text-sm text-amber-900 dark:text-amber-200">
                    <span className="text-xl shrink-0">🇮🇳</span>
                    <div>
                      <p className="font-bold text-xs">National Wire — No J&amp;K District Required</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Published directly to the National / India Desk feed. Never pinned to local J&amp;K maps or district pages.</p>
                    </div>
                  </div>
                  <input type="hidden" name="district" value="" />
                </div>
              ) : (
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>J&amp;K District / Ground Area <span className="text-rose-500">*</span></span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold">📍 Regional J&amp;K Tag</span>
                  </span>
                  <select
                    name="district"
                    value={selectedDistrict}
                    onChange={(e) => setSelectedDistrict(e.target.value)}
                    className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                  >
                    <option value="">-- All Jammu &amp; Kashmir (Statewide / Regional) --</option>
                    {DISTRICT_GROUPS.map((group) => (
                      <optgroup key={group.region} label={group.region}>
                        {group.districts.map((d) => (
                          <option key={d.slug} value={d.slug}>
                            {d.name} ({group.region})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                    {selectedCategory.toLowerCase() === 'problems'
                      ? '⭐ Tags this civic problem to the designated J&K district for the public map & civic problem radar.'
                      : '⭐ Routes this ground dispatch to the selected district&apos;s newsfeed, civic problems list, and map overview.'}
                  </p>
                </label>
              )}

              {/* Author / Correspondent Byline Selector */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span>✍️ Author / Correspondent Byline</span>
                    <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono font-bold">Public Byline</span>
                  </span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">Controls who appears as author on the public site</span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block mb-1">
                      Select Trusted Correspondent:
                    </label>
                    <select
                      value={TRUSTED_CORRESPONDENTS.some(c => c.name === authorDisplayName) ? authorDisplayName : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setAuthorDisplayName(e.target.value);
                        }
                      }}
                      className="w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none transition shadow-2xs"
                    >
                      {TRUSTED_CORRESPONDENTS.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.region})
                        </option>
                      ))}
                      <option value="custom">✏️ Custom Correspondent Name...</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block mb-1">
                      Byline Display Name (Shown to Readers):
                    </label>
                    <input
                      name="author_display_name"
                      value={authorDisplayName}
                      onChange={(e) => setAuthorDisplayName(e.target.value)}
                      placeholder="e.g. KJCPL Srinagar Bureau"
                      className="w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none transition shadow-2xs font-semibold"
                    />
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Original Source Name
                </span>
                <input
                  name="source_name"
                  defaultValue={article.source_name ?? ''}
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                  placeholder="e.g. Ground Bureau / Field Correspondent"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Original Source URL
                </span>
                <input
                  name="source_url"
                  defaultValue={article.source_url ?? ''}
                  type="url"
                  className="mt-1.5 w-full rounded-[8px] border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none transition shadow-2xs"
                  placeholder="https://..."
                />
              </label>
            </div>

            {/* Mobile Actions Toolbar (< lg screens) */}
            <div className="flex lg:hidden items-center justify-between gap-3 pt-5 border-t border-slate-100 dark:border-slate-800">
              <Button
                href={`/articles/${id}`}
                variant="secondary"
                size="md"
                className="flex-1 justify-center"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={isSubmitting}
                isLoading={isSubmitting}
                icon={<span>💾</span>}
                className="flex-1 justify-center font-bold shadow-sm"
              >
                {isSubmitting ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </div>


        </form>
      </div>

      {/* AI Attractive Title & Description Modal */}
      {showEnhanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="relative w-full max-w-2xl rounded-2xl border border-purple-500/30 bg-slate-900 p-4 sm:p-6 shadow-2xl text-white space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/20 text-purple-400 font-bold text-lg border border-purple-500/30">
                  ✨
                </span>
                <div>
                  <h3 className="text-base font-bold text-white">AI Headline & Description Polish</h3>
                  <p className="text-xs text-slate-400">Choose an exciting, high-engagement headline and description for your readers</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEnhanceModal(false)}
                className="text-slate-400 hover:text-white text-lg font-bold p-1 rounded-md hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 max-h-[60vh] overflow-y-auto pr-1">
              {enhancedSuggestions.map((s, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-700/80 bg-slate-800/60 p-4 hover:border-purple-500/60 transition group space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {s.style}
                    </span>
                    <button
                      type="button"
                      onClick={() => applySuggestion(s)}
                      className="px-3 py-1 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-xs transition cursor-pointer"
                    >
                      Apply This Option ✨
                    </button>
                  </div>
                  <h4 className="text-sm font-bold text-slate-100 group-hover:text-purple-200 transition">
                    {s.title}
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                    {s.excerpt}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowEnhanceModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
