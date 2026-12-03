'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { SITE_SHORT_NAME } from '@/lib/config';
import { REGIONAL_DIVISIONS } from '@/lib/taxonomy';
import { type TemplateTheme } from '@/lib/templates';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_NAVBAR_SETTINGS,
  sanitizeNavbarSettings,
  type NavbarSettings,
  type NavbarBrandConfig,
  BASE_TERRITORIAL_CORRIDORS,
  getDailyRotatedCorridors,
} from '@/lib/navbar';
import { WarConflictTickerSlider } from '@/components/templates/WarConflictTickerSlider';
import type { ExternalNewsItem } from '@/lib/external-news';

interface SiteNavbarProps {
  lang?: string;
  theme?: TemplateTheme;
  activeCategory?: string;
  activeDistrict?: string;
  activeRegion?: string;
  navbarSettings?: NavbarSettings;
  tickerItems?: ExternalNewsItem[];
  hideTicker?: boolean;
  [key: string]: any;
}

export function SiteNavbar({
  lang = 'en',
  theme,
  activeCategory,
  activeRegion,
  navbarSettings,
  tickerItems,
  hideTicker = false,
}: SiteNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchQuery, setMobileSearchQuery] = useState('');
  const [mounted, setMounted] = useState(false);
  const [loadingRegion, setLoadingRegion] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isNavHidden, setIsNavHidden] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Smooth scroll listener: compact navbar on initial scroll, auto-hide on scroll down, reveal on scroll up
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const scrollY = Math.max(0, window.scrollY || document.documentElement.scrollTop);
          setIsScrolled(scrollY > 35);

          if (scrollY <= 80) {
            setIsNavHidden(false);
            lastScrollYRef.current = scrollY;
          } else if (scrollY > lastScrollYRef.current + 10) {
            setIsNavHidden(true);
            lastScrollYRef.current = scrollY;
          } else if (scrollY < lastScrollYRef.current - 10) {
            setIsNavHidden(false);
            lastScrollYRef.current = scrollY;
          }

          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Lock body scroll when mobile menu is active for smooth drawer feel & close on Escape
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleMobileSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mobileSearchQuery.trim()) return;
    setMobileMenuOpen(false);
    router.push(`${langPrefix}/search?q=${encodeURIComponent(mobileSearchQuery.trim())}`);
  };

  // Initialize with passed settings or default
  const [navSettings, setNavSettings] = useState<NavbarSettings>(() =>
    sanitizeNavbarSettings(navbarSettings || DEFAULT_NAVBAR_SETTINGS)
  );

  // Sync if prop updates
  useEffect(() => {
    if (navbarSettings) {
      setNavSettings(sanitizeNavbarSettings(navbarSettings));
    } else {
      let isMounted = true;
      async function fetchSettings() {
        try {
          const { data } = await supabase
            .from('site_settings')
            .select('value')
            .eq('key', 'navbar_settings')
            .maybeSingle();

          if (isMounted && data?.value) {
            setNavSettings(sanitizeNavbarSettings(data.value));
          }
        } catch {
          // Fall back gracefully
        }
      }
      fetchSettings();
      return () => {
        isMounted = false;
      };
    }
  }, [navbarSettings]);

  // Cache brand settings in localStorage and window for instantaneous loader display
  useEffect(() => {
    if (navSettings?.brand && typeof window !== 'undefined') {
      try {
        localStorage.setItem('kjin_brand_config', JSON.stringify(navSettings.brand));
        (window as unknown as { __KJIN_BRAND__?: NavbarBrandConfig }).__KJIN_BRAND__ = navSettings.brand;
      } catch {
        // ignore storage errors
      }
    }
  }, [navSettings?.brand]);

  const langPrefix = '/en';
  const currentDate = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Close mobile menu & clear corridor loading on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    setLoadingRegion(null);
  }, [pathname]);

  const handlePillClick = (targetId: string, isAlreadyActive: boolean) => {
    if (!isAlreadyActive) {
      setLoadingRegion(targetId);
    }
  };

  // Territorial Corridors Horizontal Scroll Indicator & Helpers
  const corridorsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollCorridorsLeft, setCanScrollCorridorsLeft] = useState(false);
  const [canScrollCorridorsRight, setCanScrollCorridorsRight] = useState(true);

  const checkCorridorsScroll = useCallback(() => {
    const el = corridorsScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollCorridorsLeft(scrollLeft > 4);
    setCanScrollCorridorsRight(scrollLeft + clientWidth < scrollWidth - 6);
  }, []);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      checkCorridorsScroll();
    });
    const el = corridorsScrollRef.current;
    if (!el) return () => cancelAnimationFrame(frameId);
    const onScroll = () => {
      requestAnimationFrame(checkCorridorsScroll);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', checkCorridorsScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frameId);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', checkCorridorsScroll);
    };
  }, [checkCorridorsScroll, mounted]);

  const scrollCorridors = (direction: 'left' | 'right') => {
    const el = corridorsScrollRef.current;
    if (!el) return;
    const offset = direction === 'left' ? -180 : 180;
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const isDark = theme?.isDark ?? false;
  const corridors = (navSettings.actions.daily_corridor_rotation ?? true)
    ? getDailyRotatedCorridors(BASE_TERRITORIAL_CORRIDORS)
    : BASE_TERRITORIAL_CORRIDORS;

  // Background and border tokens
  const navBg = theme?.headerBgClass || (isDark ? 'bg-slate-950/95' : 'bg-white/95');
  const navBorder = theme?.headerBorderClass || (isDark ? 'border-b border-slate-800' : 'border-b border-slate-200');
  const textPrimary = theme?.textPrimaryClass || (isDark ? 'text-white' : 'text-slate-900');
  const textMuted = theme?.textMutedClass || (isDark ? 'text-slate-400' : 'text-slate-500');
  const accentText = theme?.accentTextClass || (isDark ? 'text-cyan-400' : 'text-blue-700');
  const subtleBg = theme?.subtleBgClass || (isDark ? 'bg-slate-900' : 'bg-slate-100');

  const visibleNavItems = navSettings.nav_items.filter((item) => item.enabled);
  const logoSrc = logoFailed
    ? '/kjcpl-emblem.png'
    : navSettings.brand.logo_url?.trim() || '/kjcpl-emblem.png';

  const getNavItemHref = (item: { id: string; slug: string }) => {
    if (item.slug === 'india' || item.id === 'national') return `${langPrefix}/india`;
    if (item.slug === 'international' || item.id === 'international') return `${langPrefix}/international`;
    return `${langPrefix}/category/${item.slug}`;
  };

  const isNavItemActive = (item: { id: string; slug: string }) => {
    if (activeCategory === item.id || activeCategory === item.slug) return true;
    if (
      (item.slug === 'india' || item.id === 'national') &&
      (pathname === `${langPrefix}/india` || pathname.startsWith(`${langPrefix}/india/`))
    ) {
      return true;
    }
    if (
      (item.slug === 'international' || item.id === 'international') &&
      (pathname === `${langPrefix}/international` || pathname.startsWith(`${langPrefix}/international/`))
    ) {
      return true;
    }
    return false;
  };

  return (
    <header
      className={`w-full sticky top-0 z-50 transition-all duration-300 ${
        isNavHidden && !mobileMenuOpen
          ? '-translate-y-full pointer-events-none'
          : 'translate-y-0'
      } ${
        isScrolled
          ? isDark
            ? 'shadow-md bg-slate-950/95 border-b border-slate-800 backdrop-blur-md'
            : 'shadow-md bg-[#fbf9f4]/95 border-b border-stone-300/80 backdrop-blur-md'
          : `${navBg} ${navBorder}`
      }`}
    >
      {/* Top loader bar when user clicks Chenab, Jammu, or any regional bureau */}
      {loadingRegion && (
        <div className="absolute top-0 inset-x-0 h-[2.5px] bg-amber-100 z-50 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-amber-500 via-red-600 to-amber-500 w-full animate-pulse" />
        </div>
      )}
      {/* 1. Slim Top Utility Strip */}
      {navSettings.top_strip.enabled && (
        <div className={`w-full border-b border-stone-200/80 transition-all duration-300 overflow-hidden ${
          isScrolled ? 'max-h-0 opacity-0 py-0 border-b-0 pointer-events-none' : 'max-h-12 opacity-100'
        }`}>
          <div className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-4 md:px-8 py-1 sm:py-1.5 flex items-center justify-between text-[9px] sm:text-[10.5px] uppercase tracking-wider text-stone-600 font-medium overflow-hidden gap-1.5 sm:gap-2">
            {/* Left: Dateline & Hijri/Calendar */}
            <div className="flex items-center space-x-1 sm:space-x-2 min-w-0 truncate">
              <span className="font-semibold text-stone-800 truncate" suppressHydrationWarning>{currentDate}</span>
              <span className="text-stone-300 hidden xs:inline">|</span>
              <span className="text-stone-500 font-serif lowercase italic text-[9px] sm:text-[10.5px] truncate hidden xs:inline">16 Jumada al-awwal 1448</span>
            </div>

            {/* Right: Verified Wire Badge */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <div className="flex items-center space-x-1 bg-emerald-50 text-emerald-800 px-1.5 sm:px-2 py-0.5 rounded-full border border-emerald-200 text-[8px] sm:text-[9.5px] font-semibold whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                <span>VERIFIED WIRE</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Master Heraldic Masthead */}
      <div className={`w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-4 md:px-8 flex items-center justify-between gap-2 sm:gap-3 transition-all duration-300 ${
        isScrolled ? 'py-1.5 sm:py-2' : 'py-2.5 sm:py-3.5'
      }`}>
        {/* Brand Crest & Name */}
        <div className="flex items-center space-x-2 sm:space-x-3 flex-1 min-w-0">
          <Link href={langPrefix} className="flex items-center space-x-2 sm:space-x-3 group transition-all min-w-0">
            {(navSettings.brand.show_logo_image ?? true) && (
              <div className={`relative rounded-full p-0.5 bg-gradient-to-tr from-amber-600 via-amber-200 to-amber-700 shadow-sm flex items-center justify-center shrink-0 group-hover:scale-105 transition-all duration-300 ${
                isScrolled ? 'w-7 h-7 sm:w-9 sm:h-9' : 'w-9 h-9 sm:w-11 sm:h-11'
              }`}>
                <div className="w-full h-full bg-white rounded-full flex items-center justify-center p-0.5 border border-amber-300/40 relative overflow-hidden shadow-inner">
                  <Image
                    src={logoSrc}
                    alt={navSettings.brand.name || 'KJCPL'}
                    width={44}
                    height={44}
                    unoptimized={logoSrc !== '/kjcpl-emblem.png'}
                    priority
                    onError={() => setLogoFailed(true)}
                    className="w-full h-full object-contain rounded-full"
                    sizes="44px"
                  />
                </div>
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline space-x-1 sm:space-x-1.5">
                <h1 className={`font-masthead font-black text-stone-900 tracking-tight leading-none truncate transition-all duration-300 ${
                  isScrolled ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                }`}>
                  {navSettings.brand.name || 'KJCPL'}
                </h1>
                {(navSettings.brand.show_est_badge ?? true) && (
                  <span className="text-[8px] sm:text-[9px] font-serif font-bold text-amber-800 tracking-widest uppercase bg-amber-100/70 px-1 py-0.5 rounded shrink-0">
                    {navSettings.brand.est_badge_text || 'EST. 1948'}
                  </span>
                )}
              </div>
              {(navSettings.brand.show_tagline ?? true) && Boolean(navSettings.brand.tagline?.trim()) && (
                <p className={`text-[8.5px] sm:text-[9.5px] font-serif italic text-stone-600 leading-tight tracking-wide mt-0.5 truncate transition-all duration-200 ${
                  isScrolled ? 'hidden sm:block' : 'block'
                }`}>
                  {navSettings.brand.tagline}
                </p>
              )}
            </div>
          </Link>
        </div>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-2 text-xs font-bold uppercase tracking-wider">
          {visibleNavItems.map((item) => {
            const isActive = isNavItemActive(item);
            return (
              <Link
                key={item.id}
                href={getNavItemHref(item)}
                className={`px-2.5 py-1.5 rounded-lg transition-colors duration-150 ${
                  isActive
                    ? `${accentText} font-extrabold ${subtleBg}`
                    : `${textMuted} hover:${textPrimary} hover:${subtleBg}`
                }`}
              >
                {item.label}
              </Link>
            );
          })}



          {/* War Conflict Tracker Radar Link */}
          <Link
            href={`${langPrefix}/war-tracker`}
            className={`px-3 py-1.5 rounded-full transition-all duration-150 flex items-center gap-1.5 border text-xs font-bold uppercase tracking-wider ${
              pathname?.includes('/war-tracker')
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200/90'
            }`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600" />
            </span>
            <span>WAR TRACKER</span>
          </Link>

          {/* Map Overview Link */}
          <Link
            href={`${langPrefix}/map`}
            className={`px-2.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              pathname?.includes('/map')
                ? `${accentText} font-extrabold ${subtleBg}`
                : `${textMuted} hover:${textPrimary} hover:${subtleBg}`
            }`}
          >
            <span>🗺️</span>
            <span>Map</span>
          </Link>

          {/* Latest Wire Pill */}
          {navSettings.actions.show_latest_wire_badge && (
            <Link
              href={`${langPrefix}/latest`}
              className={`ml-1 px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 border transition ${
                isDark
                  ? 'border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20'
                  : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
              <span>{navSettings.actions.latest_wire_label}</span>
            </Link>
          )}
        </nav>

        {/* Mobile Actions: Search & Hamburger Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 md:hidden">
          <Link
            href={`${langPrefix}/search`}
            className={`p-1.5 sm:p-2 rounded-xl border transition-all duration-150 ${
              isDark
                ? 'border-slate-800 text-slate-200 hover:bg-slate-900 bg-slate-900/60'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100 bg-slate-50/80 shadow-xs'
            }`}
            aria-label="Search dispatches"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className={`p-1.5 sm:p-2 rounded-xl border transition-all duration-150 active:scale-95 ${
              isDark
                ? 'border-slate-800 text-slate-200 hover:bg-slate-900 bg-slate-900/60'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100 bg-slate-50/80 shadow-xs'
            }`}
            aria-label="Toggle navigation menu"
          >
            <svg className="w-4.5 h-4.5 sm:w-5 sm:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* 2b. Five Territorial Corridor Filter Navigation Bar (Daily +1 Shift Rotation) */}
      <nav
        aria-label="Regional Corridors"
        className={`w-full border-t border-stone-200/80 bg-stone-100/90 backdrop-blur-sm select-none transition-all duration-300 ${
          isScrolled ? 'py-1' : 'py-1.5'
        }`}
      >
        <div className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-4 md:px-8 flex items-center justify-between gap-3">
          {/* Scrollable pill container wrapped in relative flex with interactive chevron buttons */}
          <div className="relative flex items-center min-w-0 flex-1">
            {/* Left Scroll Indicator Arrow */}
            {canScrollCorridorsLeft && (
              <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center pr-2 bg-gradient-to-r from-stone-100 via-stone-100/90 to-transparent">
                <button
                  type="button"
                  onClick={() => scrollCorridors('left')}
                  aria-label="Scroll regional bureaus left"
                  title="Previous bureaus"
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white border border-stone-300 shadow-xs text-stone-700 hover:text-stone-900 hover:bg-stone-50 flex items-center justify-center transition cursor-pointer"
                >
                  <svg className="w-3 h-3 text-stone-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              </div>
            )}

            {/* Scrollable Bureaus Pills */}
            <div
              ref={corridorsScrollRef}
              onScroll={checkCorridorsScroll}
              className={`flex items-center space-x-2 text-[11px] font-semibold tracking-wide whitespace-nowrap overflow-x-auto no-scrollbar min-w-0 scroll-smooth w-full transition-all duration-200 ${
                isScrolled ? 'py-0' : 'py-0.5'
              }`}
            >
              <Link
                href={langPrefix}
                onClick={() => handlePillClick('all', !activeRegion)}
                className={`shrink-0 px-2.5 py-1 rounded-full shadow-xs flex items-center space-x-1.5 transition-all ${
                  !activeRegion
                    ? 'bg-stone-900 text-stone-100 ring-2 ring-stone-900/20'
                    : loadingRegion === 'all'
                    ? 'bg-stone-100 border border-stone-400 text-stone-900 ring-2 ring-stone-400/40'
                    : 'bg-white border border-stone-300 text-stone-700 hover:bg-stone-50'
                }`}
              >
                {loadingRegion === 'all' ? (
                  <svg className="w-3 h-3 animate-spin text-stone-800 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
                )}
                <span>ALL BUREAUS</span>
                {loadingRegion === 'all' && (
                  <span className="text-[9px] font-mono opacity-75 animate-pulse">loading...</span>
                )}
              </Link>
              {corridors.map((c) => {
                const isActive = activeRegion === c.id || activeRegion === c.slug;
                const isLoading = loadingRegion === c.id || loadingRegion === c.slug;
                return (
                  <Link
                    key={c.id}
                    href={`${langPrefix}/region/${c.slug}`}
                    onClick={() => handlePillClick(c.id, isActive)}
                    className={`shrink-0 px-2.5 py-1 rounded-full border transition-all flex items-center space-x-1.5 ${
                      isLoading
                        ? 'bg-amber-100/90 border-amber-500 text-amber-950 font-bold ring-2 ring-amber-400/30'
                        : isActive
                        ? c.activeClass
                        : c.idleClass
                    }`}
                  >
                    {isLoading ? (
                      <svg className="w-3 h-3 animate-spin text-amber-700 shrink-0" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${c.dotColor} shrink-0`}></span>
                    )}
                    <span>{c.name}</span>
                    {isLoading && (
                      <span className="text-[9px] font-mono font-medium opacity-85 animate-pulse">loading...</span>
                    )}
                  </Link>
                );
              })}
            </div>

            {/* Right Scroll Indicator Arrow (Guides reader that more bureaus exist) */}
            {canScrollCorridorsRight && (
              <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center pl-3 bg-gradient-to-l from-stone-100 via-stone-100/95 to-transparent">
                <button
                  type="button"
                  onClick={() => scrollCorridors('right')}
                  aria-label="Scroll more regional bureaus"
                  title="More regional bureaus"
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white border border-stone-300 shadow-xs text-stone-700 hover:text-stone-900 hover:bg-stone-50 flex items-center justify-center transition cursor-pointer group"
                >
                  <svg className="w-3 h-3 text-stone-700 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          {/* Right Status / Telemetry Link on Desktop to Balance Large Screens */}
          <div className="hidden lg:flex items-center gap-3 text-[11px] font-mono text-stone-500 shrink-0">
            <span className="flex items-center gap-1.5 text-stone-600 font-sans font-medium text-[11px]">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>5 Territorial Corridors Active</span>
            </span>
            <span className="text-stone-300">|</span>
            <span className="text-stone-500 font-sans font-medium text-[11px]">
              22 Districts Live
            </span>
          </div>
        </div>
      </nav>

      {/* 2c. Top Stories Wire Ticker (Displays across all pages and sub-pages at all scroll depths) */}
      {!hideTicker && (
        <div className="w-full border-t border-slate-800/80">
          <WarConflictTickerSlider items={tickerItems} langPrefix={langPrefix} />
        </div>
      )}
      {/* 3. Mobile Navigation Side Drawer (Portaled to body to escape sticky header transform/backdrop containing block) */}
      {mounted &&
        createPortal(
          <div
            className={`fixed inset-0 z-[9999] md:hidden transition-all duration-300 ${
              mobileMenuOpen ? 'pointer-events-auto visible' : 'pointer-events-none invisible'
            }`}
            aria-hidden={!mobileMenuOpen}
          >
            {/* Backdrop (Remaining area): Clicking anywhere outside closes the drawer */}
            <div
              className={`fixed inset-0 bg-stone-950/60 backdrop-blur-xs transition-opacity duration-300 ${
                mobileMenuOpen ? 'opacity-100' : 'opacity-0'
              }`}
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation overlay"
            />

            {/* Side Drawer: 80% screen width, 100% height */}
            <div
              role="dialog"
              aria-label="Site Navigation Directory"
              className={`fixed top-0 bottom-0 left-0 w-[80vw] sm:w-[70%] max-w-[340px] h-full h-dvh bg-[#FAF8F5] text-stone-900 shadow-2xl flex flex-col border-r border-stone-200 z-10 transition-transform duration-300 ease-out font-sans ${
                mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
              }`}
            >
              {/* Drawer Header with Brand Crest & Close Button */}
              <div className="px-3.5 py-3 border-b border-stone-200 bg-white/90 backdrop-blur-md flex items-center justify-between shrink-0">
                <Link
                  href={langPrefix}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center space-x-2 min-w-0"
                >
                  {(navSettings.brand.show_logo_image ?? true) && (
                    <div className="w-8 h-8 rounded-full p-0.5 bg-gradient-to-tr from-amber-600 via-amber-200 to-amber-700 shadow-xs shrink-0 overflow-hidden">
                      <div className="w-full h-full bg-white rounded-full flex items-center justify-center p-0.5 overflow-hidden">
                        <Image
                          src={logoSrc}
                          alt={navSettings.brand.name || 'KJCPL'}
                          width={32}
                          height={32}
                          unoptimized={logoSrc !== '/kjcpl-emblem.png'}
                          className="w-full h-full object-contain rounded-full"
                        />
                      </div>
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-baseline space-x-1">
                      <span className="font-masthead font-black text-stone-900 text-sm tracking-tight truncate">
                        {navSettings.brand.name || 'KJCPL'}
                      </span>
                      <span className="text-[7.5px] font-serif font-bold text-amber-800 uppercase bg-amber-100 px-1 py-0.2 rounded">
                        TRUTH
                      </span>
                    </div>
                    <p className="text-[8px] font-serif italic text-stone-500 truncate leading-none mt-0.5">
                      One Network, Five Regions
                    </p>
                  </div>
                </Link>

                {/* Prominent Close Button */}
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900 flex items-center justify-center text-sm font-bold transition active:scale-95 cursor-pointer shadow-xs border border-stone-200"
                  aria-label="Close menu"
                >
                  ✕
                </button>
              </div>

              {/* Drawer Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3.5 overscroll-contain">
                {/* 1. Integrated Search Bar */}
                <form onSubmit={handleMobileSearch} className="relative">
                  <input
                    type="search"
                    value={mobileSearchQuery}
                    onChange={(e) => setMobileSearchQuery(e.target.value)}
                    placeholder="Search dispatches, archives..."
                    className="w-full bg-white text-stone-900 pl-8.5 pr-16 py-2 rounded-xl border border-stone-300 text-xs font-sans placeholder-stone-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500/50 shadow-xs"
                  />
                  <svg
                    className="w-4 h-4 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <button
                    type="submit"
                    className="absolute right-1 top-1/2 -translate-y-1/2 px-2 py-1 bg-stone-900 text-white text-[9px] font-bold uppercase tracking-wider rounded-lg hover:bg-stone-800 transition shadow-xs cursor-pointer"
                  >
                    Search
                  </button>
                </form>

                {/* 2. Editorial Actions (Field Wire, War Tracker, J&K Map) */}
                <div className="grid grid-cols-1 gap-1.5 font-serif">
                  {navSettings.actions.show_latest_wire_badge && (
                    <Link
                      href={`${langPrefix}/latest`}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center justify-between py-2 px-3 rounded-xl bg-stone-900 text-white font-bold text-xs shadow-xs border border-stone-900 hover:opacity-95 transition"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                        <span className="uppercase tracking-wider text-[11px]">Field Wire</span>
                      </div>
                      <span className="text-[10px] font-mono text-stone-400">&rarr;</span>
                    </Link>
                  )}

                  <Link
                    href={`${langPrefix}/war-tracker`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between py-2 px-3 rounded-xl bg-rose-50 text-rose-800 font-bold text-xs shadow-xs border border-rose-200 hover:bg-rose-100 transition"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping shrink-0" />
                      <span className="uppercase tracking-wider text-[11px]">War Tracker</span>
                    </div>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-200 text-rose-900">LIVE</span>
                  </Link>

                  <Link
                    href={`${langPrefix}/map`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between py-2 px-3 rounded-xl bg-white text-stone-800 font-bold text-xs shadow-xs border border-stone-300 hover:bg-stone-50 transition"
                  >
                    <div className="flex items-center gap-2">
                      <span>🗺️</span>
                      <span className="uppercase tracking-wider text-[11px]">J&amp;K Strategic Map</span>
                    </div>
                    <span className="text-[10px] font-mono text-stone-400">&rarr;</span>
                  </Link>
                </div>

                {/* 3. News Categories (Desks) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-widest font-bold text-stone-600">
                      Editorial Desks
                    </span>
                    <span className="text-[9px] font-mono text-stone-400">
                      {visibleNavItems.length} Desks
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {visibleNavItems.map((item) => {
                      const isActive = isNavItemActive(item);
                      return (
                        <Link
                          key={item.id}
                          href={getNavItemHref(item)}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`p-2 rounded-xl text-xs font-serif font-bold border transition flex items-center justify-between shadow-xs ${
                            isActive
                              ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                              : 'bg-white text-stone-900 border-stone-200 hover:border-stone-400 hover:bg-stone-50'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="text-[9px] font-mono opacity-50 shrink-0 ml-1">&rarr;</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Territorial Regional Divisions */}
                {navSettings.actions.show_regions_dropdown && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-widest font-bold text-stone-600">
                        Regional Bureaus
                      </span>
                      <span className="text-[8.5px] font-mono px-1.5 py-0.2 rounded-full font-bold bg-amber-100 text-amber-900">
                        5 Corridors
                      </span>
                    </div>
                    <div className="space-y-1.5 font-sans">
                      {Object.values(REGIONAL_DIVISIONS).map((reg) => {
                        const icons: Record<string, string> = {
                          'pir-panjal': '🏔️',
                          'chenab-valley': '🌊',
                          'kashmir': '🍁',
                          'jammu': '🏛️',
                          'leh': '❄️',
                        };
                        const icon = icons[reg.id] || '📍';
                        const isActive = activeRegion === reg.id;
                        const districtListPreview = reg.districts
                          .slice(0, 2)
                          .map((d) => d.charAt(0).toUpperCase() + d.slice(1))
                          .join(' • ') + (reg.districts.length > 2 ? ` +${reg.districts.length - 2}` : '');

                        return (
                          <Link
                            key={reg.id}
                            href={`${langPrefix}/region/${reg.id}`}
                            onClick={() => {
                              setMobileMenuOpen(false);
                              handlePillClick(reg.id, isActive);
                            }}
                            className={`flex items-center justify-between p-2 rounded-xl border transition shadow-xs ${
                              isActive
                                ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold'
                                : 'bg-white text-stone-800 border-stone-200 hover:border-stone-300 hover:bg-stone-50'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-base shrink-0">{icon}</span>
                              <div className="min-w-0">
                                <span className="font-serif font-bold text-xs text-stone-900 block truncate">
                                  {reg.name}
                                </span>
                                <span className="text-[9px] text-stone-500 font-sans block truncate">
                                  {districtListPreview}
                                </span>
                              </div>
                            </div>
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-stone-100 text-stone-600 shrink-0 ml-1.5">
                              {reg.districts.length}d
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. Transit & Passes Telemetry Card */}
                <div className="p-2.5 bg-white rounded-xl border border-stone-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base">🏔️</span>
                      <div className="min-w-0">
                        <span className="font-serif font-bold text-xs text-stone-900 block truncate">
                          Passes Telemetry
                        </span>
                        <span className="text-[9px] text-stone-500 font-sans block truncate">
                          Zojila • Banihal • Sinthan
                        </span>
                      </div>
                    </div>
                    <Link
                      href={`${langPrefix}/transit`}
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-[10px] font-bold text-amber-800 hover:underline shrink-0 font-sans"
                    >
                      Status &rarr;
                    </Link>
                  </div>
                </div>

                {/* 6. Institutional Footer */}
                <div className="pt-2 pb-5 border-t border-stone-200 text-center font-serif text-[9px] text-stone-500 space-y-0.5">
                  <p className="font-bold uppercase tracking-wider text-stone-700">
                    {navSettings.brand.name || 'KJCPL'} Institutional Dispatch
                  </p>
                  <p className="text-[8.5px] text-stone-400">
                    Independent Field Press &bull; Certified Standards
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}
