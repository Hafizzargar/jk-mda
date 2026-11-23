'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { UkraineWarTracker } from './UkraineWarTracker';
import { IranConflictTracker } from './IranConflictTracker';

interface WarTrackerHubProps {
  lang?: string;
  brandName?: string;
  initialTheater?: 'ukraine' | 'iran';
}

export function WarTrackerHub({
  lang = 'en',
  brandName = 'KJCPL Information Network',
  initialTheater = 'ukraine',
}: WarTrackerHubProps) {
  const [theater, setTheater] = useState<'ukraine' | 'iran'>(initialTheater);

  // Sync state with URL search params on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const th = params.get('theater');
      if (th === 'iran' || th === 'ukraine') {
        setTheater(th);
      }
    }
  }, []);

  // Listen to browser Back/Forward history buttons
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const th = params.get('theater');
      if (th === 'iran' || th === 'ukraine') {
        setTheater(th);
      } else {
        setTheater('ukraine');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Switch theater and seamlessly update browser URL
  const switchTheater = (newTheater: 'ukraine' | 'iran') => {
    setTheater(newTheater);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('theater', newTheater);
      window.history.pushState({}, '', url.toString());
    }
  };

  return (
    <div className="h-screen max-h-screen overflow-hidden flex flex-col font-sans bg-[#f4f7fb] text-slate-800">
      {/* SINGLE UNIFIED MASTER HEADER BAR (Zero duplicate headers!) */}
      <header className="h-[50px] shrink-0 border-b border-slate-200/90 bg-white px-3 sm:px-6 flex items-center justify-between gap-4 z-40 text-slate-900 shadow-xs">
        {/* Left: Brand Pill & Title */}
        <div className="flex items-center gap-3">
          <Link
            href={`/${lang}/international`}
            className="text-xs font-bold transition flex items-center gap-1.5 shrink-0 text-slate-500 hover:text-blue-600"
          >
            <span>← International Desk</span>
          </Link>

          <span className="text-slate-300">|</span>

          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border bg-rose-50 text-rose-600 border-rose-200">
              {theater === 'ukraine' ? 'STRATEGIC MONITOR' : 'MIDDLE EAST RADAR'}
            </span>

            <h1 className="text-xs sm:text-sm md:text-base font-bold tracking-tight truncate max-w-[240px] sm:max-w-md">
              {theater === 'ukraine'
                ? 'Russia–Ukraine War: Conflict & Territory Tracker'
                : 'Iran–US–Israel Conflict: Key Strikes Map'}
            </h1>
          </div>
        </div>

        {/* Center/Right: Theater Navigation Switcher */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="p-1 rounded-xl flex items-center gap-1 text-xs font-bold border bg-slate-100 border-slate-200/80">
            <button
              type="button"
              onClick={() => switchTheater('ukraine')}
              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${
                theater === 'ukraine'
                  ? 'bg-blue-600 text-white shadow-xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>🇷🇺 🇺🇦</span>
              <span className="hidden sm:inline">Russia–Ukraine War</span>
              <span className="sm:hidden">Ukraine</span>
            </button>

            <button
              type="button"
              onClick={() => switchTheater('iran')}
              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${
                theater === 'iran'
                  ? 'bg-rose-600 text-white shadow-xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>🇮🇷 🇺🇸 🇮🇱</span>
              <span className="hidden sm:inline">Iran–US–Israel</span>
              <span className="sm:hidden">Iran</span>
            </button>
          </div>

          {/* Quick Metrics & Auto-Sync Badge */}
          <div
            className={`hidden md:flex items-center gap-2 px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${
              theater === 'ukraine'
                ? 'bg-blue-50 border-blue-200/70 text-blue-700'
                : 'bg-rose-50 border-rose-200/70 text-rose-700'
            }`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>{theater === 'ukraine' ? 'Live Telemetry' : 'Live Radar'}</span>
          </div>
        </div>
      </header>

      {/* BODY: Full height, zero-scroll container */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        {theater === 'ukraine' ? (
          <UkraineWarTracker lang={lang} brandName={brandName} hideHeader={true} />
        ) : (
          <IranConflictTracker lang={lang} brandName={brandName} hideHeader={true} />
        )}
      </div>
    </div>
  );
}
