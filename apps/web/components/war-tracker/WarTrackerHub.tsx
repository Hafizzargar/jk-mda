'use client';

import { useState, useEffect } from 'react';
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

  // Read URL query parameter on mount if present
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const th = params.get('theater');
      if (th === 'iran' || th === 'ukraine') {
        setTheater(th);
      }
    }
  }, []);

  const switchTheater = (newTheater: 'ukraine' | 'iran') => {
    setTheater(newTheater);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('theater', newTheater);
      window.history.replaceState({}, '', url.toString());
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Global Theater Switcher Header Banner */}
      <div className="bg-slate-900 border-b border-slate-800 px-4 py-2 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Global Conflict Theaters:
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => switchTheater('ukraine')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-2 ${
                theater === 'ukraine'
                  ? 'bg-cyan-500 text-slate-950 shadow-md font-extrabold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              <span>🇷🇺 🇺🇦</span>
              <span>Russia–Ukraine War (2022–2026)</span>
            </button>

            <button
              type="button"
              onClick={() => switchTheater('iran')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-2 ${
                theater === 'iran'
                  ? 'bg-rose-600 text-white shadow-md font-extrabold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              <span>🇮🇷 🇺🇸 🇮🇱</span>
              <span>Iran–US–Israel Conflict (2024–2026)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Render Selected Theater Map */}
      <div className="flex-1">
        {theater === 'ukraine' ? (
          <UkraineWarTracker lang={lang} brandName={brandName} />
        ) : (
          <IranConflictTracker lang={lang} brandName={brandName} />
        )}
      </div>
    </div>
  );
}
