'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { WarTrackerWrittenSummary } from './WarTrackerWrittenSummary';
import { THEATER_PRESETS, type TheaterCameraPreset } from '@/lib/map/global-crisis-data';

const GlobalCrisisMap = dynamic(
  () => import('./GlobalCrisisMap').then((mod) => mod.GlobalCrisisMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 min-h-[600px] flex items-center justify-center bg-slate-900 text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Initializing Live Conflict Map...
          </span>
        </div>
      </div>
    ),
  }
);

interface WarTrackerHubProps {
  lang?: string;
  brandName?: string;
  initialTheater?: 'world' | 'americas' | 'ukraine' | 'iran' | 'middle-east' | 'red-sea' | 'asia-pacific';
}

export function WarTrackerHub({
  lang = 'en',
  brandName = 'KJCPL Information Network',
  initialTheater = 'world',
}: WarTrackerHubProps) {
  // Normalize initial theater to preset id
  const normalizeTheater = (th?: string): string => {
    if (th === 'iran') return 'middle-east';
    if (th === 'americas' || th === 'usa') return 'americas';
    if (th === 'south-asia' || th === 'india' || th === 'pakistan' || th === 'afghanistan') return 'south-asia';
    if (th === 'caucasus' || th === 'armenia' || th === 'azerbaijan') return 'caucasus';
    if (th === 'africa' || th === 'sudan' || th === 'congo' || th === 'drc') return 'africa';
    if (th === 'ukraine' || th === 'middle-east' || th === 'red-sea' || th === 'asia-pacific') {
      return th;
    }
    return 'world';
  };

  const [activePreset, setActivePreset] = useState<string>(() => normalizeTheater(initialTheater));

  // Sync state with URL search params on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const th = params.get('theater');
      if (th) {
        setActivePreset(normalizeTheater(th));
      }
    }
  }, []);

  // Listen to browser Back/Forward history navigation
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const th = params.get('theater');
      setActivePreset(normalizeTheater(th || undefined));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Switch theater preset and seamlessly update browser URL without reload
  const handleSelectPreset = useCallback((presetId: string) => {
    setActivePreset(presetId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const urlParam = presetId === 'middle-east' ? 'iran' : presetId;
      url.searchParams.set('theater', urlParam);
      window.history.pushState({}, '', url.toString());
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col font-sans bg-[#f4f7fb] text-slate-800">
      {/* SINGLE UNIFIED MASTER HEADER BAR */}
      <header className="min-h-[50px] shrink-0 border-b border-slate-200/90 bg-white px-2.5 sm:px-6 py-1.5 sm:py-0 flex items-center justify-between gap-2 sm:gap-4 z-40 text-slate-900 shadow-xs">
        {/* Left: Brand Link & Title */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <Link
            href={`/${lang}/international`}
            className="text-xs font-bold transition flex items-center gap-1 shrink-0 text-slate-500 hover:text-blue-600"
          >
            <span className="hidden sm:inline">← International Desk</span>
            <span className="sm:hidden">← Desk</span>
          </Link>

          <span className="text-slate-300">|</span>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden xs:inline-block px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider border bg-rose-50 text-rose-600 border-rose-200 shrink-0">
              ONE MAP • ALL WARS
            </span>

            <h1 className="text-xs sm:text-sm md:text-base font-bold tracking-tight whitespace-nowrap">
              Global Crisis Monitor
            </h1>
          </div>
        </div>

        {/* Center/Right: Quick Camera Navigation Presets on the Single Map */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <div className="p-0.5 sm:p-1 rounded-xl flex items-center gap-0.5 sm:gap-1 text-xs font-bold border bg-slate-100 border-slate-200/80 overflow-x-auto max-w-[55vw] sm:max-w-none no-scrollbar">
            {THEATER_PRESETS.map((preset: TheaterCameraPreset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg transition flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-rose-600 text-white shadow-xs font-extrabold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                  title={`${preset.name}: ${preset.description}`}
                >
                  <span>{preset.flag}</span>
                  <span className="whitespace-nowrap">{preset.shortName}</span>
                </button>
              );
            })}
          </div>

          {/* Curated Dispatches Status Badge */}
          <div className="hidden 2xl:flex items-center gap-2 px-2.5 py-1 rounded-xl text-xs font-mono font-bold border bg-slate-50 border-slate-200/70 text-slate-700 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Curated Crisis Dispatches</span>
          </div>
        </div>
      </header>

      {/* BODY: Full Viewport Continuous MapLibre GL Tile Map */}
      <div className="h-[calc(100dvh-50px)] min-h-[550px] w-full overflow-hidden relative shrink-0">
        <GlobalCrisisMap
          lang={lang}
          brandName={brandName}
          hideHeader={true}
          selectedPreset={activePreset}
          onPresetChange={handleSelectPreset}
        />
      </div>

      {/* SERVER-RENDERED WRITTEN DAILY SITUATIONAL REPORT (For Googlebot SSR indexing & comprehensive user reading) */}
      <WarTrackerWrittenSummary lang={lang} brandName={brandName} />
    </div>
  );
}
