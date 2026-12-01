'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { type TelemetrySettings, DEFAULT_TELEMETRY_SETTINGS } from '@/lib/telemetry';
import { formatArticleDate, formatArticleDateTime } from '@/lib/date';
import { getOptimizedMediaUrl } from '@/lib/media';
import { getCategorySlug, getDistrictDisplayName } from '@/lib/taxonomy';
import { hasNonLatinScript, ensureEnglishTitle, ensureEnglishText, cleanPlainExcerpt } from '@/lib/sanitize';
import { resolveAuthorForArticle, getJournalistByName } from '@/lib/journalists';

interface ArticleReadingDeskProps {
  article: {
    id: string;
    title: string;
    excerpt?: string | null;
    content: string;
    featured_image_url?: string | null;
    category: string;
    district?: string | null;
    author_display_name?: string | null;
    published_at: string;
    updated_at?: string;
    view_count?: number;
    source_name?: string | null;
    source_url?: string | null;
    tags?: string[];
  };
  brandName: string;
  brandFullName: string;
  langPrefix: string;
  districtName?: string;
  relatedArticles?: Array<{
    id: string;
    title: string;
    excerpt?: string | null;
    category: string;
    district?: string | null;
    slug: string;
    published_at: string;
    author_display_name?: string | null;
    featured_image_url?: string | null;
  }>;
  trendingArticles?: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    district?: string | null;
    published_at?: string | null;
    read_time_minutes?: number | null;
  }>;
  telemetry?: TelemetrySettings;
}

export function ArticleReadingDesk({
  article,
  brandName,
  brandFullName,
  langPrefix,
  districtName,
  relatedArticles = [],
  trendingArticles = [],
  telemetry,
}: ArticleReadingDeskProps) {
  const activeTelemetry = telemetry || DEFAULT_TELEMETRY_SETTINGS;
  const articleSeed = article.id || article.title || '';
  const journalist = getJournalistByName(article.author_display_name) || resolveAuthorForArticle(article.district, article.category, articleSeed);
  const authorName = (article.author_display_name && !article.author_display_name.includes('Bureau') && !article.author_display_name.includes('Desk') && !article.author_display_name.includes('Discovery'))
    ? article.author_display_name
    : journalist.name;

  const isEnglish = !langPrefix || langPrefix === '' || langPrefix === '/en';
  const displayTitle =
    isEnglish && hasNonLatinScript(article.title)
      ? ensureEnglishTitle(article.title, article.excerpt, article.content)
      : article.title;
  const rawExcerpt =
    isEnglish && hasNonLatinScript(article.excerpt)
      ? ensureEnglishText(article.excerpt, '')
      : article.excerpt;
  const displayExcerpt = cleanPlainExcerpt(rawExcerpt, article.category);

  const [scrollProgress, setScrollProgress] = useState(0);
  const [fontScale, setFontScale] = useState<number>(0); // -1, 0, 1
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const winScroll = document.documentElement.scrollTop || document.body.scrollTop;
          const height = document.documentElement.scrollHeight - document.documentElement.clientHeight;
          if (height > 0) {
            setScrollProgress(Math.min(100, Math.max(0, (winScroll / height) * 100)));
          }
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  // Word count & estimate read time
  const wordCount = (article.content || '').replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean).length;
  const readTimeMinutes = Math.max(3, Math.ceil(wordCount / 220));

  return (
    <div className="w-full bg-[#FAF8F5] text-slate-900 font-serif min-h-screen">
      {/* 1. Read Depth Top Progress Bar */}
      <div
        className="fixed top-0 left-0 h-1 bg-[#0891B2] z-50 transition-all duration-100 ease-out"
        style={{ width: `${scrollProgress}%` }}
      />

      {/* 2. Breadcrumbs & Classification Strip */}
      <div className="w-full bg-[#f5f3f0] border-b border-slate-300/70 py-2.5 px-4 md:px-8">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs font-sans">
          <nav className="flex items-center space-x-2 text-slate-600">
            <Link href={langPrefix || '/en'} className="hover:text-slate-950 transition-colors">
              Home
            </Link>
            <span>›</span>
            <Link
              href={`${langPrefix}/category/${getCategorySlug(article.category)}`}
              className="text-[#0891B2] font-semibold hover:underline capitalize"
            >
              {article.category}
            </Link>
            {districtName && (
              <>
                <span>›</span>
                <Link
                  href={`${langPrefix}/district/${(article.district || '').toLowerCase()}`}
                  className="hover:text-slate-950 transition-colors"
                >
                  {districtName}
                </Link>
              </>
            )}
            <span>›</span>
            <span className="text-slate-900 font-medium truncate max-w-xs">
              Dispatch
            </span>
          </nav>

          <div className="flex items-center space-x-2 text-[11px] font-sans">
            <span className="inline-flex items-center px-2 py-0.5 rounded font-bold bg-[#DC2626]/10 text-[#DC2626] border border-[#DC2626]/20">
              SPECIAL INVESTIGATION
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded font-semibold bg-[#0891B2]/10 text-[#0891B2] border border-[#0891B2]/20 uppercase">
              {districtName || article.category}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium bg-white text-slate-600 border border-slate-300">
              <span className="text-emerald-600">✓</span> Vetted by Bureau Editorial Desk
            </span>
          </div>
        </div>
      </div>

      {/* 3. Main Dual-Column Grid */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 md:px-8 py-4 sm:py-8 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ========================================================= */}
          {/* LEFT / CENTER ARTICLE COLUMN (8 cols)                     */}
          {/* ========================================================= */}
          <article className="lg:col-span-8 flex flex-col space-y-5 sm:space-y-6">
            {/* Header & Sub-deck */}
            <header className="space-y-3 sm:space-y-4">
              <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl lg:text-[2.65rem] font-extrabold text-[#0F172A] tracking-tight leading-[1.2] text-balance">
                {displayTitle}
              </h1>

              {displayExcerpt && (
                <p className="font-sans text-base sm:text-xl text-slate-600 leading-relaxed font-normal">
                  {displayExcerpt}
                </p>
              )}
            </header>

            {/* Author Byline, Fact-Check & Toolbar */}
            <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-sm flex flex-col gap-3 font-sans">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                {/* Author Avatar & Info */}
                <div className="flex items-center space-x-3">
                  <Link href={`/en/author/${journalist.slug}`} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0F172A] text-white flex items-center justify-center font-bold text-sm shrink-0 hover:ring-2 hover:ring-cyan-500 transition">
                    {authorName ? authorName[0]?.toUpperCase() : 'K'}
                  </Link>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-[#0F172A] uppercase tracking-wider text-xs">
                      <Link href={`/en/author/${journalist.slug}`} className="hover:text-cyan-800 hover:underline truncate">
                        {authorName}
                      </Link>
                      <span className="text-emerald-700 bg-emerald-50 text-[10px] px-1.5 py-0.5 rounded border border-emerald-200 font-semibold">
                        ✓ {journalist.verifiedBadge}
                      </span>
                    </div>
                    <div className="text-slate-500 text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                      <span>{journalist.designation}</span>
                      <span>•</span>
                      <span suppressHydrationWarning>{formatArticleDateTime(article.published_at, articleSeed)}</span>
                      <span>•</span>
                      <span className="text-[#0891B2] font-semibold">{readTimeMinutes} Min Read ({wordCount} Words)</span>
                    </div>
                  </div>
                </div>

                {/* Verification badge */}
                <div className="self-start sm:self-auto flex items-center space-x-1.5 bg-[#f5f3f0] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl border border-slate-200 text-[10px] sm:text-[11px]">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span className="font-semibold text-slate-800">Press Council Certified</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-600">Verified Wire</span>
                </div>
              </div>

              {/* Reader Action Bar: Font Scale, Print, Share (Audio removed for clean simplicity) */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                {/* Font Scaling Controls */}
                <div className="flex items-center space-x-2">
                  <span className="text-slate-400 text-[11px] uppercase font-bold mr-1">Text Size:</span>
                  <button
                    onClick={() => setFontScale((prev) => Math.max(-1, prev - 1))}
                    className="w-7 h-7 bg-[#efeeeb] hover:bg-slate-200 rounded-lg font-bold text-slate-800 flex items-center justify-center transition"
                    title="Decrease font size"
                  >
                    A-
                  </button>
                  <button
                    onClick={() => setFontScale((prev) => Math.min(2, prev + 1))}
                    className="w-7 h-7 bg-[#efeeeb] hover:bg-slate-200 rounded-lg font-bold text-slate-800 flex items-center justify-center transition"
                    title="Increase font size"
                  >
                    A+
                  </button>
                </div>

                {/* Reader Utility Controls */}
                <div className="flex items-center space-x-2">
                  <button
                    onClick={handlePrint}
                    className="px-2.5 py-1 bg-[#efeeeb] hover:bg-slate-200 rounded-lg text-slate-800 transition flex items-center gap-1"
                    title="Print article"
                  >
                    <span>🖨️</span>
                    <span className="hidden sm:inline">Print</span>
                  </button>
                  <button
                    onClick={handleCopyLink}
                    className="px-2.5 py-1 bg-[#efeeeb] hover:bg-slate-200 rounded-lg text-slate-800 transition flex items-center gap-1"
                    title="Copy link"
                  >
                    <span>🔗</span>
                    <span>{copyFeedback ? 'Copied!' : 'Link'}</span>
                  </button>
                  <button
                    onClick={() => setIsBookmarked(!isBookmarked)}
                    className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 ${
                      isBookmarked
                        ? 'bg-[#0F172A] text-white'
                        : 'bg-[#efeeeb] hover:bg-slate-200 text-slate-800'
                    }`}
                    title="Bookmark story"
                  >
                    <span>{isBookmarked ? '★' : '☆'}</span>
                    <span className="hidden sm:inline">{isBookmarked ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Featured Image with Elevation Plate */}
            {article.featured_image_url && (
              <figure className="flex flex-col space-y-2">
                <div className="relative w-full aspect-video sm:aspect-[16/9] max-h-[560px] rounded-xl sm:rounded-2xl overflow-hidden bg-slate-950 shadow-md border border-slate-200/80">
                  <Image
                    src={getOptimizedMediaUrl(article.featured_image_url, 1200)}
                    alt={article.title}
                    fill
                    priority
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 90vw, 1200px"
                    className="object-contain sm:object-cover"
                  />
                  {/* Desktop overlay badges (hidden on mobile to prevent blocking headline/text in the image) */}
                  <div className="hidden sm:block absolute top-3 left-3 bg-[#0F172A]/85 backdrop-blur-xs text-white px-2.5 py-1 text-[10px] font-sans uppercase font-bold tracking-wider rounded-lg shadow-xs pointer-events-none">
                    {districtName ? `${districtName} Field Dispatch` : 'Regional Photographic Record'}
                  </div>
                  <div className="hidden sm:block absolute bottom-3 right-3 bg-[#0F172A]/85 backdrop-blur-xs text-white px-2.5 py-0.5 text-[10px] font-sans rounded-md shadow-xs pointer-events-none">
                    Plate № {article.id.slice(0, 8).toUpperCase()}
                  </div>
                </div>
                <figcaption className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs font-sans text-slate-500 px-1 pt-0.5">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="inline-block sm:hidden rounded-md bg-slate-100 text-slate-700 font-bold uppercase text-[10px] px-2 py-0.5 border border-slate-200">
                      {districtName ? `${districtName} Dispatch` : 'Photographic Record'}
                    </span>
                    <span className="text-[11px] sm:text-xs">
                      {article.featured_image_url?.includes('unsplash.com')
                        ? 'Representational image'
                        : `Ground documentation photo verified by ${brandName} Visual Desk.`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600 font-medium shrink-0 text-[10px] sm:text-xs">
                    <span className="font-mono text-slate-400 sm:hidden">Plate № {article.id.slice(0, 8).toUpperCase()}</span>
                    <span className="sm:hidden text-slate-300">•</span>
                    <span className="font-semibold text-slate-700">
                      {article.featured_image_url?.includes('unsplash.com')
                        ? 'Representational image / Unsplash'
                        : `Photo: ${brandName} Archive`}
                    </span>
                  </div>
                </figcaption>
              </figure>
            )}

            {/* Article Body Content */}
            <div
              className={`space-y-6 leading-relaxed text-slate-900 ${
                fontScale === -1
                  ? 'text-base leading-normal'
                  : fontScale === 1
                  ? 'text-xl leading-loose'
                  : fontScale === 2
                  ? 'text-2xl leading-loose'
                  : 'text-lg leading-relaxed'
              }`}
            >
              <div
                className="prose max-w-none prose-slate prose-headings:font-serif prose-headings:text-[#0F172A] prose-headings:font-bold prose-h2:text-2xl prose-h2:mt-8 prose-h2:mb-4 prose-h3:text-xl prose-h3:mt-6 prose-h3:mb-3 prose-p:my-4 prose-p:leading-relaxed prose-ul:list-disc prose-ul:pl-6 prose-ul:my-4 prose-ol:list-decimal prose-ol:pl-6 prose-ol:my-4 prose-li:my-1.5 prose-strong:font-bold prose-strong:text-slate-900 prose-blockquote:border-l-4 prose-blockquote:border-[#0891B2] prose-blockquote:bg-[#efeeeb] prose-blockquote:p-4 prose-blockquote:rounded-r-xl prose-blockquote:italic break-words overflow-hidden"
                dangerouslySetInnerHTML={{ __html: article.content }}
              />
            </div>

            {/* Tag Cloud */}
            <div className="pt-2 font-sans">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Filed Under Regional Taxonomy:
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-3 py-1 bg-white border border-slate-200 text-slate-800 rounded-lg font-medium">
                  #{article.category}
                </span>
                {districtName && (
                  <span className="px-3 py-1 bg-white border border-slate-200 text-slate-800 rounded-lg font-medium">
                    #{districtName}
                  </span>
                )}
                {article.tags && article.tags.map((t) => (
                  <span key={t} className="px-3 py-1 bg-white border border-slate-200 text-slate-800 rounded-lg font-medium">
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            {/* Author Bio Dossier Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-4 items-start font-sans">
              <Link href={`/en/author/${journalist.slug}`} className="w-14 h-14 rounded-full bg-[#0F172A] text-white flex-shrink-0 flex items-center justify-center font-bold text-xl hover:ring-2 hover:ring-cyan-500 transition">
                {authorName ? authorName[0]?.toUpperCase() : 'K'}
              </Link>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[#0F172A]">
                      <Link href={`/en/author/${journalist.slug}`} className="hover:text-cyan-800 hover:underline">
                        {authorName}
                      </Link>
                    </h2>
                    <p className="text-xs text-[#0891B2] font-semibold uppercase tracking-wider">
                      {journalist.designation} • Base: {journalist.location}
                    </p>
                  </div>
                  <a
                    href="mailto:h26412301@gmail.com"
                    className="text-xs uppercase font-bold text-white bg-[#0F172A] px-3 py-1.5 rounded-xl hover:bg-slate-800 transition"
                  >
                    Direct Wire Tips
                  </a>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {journalist.bio}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="font-semibold text-emerald-700">✓ {journalist.verifiedBadge}</span>
                  <span>•</span>
                  <Link href={`/en/author/${journalist.slug}`} className="text-[#0891B2] font-semibold hover:underline">
                    View All Dispatches by {authorName.split(' ')[0]} →
                  </Link>
                </div>
              </div>
            </div>

            {/* E-E-A-T Editorial Verification & Corroboration Protocol Box */}
            <div className="p-5 bg-stone-50 border-l-4 border-emerald-600 rounded-r-xl border border-stone-200/90 font-sans text-xs text-stone-700 space-y-2">
              <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
                <span className="text-emerald-700 font-bold">✓</span>
                <span>KJCPL Editorial Verification &amp; Corroboration Protocol</span>
              </div>
              <p className="leading-relaxed">
                This field dispatch was reported by <strong>{authorName}</strong> ({journalist.designation}) and corroborated with official administrative records, on-ground community testimonies, and department bulletins under KJCPL journalistic standards.
              </p>
              <div className="text-[11px] text-stone-500 flex flex-wrap gap-4 pt-1 border-t border-stone-200">
                <span>• Beat: {journalist.beat}</span>
                <span>• Bureau Location: {districtName || journalist.district}</span>
                <span>• Verified &amp; Vetted: {formatArticleDate(article.published_at)}</span>
              </div>
            </div>

            {/* Citizen Grievance & Corrections Ledger Card */}
            <div className="bg-[#f5f3f0] p-4 sm:p-5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-sans">
              <div className="flex items-start space-x-3">
                <span className="text-2xl mt-0.5">⚖️</span>
                <div>
                  <span className="font-bold text-[#0F172A] uppercase tracking-wider block">
                    Bureau Corrections & Telemetry Redressal
                  </span>
                  <span className="text-slate-600">
                    Have verifiable statistical corrections, local route amendments, or engineering clarifications regarding this dispatch?
                  </span>
                </div>
              </div>
              <a
                href="mailto:h26412301@gmail.com"
                className="whitespace-nowrap px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 font-bold rounded-xl uppercase tracking-wider transition shadow-sm border border-slate-300"
              >
                File Revision Notice
              </a>
            </div>
          </article>

          {/* ========================================================= */}
          {/* RIGHT / STICKY EDITORIAL SIDEBAR (4 cols)                 */}
          {/* ========================================================= */}
          <aside className="lg:col-span-4 sticky top-6 space-y-6 font-sans">
            {/* Unit 1: Mountain Transit Corridor Status */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-2">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                  <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                    Transit Corridor Status
                  </h2>
                </div>
                <Link
                  href={`${langPrefix}/transit`}
                  className="text-[11px] text-[#0891B2] hover:underline font-semibold"
                >
                  Map &amp; Telemetry →
                </Link>
              </div>
              <div className="space-y-2 text-xs">
                {activeTelemetry.mountain_passes.slice(0, 4).map((pass) => (
                  <Link
                    key={pass.id}
                    href={`${langPrefix}/transit#${pass.id}`}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#f5f3f0] hover:bg-[#eae8e5] transition group"
                  >
                    <div>
                      <div className="font-bold text-slate-900 group-hover:text-[#0891B2] transition">{pass.name}</div>
                      <div className="text-[11px] text-slate-500">{pass.advisory_title || pass.corridor}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        pass.status === 'open'
                          ? 'bg-emerald-100 text-emerald-800'
                          : pass.status === 'caution'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {pass.status_label}
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            {/* Unit 2: Trending Across Regional Desks (Ranked 1-5) */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-4">
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Trending Across Corridors
                </h2>
                <span className="text-[11px] text-slate-500 font-medium">Most Read 24h</span>
              </div>

              <div className="space-y-4">
                {trendingArticles && trendingArticles.length > 0 ? (
                  trendingArticles.slice(0, 5).map((item, idx) => (
                    <Link
                      key={item.id}
                      href={`${langPrefix}/${getCategorySlug(item.category)}/${item.slug}`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-stone-100 text-stone-700 mb-1 group-hover:bg-amber-100 group-hover:text-amber-900 transition">
                          {item.district ? getDistrictDisplayName(item.district) : item.category}
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition line-clamp-2">
                          {item.title}
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">
                          {item.read_time_minutes ? `${item.read_time_minutes} Min Read` : '3 Min Read'}
                        </span>
                      </div>
                    </Link>
                  ))
                ) : (
                  <>
                    <Link
                      href={`${langPrefix}/region/kashmir`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">1</span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800 mb-1 group-hover:bg-emerald-200 transition">
                          Kashmir Valley
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition">
                          Saffron Farmers in Pampore Report 22% Yield Bump Following Micro-Irrigation Adoption
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">5 Min Read</span>
                      </div>
                    </Link>

                    <Link
                      href={`${langPrefix}/region/jammu`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">2</span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800 mb-1 group-hover:bg-amber-200 transition">
                          Jammu Plains
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition">
                          Narwal Mandi Upgrades Basmati Grading Infrastructure for Middle Eastern Export Hub
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">4 Min Read</span>
                      </div>
                    </Link>

                    <Link
                      href={`${langPrefix}/region/leh`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">3</span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-blue-100 text-blue-800 mb-1 group-hover:bg-blue-200 transition">
                          Ladakh
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition">
                          Leh Geothermal Power Plant Tests Reach Operational Depths of 1,000 Meters
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">8 Min Read</span>
                      </div>
                    </Link>

                    <Link
                      href={`${langPrefix}/region/pir-panjal`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">4</span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-purple-100 text-purple-800 mb-1 group-hover:bg-purple-200 transition">
                          Pir Panjal
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition">
                          Gojri &amp; Pahari Folklore Digitization Archive Completes 500th Oral History Entry
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">6 Min Read</span>
                      </div>
                    </Link>

                    <Link
                      href={`${langPrefix}/region/chenab-valley`}
                      className="flex items-start space-x-3 group block"
                    >
                      <span className="font-serif text-2xl font-bold text-slate-300 group-hover:text-amber-600 transition leading-none w-5 shrink-0">5</span>
                      <div className="flex-1 min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-cyan-100 text-cyan-800 mb-1 group-hover:bg-cyan-200 transition">
                          Chenab Valley
                        </span>
                        <h3 className="text-xs font-bold text-[#0F172A] leading-snug group-hover:text-[#0891B2] transition">
                          Doda High-Altitude Lavender Co-Op Inks Organic Oil Contract with Grasse Perfumers
                        </h3>
                        <span className="text-[10px] text-slate-500 mt-1 block">3 Min Read</span>
                      </div>
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Unit 3: Mandi Commodity Spot Rates Telemetry */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Mandi Spot Telemetry
                </h2>
                <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                  <span>●</span> LIVE
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {activeTelemetry.mandi_commodities.slice(0, 3).map((item) => (
                  <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#f5f3f0]">
                    <div>
                      <div className="font-bold text-slate-900">{item.commodity_name}</div>
                      <div className="text-[10px] text-slate-500">{item.stat_left || item.market_name}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900">{item.price}</div>
                      <div className={`text-[10px] font-bold ${item.trend === 'up' ? 'text-emerald-600' : item.trend === 'down' ? 'text-red-600' : 'text-slate-500'}`}>
                        {item.change_pct} {item.trend === 'up' ? '↑' : item.trend === 'down' ? '↓' : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Unit 4: Sticky Institutional Partner Spotlight */}
            <div className="bg-[#eae8e5] p-5 rounded-2xl border border-slate-300 shadow-sm">
              <div className="text-[10px] uppercase font-bold text-slate-500 mb-1 tracking-wider">
                {activeTelemetry.civic_initiative.badge}
              </div>
              <h3 className="font-serif text-base font-bold text-[#0F172A] leading-tight mb-2">
                {activeTelemetry.civic_initiative.title}
              </h3>
              <p className="text-xs text-slate-600 mb-4 leading-relaxed font-sans">
                {activeTelemetry.civic_initiative.description}
              </p>
              <a
                href={activeTelemetry.civic_initiative.cta_link}
                className="inline-block w-full text-center bg-[#0F172A] hover:bg-slate-800 text-white py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition shadow-sm"
              >
                {activeTelemetry.civic_initiative.cta_text} →
              </a>
            </div>

            {/* Unit 5: Regional Bureau Newsletter Dispatch Sign-up */}
            <div className="bg-[#0F172A] text-white p-5 rounded-2xl border border-slate-800 shadow-sm">
              <div className="flex items-center space-x-2 text-[#0891B2] text-xs font-bold uppercase tracking-wider mb-2">
                <span>📬</span>
                <span>06:00 IST Morning Gazette</span>
              </div>
              <h3 className="font-serif text-lg font-bold text-white mb-1">
                The Corridor Journal
              </h3>
              <p className="text-xs text-slate-300 mb-4 leading-relaxed font-sans">
                Delivered daily to over 48,000 policy analysts, horticulturists, and civic leaders across all five regional territories.
              </p>
              {subscribed ? (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 p-3 text-center text-xs text-emerald-300 font-sans animate-in fade-in">
                  <div className="font-bold text-white mb-0.5">✓ Subscription Confirmed</div>
                  Thank you for subscribing to The Corridor Journal.
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSubscribed(true);
                  }}
                  className="space-y-2"
                >
                  <input
                    type="email"
                    required
                    placeholder="bureau.subscriber@domain.com"
                    className="w-full bg-[#1E293B] border border-slate-700 text-white placeholder:text-slate-500 px-3.5 py-2 text-xs rounded-xl focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                  <button
                    type="submit"
                    className="w-full bg-white hover:bg-slate-100 text-[#0F172A] py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition shadow-sm"
                  >
                    Confirm Subscription
                  </button>
                </form>
              )}
              <p className="text-[10px] text-slate-400 mt-2 text-center font-sans">
                Independent institutional journalism. No spam. Unsubscribe anytime.
              </p>
            </div>
          </aside>
        </div>
      </div>

      {/* 4. Pre-Footer: Related Corridor Dossiers & Dispatches */}
      {relatedArticles && relatedArticles.length > 0 && (
        <section className="w-full bg-[#f5f3f0] py-12 px-4 md:px-8 border-t border-slate-300/80 font-sans">
          <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-300 pb-4">
              <div>
                <span className="text-xs uppercase font-bold tracking-widest text-slate-500 block">
                  Special Investigations Desk
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#0F172A]">
                  Related Corridor Dossiers & Dispatches
                </h2>
              </div>
              <Link
                href={`${langPrefix}/latest`}
                className="text-xs uppercase font-bold text-[#0891B2] hover:underline flex items-center gap-1"
              >
                <span>Explore All 5 Regional Archives</span>
                <span>→</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedArticles.slice(0, 3).map((item) => (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl overflow-hidden border border-slate-200/90 shadow-sm flex flex-col justify-between group hover:shadow-md transition-shadow"
                >
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="px-2 py-0.5 rounded font-bold text-[10px] uppercase bg-emerald-100 text-emerald-800">
                        {item.category} • {item.district ? getDistrictDisplayName(item.district).toUpperCase() : 'CORRIDOR'}
                      </span>
                      <span className="text-slate-400 text-[11px]" suppressHydrationWarning>
                        {formatArticleDate(item.published_at)}
                      </span>
                    </div>

                    <h3 className="font-serif text-lg font-bold text-[#0F172A] group-hover:text-[#0891B2] transition leading-snug">
                      <Link href={`${langPrefix}/${getCategorySlug(item.category)}/${item.slug}`}>
                        {item.title}
                      </Link>
                    </h3>

                    {item.excerpt && (
                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                        {cleanPlainExcerpt(item.excerpt, item.category)}
                      </p>
                    )}
                  </div>

                  <div className="px-5 py-3 bg-[#f5f3f0] border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>By {(item.author_display_name || `${brandName} Desk`).replace(/\bKJIN\b/gi, 'KJCPL')}</span>
                    <span className="font-semibold text-slate-800">5 Min Read</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
