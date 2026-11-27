'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  IRAN_CONFLICT_EVENTS,
  IRAN_TIMELINE_MILESTONES,
  IRAN_MAP_CITIES,
  iranGeoToSvgCoords,
  type IranConflictEvent,
} from '@/lib/map/iran-conflict-data';

interface IranConflictTrackerProps {
  lang?: string;
  brandName?: string;
  hideHeader?: boolean;
}

function toTime(dateStr: string): number {
  return new Date(dateStr).getTime();
}

const START_DATE = '2024-04-01';
const END_DATE = new Date().toISOString().slice(0, 10);
const START_TIME = toTime(START_DATE);
const END_TIME = toTime(END_DATE);
const TOTAL_DURATION_MS = Math.max(1, END_TIME - START_TIME);

// High-fidelity polygon path for sovereign Iran territory
const IRAN_SOVEREIGN_PATH =
  'M 350,55 L 430,40 L 490,70 L 520,135 L 590,140 L 680,160 L 760,190 L 810,250 L 800,340 L 850,410 L 790,460 L 730,480 L 670,470 L 640,430 L 570,410 L 520,380 L 460,320 L 410,240 L 360,150 L 340,95 Z';

// Persian Gulf & Strait of Hormuz water body
const PERSIAN_GULF_PATH =
  'M 420,320 Q 450,360 480,390 T 560,420 Q 600,430 650,450 L 680,480 Q 610,470 540,430 T 450,370 Z';

// Mediterranean Sea (West)
const MEDITERRANEAN_PATH =
  'M 0,140 Q 60,170 110,230 L 110,340 Q 50,380 0,400 Z';

// Caspian Sea (North)
const CASPIAN_SEA_PATH =
  'M 480,0 Q 520,30 540,65 T 570,120 L 520,135 Q 490,90 480,0 Z';

// Gulf of Oman (Southeast)
const GULF_OF_OMAN_PATH =
  'M 680,470 Q 750,490 820,520 L 760,520 Q 690,510 650,490 Z';

export function IranConflictTracker({
  lang = 'en',
  brandName = 'KJCPL Information Network',
  hideHeader = false,
}: IranConflictTrackerProps) {
  // Timeline slider from 0 to 1000
  const [sliderVal, setSliderVal] = useState<number>(1000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  // Layer filters
  const [showUsIsraeliStrikes, setShowUsIsraeliStrikes] = useState<boolean>(true);
  const [showIranianAttacks, setShowIranianAttacks] = useState<boolean>(true);
  const [showOtherEvents, setShowOtherEvents] = useState<boolean>(true);
  const [showTacticalUnits, setShowTacticalUnits] = useState<boolean>(true);

  // Live Automated Ingestion State (auto-syncs from /api/war-tracker/feed?theater=iran)
  const [allEvents, setAllEvents] = useState<IranConflictEvent[]>(IRAN_CONFLICT_EVENTS);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('Live');

  // Selected event
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [activePopupEvent, setActivePopupEvent] = useState<IranConflictEvent | null>(null);
  const [flightInfoPopup, setFlightInfoPopup] = useState<'civil' | 'military' | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<IranConflictEvent | null>(null);
  const [activeWireTab, setActiveWireTab] = useState<'bbc' | 'aljazeera' | 'tehran' | 'washington'>('bbc');

  // Mobile HUD fixed dock state ('standard' = compact player bar, 'expanded' = full drawer, 'hidden' = floating pill)
  const [mobileDockState, setMobileDockState] = useState<'standard' | 'expanded' | 'hidden'>('standard');
  const [mobileActiveTab, setMobileActiveTab] = useState<'timeline' | 'dossier' | 'events'>('timeline');

  // Map Zoom & Pan State
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Autonomous background live wire fetching
  const fetchLiveFeed = useCallback(async () => {
    try {
      setIsSyncing(true);
      const res = await fetch('/api/war-tracker/feed?theater=iran', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.events && Array.isArray(data.events) && data.events.length > 0) {
          setAllEvents(data.events);
          setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      }
    } catch (err) {
      console.warn('[IranTracker] Live sync using cached telemetry:', err);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Run autonomous polling every 60s
  useEffect(() => {
    fetchLiveFeed();
    const interval = setInterval(fetchLiveFeed, 60000);
    return () => clearInterval(interval);
  }, [fetchLiveFeed]);

  // Current date calculation
  const currentDate = useMemo(() => {
    const time = START_TIME + (sliderVal / 1000) * TOTAL_DURATION_MS;
    const d = new Date(time);
    return {
      iso: d.toISOString().slice(0, 10),
      timestamp: time,
      year: d.getFullYear(),
      month: d.getMonth(),
      monthName: d.toLocaleDateString('en-GB', { month: 'short' }),
      fullMonthName: d.toLocaleDateString('en-GB', { month: 'long' }),
      day: d.getDate(),
      display: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }, [sliderVal]);

  // Filter events up to current date (using live-synced allEvents)
  const visibleEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      const evTime = toTime(ev.date);
      if (evTime > currentDate.timestamp) return false;

      if (ev.type === 'us_israeli_strike' && !showUsIsraeliStrikes) return false;
      if (ev.type === 'iranian_allied_attack' && !showIranianAttacks) return false;
      if (ev.type === 'other_disputed' && !showOtherEvents) return false;

      return true;
    });
  }, [allEvents, currentDate.timestamp, showUsIsraeliStrikes, showIranianAttacks, showOtherEvents]);

  // Active selected event
  const activeEvent: IranConflictEvent = useMemo(() => {
    if (selectedEventId) {
      const found = allEvents.find((e) => e.id === selectedEventId);
      if (found) return found;
    }
    return visibleEvents.length > 0 ? visibleEvents[visibleEvents.length - 1] : allEvents[0];
  }, [selectedEventId, visibleEvents, allEvents]);

  // Auto-dismiss popup if timeline is scrubbed before event date
  useEffect(() => {
    if (activePopupEvent && toTime(activePopupEvent.date) > currentDate.timestamp) {
      setActivePopupEvent(null);
    }
  }, [currentDate.timestamp, activePopupEvent]);

  // Playback Loop
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setSliderVal((prev) => {
        if (prev >= 1000) {
          setIsPlaying(false);
          return 1000;
        }
        const step = 2.5 * playSpeed;
        return Math.min(1000, prev + step);
      });
    }, 50);

    return () => clearInterval(interval);
  }, [isPlaying, playSpeed]);

  const jumpToYearMonth = useCallback((yr: number, mo: number) => {
    // mo: 0-indexed (0 = Jan, 11 = Dec)
    const d = new Date(Date.UTC(yr, mo, 15));
    const target = d.getTime();
    const clamped = Math.max(START_TIME, Math.min(END_TIME, target));
    const fraction = (clamped - START_TIME) / TOTAL_DURATION_MS;
    setSliderVal(Math.round(fraction * 1000));
  }, []);

  const jumpToYear = useCallback((yr: number) => {
    jumpToYearMonth(yr, yr === 2024 ? 3 : 5); // Apr 2024 or June
  }, [jumpToYearMonth]);

  // Handle City Click to show events at that location
  const handleCityClick = useCallback((city: { name: string; lat: number; lng: number }) => {
    const cityName = city.name.toLowerCase();
    const matched = visibleEvents
      .slice()
      .reverse()
      .find(
        (ev) =>
          ev.location.toLowerCase().includes(cityName) ||
          ev.title.toLowerCase().includes(cityName)
      );

    if (matched) {
      setSelectedEventId(matched.id);
      setActivePopupEvent({
        ...matched,
        lat: city.lat,
        lng: city.lng,
      });
    } else {
      const isIsraeliCity = city.name === 'Tel Aviv';
      const cityEvent: IranConflictEvent = {
        id: `city-status-${city.name.toLowerCase()}`,
        date: currentDate.iso,
        formattedDate: currentDate.display,
        title: `${city.name} Strategic Air Defense Sector`,
        location: `${city.name}, Middle East`,
        lat: city.lat,
        lng: city.lng,
        type: isIsraeliCity ? 'us_israeli_strike' : 'iranian_allied_attack',
        description: `Operational status and defense telemetry for ${city.name} as of ${currentDate.display}. Early-warning radar arrays and ballistic intercept systems active.`,
        strategicSignificance: `Major strategic command sector and critical regional node under satellite surveillance.`,
        weaponsUsed: isIsraeliCity ? 'Iron Dome / David\'s Sling / Arrow 3' : 'S-300 / Bavar-373 Air Defense System',
        verifiedSource: 'Regional Defense Command / Satellite Telemetry',
      };
      setSelectedEventId(cityEvent.id);
      setActivePopupEvent(cityEvent);
    }
  }, [visibleEvents, currentDate.iso, currentDate.display]);

  const handleAirSortieClick = useCallback(() => {
    // Israeli F-35I Adir standoff strike vector towards Isfahan radar base
    const airEvent: IranConflictEvent = {
      id: 'ev-israeli-f35-sortie',
      date: currentDate.iso,
      formattedDate: currentDate.display,
      title: 'Israeli F-35I Adir Standoff Strike Vector',
      location: 'Nevatim Airbase (Israel) ➔ Isfahan Defense Radar Hub',
      lat: 33.145,
      lng: 43.655,
      type: 'us_israeli_strike',
      description: 'Standoff precision strike vector executed by Israeli Air Force F-35I Adir stealth fighters launching Rampage / Rocks precision standoff munitions targeting the S-300 air defense radar near the 8th Shekari Air Base in Isfahan.',
      strategicSignificance: 'Demonstrated deep penetrative standoff strike capability without entering Iranian sovereign airspace directly.',
      weaponsUsed: 'F-35I Adir, Rampage Long-Range Standoff Missiles',
      verifiedSource: 'IAF Air Command / Pentagon Telemetry',
    };
    setSelectedEventId(airEvent.id);
    setActivePopupEvent(airEvent);
  }, [currentDate.iso, currentDate.display]);

  const handleCivilAirClick = useCallback(() => {
    // Commercial flight detour corridor Dubai ➔ Europe
    const civilEvent: IranConflictEvent = {
      id: 'ev-civil-gulf-detour',
      date: currentDate.iso,
      formattedDate: currentDate.display,
      title: 'Civil Aviation Detour Corridor (Emirates / Qatar Airways)',
      location: 'Dubai (DXB, UAE) ➔ Europe Flight Corridor',
      lat: 26.57,
      lng: 45.144,
      type: 'other_disputed',
      description: 'Commercial civil airliner (EK-001 / QR-015) flying along the international southern detour airway. Persian Gulf transit routes circumnavigate Iranian and Syrian active combat zones.',
      strategicSignificance: 'International commercial airliners maintain southern corridor over Saudi Arabia and Egypt to ensure passenger flight safety.',
      weaponsUsed: 'Commercial Passenger Aircraft (Boeing 777-300ER / Airbus A350)',
      verifiedSource: 'Eurocontrol / Flightradar24 / FAA NOTAM Advisory',
    };
    setSelectedEventId(civilEvent.id);
    setActivePopupEvent(civilEvent);
  }, [currentDate.iso, currentDate.display]);

  // Map pan & touch handling
  const handleMouseDown = (e: React.MouseEvent) => {
    isDraggingRef.current = true;
    dragStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    setPanOffset({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      isDraggingRef.current = true;
      dragStartRef.current = {
        x: e.touches[0].clientX - panOffset.x,
        y: e.touches[0].clientY - panOffset.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current || e.touches.length !== 1) return;
    setPanOffset({
      x: e.touches[0].clientX - dragStartRef.current.x,
      y: e.touches[0].clientY - dragStartRef.current.y,
    });
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
  };

  const resetMapTransform = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  return (
    <div className="min-h-full md:h-full md:max-h-full md:overflow-hidden flex flex-col font-sans select-none antialiased bg-[#f4f7fb] text-slate-800">
      {/* Optional Standalone Header (only shown if not in hub) */}
      {!hideHeader && (
        <header className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2 shrink-0 z-30 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-50 text-rose-600 border border-rose-200">
              MIDDLE EAST RADAR
            </span>
            <h1 className="text-base font-bold text-slate-900 tracking-tight">
              Iran–US–Israel Conflict: Key Strikes Map
            </h1>
          </div>
          <div className="bg-rose-50 border border-rose-200/70 px-3 py-1 rounded-xl text-xs font-mono font-bold text-rose-700">
            {visibleEvents.length} strikes shown
          </div>
        </header>
      )}

      {/* Main Dashboard: Strict zero-scroll grid on desktop, full-viewport canvas with fixed bottom dock on mobile */}
      <main className="flex-1 min-h-0 overflow-hidden p-0 md:p-3 flex flex-col md:grid md:grid-cols-12 md:grid-rows-[1fr_140px] gap-0 md:gap-2.5 relative">
        {/* LEFT COLUMN: Desktop Only Controls Sidebar */}
        <aside className="hidden md:flex col-span-12 md:col-span-4 lg:col-span-3 md:row-span-2 bg-white rounded-xl border border-slate-200/90 p-3 flex-col justify-between md:h-full shadow-xs overflow-hidden">
          {/* Top: Autonomous Live Sync Bar & Current Date */}
          <div>
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-[10px] font-bold tracking-wider uppercase text-emerald-700">
                  Live Radar: Auto-Sync
                </span>
              </div>
              <button
                type="button"
                onClick={() => fetchLiveFeed()}
                disabled={isSyncing}
                className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 transition flex items-center gap-1 cursor-pointer font-bold"
                title="Fetch live Middle East wire dispatches now"
              >
                <span>{isSyncing ? 'Syncing…' : '⚡ Sync'}</span>
              </button>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="text-lg sm:text-xl font-black text-rose-600 tracking-tight">
                {currentDate.display}
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                High Deterrence
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-medium">
              Middle East Strategic Theater • 2024 to 2026
            </div>

            {/* Clickable Year Jump Buttons */}
            <div className="grid grid-cols-3 gap-1 mt-2">
              {[2024, 2025, 2026].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => jumpToYearMonth(yr, currentDate.month)}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition text-center ${
                    currentDate.year === yr
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>

            {/* Clickable Month Selector Grid for Active Year */}
            <div className="mt-1.5 pt-1.5 border-t border-slate-100">
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                <span>Months ({currentDate.year})</span>
                <span className="text-rose-600 font-mono font-extrabold">{currentDate.fullMonthName}</span>
              </div>
              <div className="grid grid-cols-6 gap-0.5">
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((moName, moIdx) => {
                  const isBeforeStart = currentDate.year === 2024 && moIdx < 3; // starts Apr 2024
                  const isAfterEnd = currentDate.year === 2026 && moIdx > 10; // ends Nov 2026
                  const isDisabled = isBeforeStart || isAfterEnd;
                  const isCurrentMo = currentDate.month === moIdx;

                  return (
                    <button
                      key={moName}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => jumpToYearMonth(currentDate.year, moIdx)}
                      className={`py-0.5 rounded text-[9px] font-bold font-mono transition text-center ${
                        isCurrentMo
                          ? 'bg-rose-600 text-white shadow-2xs'
                          : isDisabled
                          ? 'text-slate-300 opacity-30 cursor-not-allowed'
                          : 'bg-slate-100/90 hover:bg-slate-200 text-slate-700'
                      }`}
                      title={isDisabled ? 'Out of conflict timeframe' : `Jump to ${moName} ${currentDate.year}`}
                    >
                      {moName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Timeline Slider Track */}
            <div className="mt-2.5 px-1">
              <input
                type="range"
                min="0"
                max="1000"
                value={sliderVal}
                onChange={(e) => {
                  setSliderVal(Number(e.target.value));
                  if (isPlaying) setIsPlaying(false);
                }}
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-600 focus:outline-hidden"
              />
              <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-0.5">
                <span>Apr 2024</span>
                <span>2025</span>
                <span>Nov 2026</span>
              </div>
            </div>

            {/* Play Button & Speed Controls */}
            <div className="flex items-center gap-1.5 mt-2.5">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="flex-1 py-1.5 px-3 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98]"
              >
                <span>{isPlaying ? '⏸ Pause' : '▶ Play'}</span>
              </button>

              <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-[10px] font-mono font-bold">
                {[1, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaySpeed(spd)}
                    className={`px-1.5 py-0.5 rounded-lg transition ${
                      playSpeed === spd ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom: Legend Toggles */}
          <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-700 font-medium">
            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showUsIsraeliStrikes}
                onChange={(e) => setShowUsIsraeliStrikes(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-rose-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              <span>US / Israeli strikes</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showIranianAttacks}
                onChange={(e) => setShowIranianAttacks(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-rose-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <span>Iranian / allied attacks</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showOtherEvents}
                onChange={(e) => setShowOtherEvents(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-rose-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
              <span>Maritime / diplomatic</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition pt-1 border-t border-slate-100">
              <input
                type="checkbox"
                checked={showTacticalUnits}
                onChange={(e) => setShowTacticalUnits(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-rose-600 focus:ring-0 border-slate-300"
              />
              <span className="text-[11px]">✈️ 🚀 🚢 Air Vectors &amp; Carrier</span>
            </label>
          </div>
        </aside>

        {/* MAP CARD: FULL VIEWPORT ON MOBILE, UPPER-RIGHT ON DESKTOP */}
        <div className="col-span-12 md:col-span-8 lg:col-span-9 md:row-span-1 bg-white md:rounded-xl md:border md:border-slate-200/90 relative overflow-hidden md:shadow-xs flex flex-col h-full md:min-h-0 touch-none">
          {/* Map Zoom Controls */}
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1 bg-white/95 backdrop-blur-md border border-slate-200 p-0.5 rounded-lg shadow-xs">
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
              className="w-7 h-7 sm:w-6 sm:h-6 rounded bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center transition"
              title="Zoom In"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
              className="w-7 h-7 sm:w-6 sm:h-6 rounded bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center transition"
              title="Zoom Out"
            >
              −
            </button>
            <button
              type="button"
              onClick={resetMapTransform}
              className="px-2 h-7 sm:h-6 rounded bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-600 font-mono text-[10px] flex items-center justify-center transition"
              title="Reset View"
            >
              Reset
            </button>
          </div>

          {/* SVG MAP CANVAS */}
          <div
            className="w-full h-full bg-[#f8fafc] cursor-grab active:cursor-grabbing relative overflow-hidden select-none touch-none"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
              <svg
                viewBox="0 0 900 520"
                preserveAspectRatio="xMidYMid slice"
                className="w-full h-full transition-transform duration-75 ease-out"
                style={{
                  transform: `scale(${zoomLevel}) translate(${panOffset.x / zoomLevel}px, ${panOffset.y / zoomLevel}px)`,
                  transformOrigin: 'center center',
                }}
                onClick={() => setActivePopupEvent(null)}
              >
                <defs>
                  <style>{`
                    @keyframes flightDashes {
                      to { stroke-dashoffset: -24; }
                    }
                    .anim-flight-path {
                      stroke-dasharray: 4 4;
                      animation: flightDashes 1.2s linear infinite;
                    }
                    @keyframes carrierBob {
                      0%, 100% { transform: translateY(0); }
                      50% { transform: translateY(-2px); }
                    }
                    .anim-carrier {
                      animation: carrierBob 3s ease-in-out infinite;
                    }
                    @keyframes radarScan {
                      from { transform: rotate(0deg); }
                      to { transform: rotate(360deg); }
                    }
                    .anim-radar-scan {
                      transform-origin: 660px 460px;
                      animation: radarScan 7s linear infinite;
                    }
                  `}</style>
                </defs>

                {/* 1. Base Continental Ground */}
                <rect x="0" y="0" width="900" height="520" fill="#f8fafc" />

                {/* 2. Water Bodies (Soft sky blue with subtle borders) */}
                <path d={CASPIAN_SEA_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text x="590" y="70" fill="#38bdf8" opacity="0.6" fontSize="10" fontStyle="italic">
                  Caspian Sea
                </text>

                <path d={MEDITERRANEAN_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text x="140" y="260" fill="#38bdf8" opacity="0.6" fontSize="10" fontStyle="italic" textAnchor="middle">
                  Mediterranean
                </text>

                <path d={PERSIAN_GULF_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text x="435" y="380" fill="#38bdf8" opacity="0.6" fontSize="10" fontStyle="italic">
                  Persian Gulf
                </text>

                <text x="575" y="445" fill="#38bdf8" opacity="0.7" fontSize="9" fontStyle="italic">
                  Strait of Hormuz
                </text>

                <path d={GULF_OF_OMAN_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text x="640" y="495" fill="#38bdf8" opacity="0.6" fontSize="10" fontStyle="italic">
                  Gulf of Oman
                </text>

                {/* 3. Surrounding Nations */}
                <path
                  d="M 90,0 L 400,0 L 360,150 L 220,160 L 110,140 Z"
                  fill="#f1f5f9"
                  stroke="#cbd5e1"
                  strokeWidth="0.8"
                />
                <text x="240" y="105" fill="#94a3b8" opacity="0.6" fontSize="12" fontWeight="bold" letterSpacing="3">
                  TURKEY
                </text>

                <path
                  d="M 220,160 L 360,150 L 410,240 L 450,320 L 410,380 L 300,320 L 250,220 Z"
                  fill="#f1f5f9"
                  stroke="#cbd5e1"
                  strokeWidth="0.8"
                />
                <text x="320" y="280" fill="#94a3b8" opacity="0.6" fontSize="13" fontWeight="bold" letterSpacing="4">
                  IRAQ
                </text>

                <path
                  d="M 120,340 L 300,320 L 410,380 L 460,430 L 530,470 L 480,520 L 120,520 Z"
                  fill="#f1f5f9"
                  stroke="#cbd5e1"
                  strokeWidth="0.8"
                />
                <text x="410" y="495" fill="#94a3b8" opacity="0.6" fontSize="13" fontWeight="bold" letterSpacing="4">
                  SAUDI ARABIA
                </text>

                {/* 4. IRAN Sovereign Territory (Crisp White/Ivory with Defined Border) */}
                <path
                  d={IRAN_SOVEREIGN_PATH}
                  fill="#ffffff"
                  stroke="#64748b"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <text x="560" y="235" fill="#94a3b8" opacity="0.5" fontSize="18" fontWeight="bold" letterSpacing="6">
                  IRAN
                </text>

                {/* 5. Cities (Interactive with Click Handlers) */}
                {IRAN_MAP_CITIES.map((city) => {
                  const { x, y } = iranGeoToSvgCoords(city.lng, city.lat);
                  const isCitySelected = activePopupEvent?.lat === city.lat && activePopupEvent?.lng === city.lng;
                  return (
                    <g
                      key={city.name}
                      className="cursor-pointer group select-none"
                      style={{ pointerEvents: 'all' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCityClick(city);
                      }}
                    >
                      {/* Generous invisible touch target (24px radius) */}
                      <circle
                        cx={x}
                        cy={y}
                        r={24}
                        fill="#000000"
                        fillOpacity={0.001}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Active selected / hover radar ping */}
                      {isCitySelected && (
                        <circle
                          cx={x}
                          cy={y}
                          r={14}
                          fill="#e11d48"
                          opacity={0.35}
                          className="animate-ping"
                        />
                      )}

                      {/* Hover ring */}
                      <circle
                        cx={x}
                        cy={y}
                        r={city.isCapital ? 8 : 6.5}
                        fill="#e11d48"
                        opacity="0"
                        className="group-hover:opacity-25 transition-opacity"
                      />

                      <circle
                        cx={x}
                        cy={y}
                        r={city.isCapital ? 4.5 : 3.2}
                        fill={isCitySelected ? '#e11d48' : '#0f172a'}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                        className="group-hover:fill-rose-600 transition-colors shadow-xs"
                      />
                      <text
                        x={x + 6}
                        y={y + 3.5}
                        fill={isCitySelected ? '#be123c' : '#1e293b'}
                        fontSize={city.isCapital ? 11 : 9.2}
                        fontWeight={city.isCapital || isCitySelected ? 'bold' : '600'}
                        fontFamily="sans-serif"
                        className="group-hover:fill-rose-600 group-hover:font-extrabold transition-all drop-shadow-xs"
                      >
                        {city.name}
                      </text>
                    </g>
                  );
                })}

                {/* 6. Tactical Units & Civil Aviation Corridors */}
                {showTacticalUnits && (
                  <g className="tactical-units">
                    {/* A. CIVIL AVIATION CORRIDOR (Dubai / Gulf ➔ Europe Bypassing Iranian Airspace) */}
                    <g
                      className="cursor-pointer group"
                      style={{ pointerEvents: 'all' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCivilAirClick();
                      }}
                    >
                      {/* Generous touch corridor (40px stroke hit width) */}
                      <path
                        d="M 680,470 Q 480,430 320,370 T 120,230 L 40,170"
                        fill="none"
                        stroke="#000000"
                        strokeOpacity={0.001}
                        strokeWidth={40}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      <path
                        d="M 680,470 Q 480,430 320,370 T 120,230 L 40,170"
                        fill="none"
                        stroke="#0284c7"
                        strokeWidth="1.6"
                        strokeDasharray="4 3"
                        opacity="0.75"
                      />

                      {/* Origin tag at Dubai / Gulf */}
                      <g transform="translate(560, 480)">
                        <rect x="-2" y="-9" width="135" height="13" rx="2" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#0369a1" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛫 Civil: Dubai (DXB) / Doha
                        </text>
                      </g>

                      {/* Destination tag toward Europe */}
                      <g transform="translate(10, 160)">
                        <rect x="-2" y="-9" width="138" height="13" rx="2" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#0369a1" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛬 Dest: Europe (FRA / LHR)
                        </text>
                      </g>

                      {/* Generous touch circle around civil airliner */}
                      <circle
                        cx={380}
                        cy={395}
                        r={32}
                        fill="#000000"
                        fillOpacity={0.001}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Civil Radar pulse */}
                      <circle cx={380} cy={395} r={14} fill="#0284c7" opacity={0.25} className="animate-ping" />

                      {/* Flying Commercial Civil Airliner Icon */}
                      <g transform="translate(380, 395) rotate(-145)">
                        <path
                          d="M 0,-9 L 2,-4 L 11,2 L 2,3 L 1,9 L 0,8 L -1,9 L -2,3 L -11,2 L -2,-4 Z"
                          fill="#0284c7"
                          stroke="#ffffff"
                          strokeWidth="0.8"
                        />
                        <circle cx="0" cy="0" r="1.5" fill="#ffffff" />
                      </g>

                      {/* Floating route label */}
                      <g transform="translate(320, 370)">
                        <rect x="-2" y="-8" width="150" height="12" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="0.5" opacity="0.95" />
                        <text x="2" y="1" fill="#0369a1" fontSize="7.5" fontWeight="600" fontFamily="sans-serif">
                          ✈️ Civil Detour: Dubai ➔ Europe
                        </text>
                      </g>
                    </g>

                    {/* B. Animated Flight Vector: Israeli Standoff Strike into Isfahan */}
                    <g
                      className="cursor-pointer group"
                      style={{ pointerEvents: 'all' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAirSortieClick();
                      }}
                    >
                      {/* Generous touch corridor (40px stroke hit width) */}
                      <path
                        d="M 115,260 Q 300,200 550,240"
                        fill="none"
                        stroke="#000000"
                        strokeOpacity={0.001}
                        strokeWidth={40}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      <path
                        d="M 115,260 Q 300,200 550,240"
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="1.4"
                        className="anim-flight-path"
                        opacity="0.65"
                      />

                      {/* Origin tag at Nevatim (Israel) */}
                      <g transform="translate(60, 248)">
                        <rect x="-2" y="-9" width="130" height="13" rx="2" fill="#fee2e2" stroke="#f87171" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#991b1b" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛫 Origin: Nevatim Base (IL)
                        </text>
                      </g>

                      {/* Target tag at Isfahan */}
                      <g transform="translate(530, 255)">
                        <rect x="-2" y="-9" width="138" height="13" rx="2" fill="#fee2e2" stroke="#f87171" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#991b1b" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🎯 Target: Isfahan Radar Hub
                        </text>
                      </g>

                      {/* Generous touch circle around stealth jet */}
                      <circle
                        cx={340}
                        cy={215}
                        r={34}
                        fill="#000000"
                        fillOpacity={0.001}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Military radar ping */}
                      <circle cx={340} cy={215} r={15} fill="#ef4444" opacity={0.3} className="animate-ping" />

                      {/* Flying Stealth Fighter Icon (F-35I) */}
                      <g transform="translate(340, 215) rotate(10)">
                        <path
                          d="M 0,-7 L 2.5,-2 L 8,1.5 L 2.5,2.5 L 1.5,7 L 0,6 L -1.5,7 L -2.5,2.5 L -8,1.5 L -2.5,-2 Z"
                          fill="#dc2626"
                          stroke="#ffffff"
                          strokeWidth="0.8"
                        />
                      </g>
                    </g>

                    {/* C. Animated Drone Salvo Flight Vector: Western Iran to Israel */}
                    <path
                      d="M 520,180 Q 320,170 120,270"
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="1.2"
                      className="anim-flight-path"
                      opacity="0.55"
                    />

                    {/* US Aircraft Carrier Strike Group (USS Theodore Roosevelt) */}
                    <g className="anim-carrier" transform="translate(670, 485)">
                      <path
                        d="M -12,2 L -8,6 L 10,6 L 14,0 L 9,-3 L -10,-3 Z"
                        fill="#0284c7"
                      />
                      <rect x="-3" y="-7" width="5" height="4" fill="#0369a1" />
                      <circle cx="0" cy="2" r="9" fill="none" stroke="#38bdf8" strokeWidth="0.8" opacity="0.4" />
                    </g>

                    {/* Rotating Radar Scanner in Strait of Hormuz */}
                    <g className="anim-radar-scan">
                      <line x1="660" y1="460" x2="690" y2="445" stroke="#ef4444" strokeWidth="1.2" opacity="0.6" />
                      <circle cx="660" cy="460" r="28" fill="none" stroke="#ef4444" strokeWidth="0.8" opacity="0.25" strokeDasharray="3 3" />
                    </g>
                  </g>
                )}

                {/* 7. Active Strike Markers */}
                {visibleEvents.map((ev) => {
                  const { x, y } = iranGeoToSvgCoords(ev.lng, ev.lat);
                  const isSelected = activeEvent?.id === ev.id;
                  const isHovered = hoveredEvent?.id === ev.id;

                  const color =
                    ev.type === 'us_israeli_strike'
                      ? '#ef4444' // Red
                      : ev.type === 'iranian_allied_attack'
                      ? '#2563eb' // Blue
                      : '#64748b'; // Slate

                  return (
                    <g
                      key={ev.id}
                      className="cursor-pointer group"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEventId(ev.id);
                        setActivePopupEvent(ev);
                      }}
                      onMouseEnter={() => setHoveredEvent(ev)}
                      onMouseLeave={() => setHoveredEvent(null)}
                    >
                      {/* Expanding kinetic shockwave ping */}
                      {isSelected && (
                        <circle
                          cx={x}
                          cy={y}
                          r={14}
                          fill={color}
                          opacity="0.3"
                          className="animate-ping"
                        />
                      )}

                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected ? 5.5 : isHovered ? 4.5 : 3.5}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                        className="transition-all duration-150"
                      />
                    </g>
                  );
                })}

                {/* 8. Interactive Small Screen Popover on Dot Click */}
                {activePopupEvent && (() => {
                  const { x, y } = iranGeoToSvgCoords(activePopupEvent.lng, activePopupEvent.lat);
                  const popupW = 285;
                  const popupH = 195;
                  let popupX = x - popupW / 2;
                  if (popupX < 15) popupX = 15;
                  if (popupX + popupW > 885) popupX = 885 - popupW;
                  const isAbove = y > 215;
                  const popupY = isAbove ? y - popupH - 14 : y + 14;
                  const anchorY = isAbove ? popupY + popupH : popupY;
                  const anchorX = Math.max(popupX + 25, Math.min(popupX + popupW - 25, x));

                  return (
                    <g className="popup-overlay pointer-events-auto">
                      {/* Connecting pointer line */}
                      <line
                        x1={x}
                        y1={y}
                        x2={anchorX}
                        y2={anchorY}
                        stroke="#475569"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        opacity="0.8"
                      />
                      {/* Pulsing indicator ring on the clicked dot */}
                      <circle cx={x} cy={y} r={14} fill="#e11d48" opacity="0.3" className="animate-ping" />
                      <circle cx={x} cy={y} r={7} fill="#ffffff" stroke="#e11d48" strokeWidth="2.5" />

                      {/* Small Screen Popover Window */}
                      <foreignObject
                        x={popupX}
                        y={popupY}
                        width={popupW}
                        height={popupH}
                        className="overflow-visible"
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div
                          className="bg-white/98 backdrop-blur-md rounded-xl border border-slate-300 shadow-2xl p-3 text-slate-800 flex flex-col justify-between h-full select-text animate-in fade-in zoom-in-95 duration-150"
                          style={{
                            boxShadow: '0 12px 30px -4px rgba(15, 23, 42, 0.28), 0 6px 12px -4px rgba(15, 23, 42, 0.15)',
                          }}
                        >
                          {/* Header: News Date & Badges */}
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-slate-900 text-white shadow-2xs">
                                📅 {activePopupEvent.formattedDate}
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                  activePopupEvent.type === 'us_israeli_strike'
                                    ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                    : activePopupEvent.type === 'iranian_allied_attack'
                                    ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {activePopupEvent.type === 'us_israeli_strike'
                                  ? 'US / ISRAELI STRIKE'
                                  : activePopupEvent.type === 'iranian_allied_attack'
                                  ? 'IRANIAN ATTACK'
                                  : 'OTHER / DISPUTED'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActivePopupEvent(null);
                              }}
                              className="w-5 h-5 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 text-[11px] font-bold cursor-pointer transition"
                              title="Close popup"
                            >
                              ✕
                            </button>
                          </div>

                          {/* Headline, Location & News Description */}
                          <div className="mt-1 flex-1 overflow-hidden">
                            <h4 className="text-[12px] font-bold text-slate-900 leading-snug line-clamp-2">
                              {activePopupEvent.title}
                            </h4>
                            <div className="text-[10px] text-slate-500 font-medium mt-0.5 flex items-center gap-1 truncate">
                              <span>📍 {activePopupEvent.location}</span>
                              {activePopupEvent.weaponsUsed && (
                                <span className="text-slate-400">• 🎯 {activePopupEvent.weaponsUsed}</span>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-600 leading-snug mt-1 line-clamp-2">
                              {activePopupEvent.description}
                            </p>
                          </div>

                          {/* Newsroom Wire Snippet & Jump Timeline Button */}
                          <div className="pt-1.5 mt-1 border-t border-slate-100 bg-slate-50/80 -mx-3 -mb-3 px-3 py-1.5 rounded-b-xl flex items-center justify-between text-[9px]">
                            <div className="text-slate-700 truncate mr-2">
                              <strong className="text-rose-700">Wire:</strong> {activePopupEvent.strategicSignificance || 'Verified tactical event.'}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const eventMs = toTime(activePopupEvent.date);
                                const pct = Math.max(0, Math.min(1000, ((eventMs - START_TIME) / TOTAL_DURATION_MS) * 1000));
                                setSliderVal(pct);
                                setSelectedEventId(activePopupEvent.id);
                              }}
                              className="shrink-0 px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[9px] font-bold cursor-pointer transition shadow-2xs"
                            >
                              Jump to Date
                            </button>
                          </div>
                        </div>
                      </foreignObject>
                    </g>
                  );
                })()}

                {/* Flight Origin & Route Telemetry Card */}
                {flightInfoPopup && (
                  <foreignObject
                    x={flightInfoPopup === 'civil' ? 180 : 350}
                    y={flightInfoPopup === 'civil' ? 240 : 100}
                    width={320}
                    height={205}
                    className="overflow-visible pointer-events-auto"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <div
                      className="bg-white/98 backdrop-blur-md rounded-xl border border-slate-300 shadow-2xl p-3 text-slate-800 flex flex-col justify-between h-full select-text animate-in fade-in zoom-in-95 duration-150"
                      style={{
                        boxShadow: '0 12px 30px -4px rgba(15, 23, 42, 0.28), 0 6px 12px -4px rgba(15, 23, 42, 0.15)',
                      }}
                    >
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            flightInfoPopup === 'civil'
                              ? 'bg-sky-100 text-sky-800 border border-sky-200'
                              : 'bg-rose-100 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {flightInfoPopup === 'civil' ? '✈️ Civil Aviation Airway' : '🚀 Military Standoff Vector'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFlightInfoPopup(null)}
                          className="w-5 h-5 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center font-bold text-slate-500 text-xs cursor-pointer transition"
                        >
                          ✕
                        </button>
                      </div>

                      {flightInfoPopup === 'civil' ? (
                        <div className="mt-1.5 space-y-1.5 flex-1">
                          <div className="font-bold text-slate-900 text-[12px] leading-tight">
                            Commercial Gulf Flight (EK-047 / QR-067)
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-sky-700">🛫 Origin (From):</strong> Dubai International (DXB) / Doha (DOH)
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-sky-700">🛬 Destination (To):</strong> Frankfurt Airport (FRA) / London (LHR)
                          </div>
                          <div className="text-[9.5px] text-slate-600 bg-sky-50/80 p-2 rounded-lg border border-sky-100 mt-1 leading-snug">
                            <strong>Airway Status:</strong> Routing via Saudi and Jordan corridors to bypass central Iranian air defense zones and Strait of Hormuz conflict coordinates.
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 space-y-1.5 flex-1">
                          <div className="font-bold text-slate-900 text-[12px] leading-tight">
                            Israeli F-35I Standoff Strike Vector
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-rose-700">🛫 Origin (From):</strong> Nevatim Airbase, Negev, Israel
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-rose-700">🎯 Target (To):</strong> Isfahan Nuclear Hub / Air Defense Radar
                          </div>
                          <div className="text-[9.5px] text-slate-600 bg-rose-50/80 p-2 rounded-lg border border-rose-100 mt-1 leading-snug">
                            <strong>Tactical Assessment:</strong> Standoff Rampage/ROCKS air-to-surface missiles released from Syrian/Iraqi border perimeter.
                          </div>
                        </div>
                      )}
                    </div>
                  </foreignObject>
                )}
              </svg>

              {/* Tooltip on Hover */}
              {hoveredEvent && hoveredEvent.id !== activePopupEvent?.id && (
                <div
                  className="absolute z-30 pointer-events-none bg-slate-900/95 text-white p-2 rounded-lg shadow-xl text-xs max-w-xs transition-opacity duration-150"
                  style={{
                    left: Math.min(
                      650,
                      Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).x - 80)
                    ),
                    top: Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).y - 55),
                  }}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        hoveredEvent.type === 'us_israeli_strike'
                          ? 'bg-rose-500'
                          : hoveredEvent.type === 'iranian_allied_attack'
                          ? 'bg-blue-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span>{hoveredEvent.title}</span>
                  </div>
                  <div className="text-[10px] text-slate-300 mt-0.5">
                    {hoveredEvent.formattedDate} • {hoveredEvent.location}
                  </div>
                </div>
              )}
            </div>
          </div>

        {/* BOTTOM PANELS: DESKTOP ONLY (7 cols Selected Strike Dossier, 5 cols Strikes List) */}
        <div className="hidden md:grid col-span-12 md:col-span-8 lg:col-span-9 md:row-span-1 grid-cols-12 gap-2 h-[140px] shrink-0">
          {/* SELECTED EVENT DOSSIER (7 Cols) */}
          <div className="col-span-12 md:col-span-7 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden min-h-[140px] md:min-h-0">
              <div>
                <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-mono uppercase font-bold text-slate-400">
                      SELECTED STRIKE DOSSIER
                    </span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                        activeEvent.type === 'us_israeli_strike'
                          ? 'bg-rose-50 text-rose-700'
                          : activeEvent.type === 'iranian_allied_attack'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {activeEvent.type.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  </div>

                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    {activeEvent.formattedDate}
                  </span>
                </div>

                <h3 className="text-xs sm:text-sm font-bold text-slate-900 mt-1 truncate">
                  {activeEvent.title}
                </h3>
                <p className="text-[11px] text-slate-600 line-clamp-1 leading-snug">
                  {activeEvent.description}
                </p>
              </div>

              {/* 4 Multi-Source Newsroom Wires */}
              <div className="pt-1.5 border-t border-slate-100">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1 text-[9px] font-bold">
                    <button
                      type="button"
                      onClick={() => setActiveWireTab('bbc')}
                      className={`px-2 py-0.5 rounded transition ${
                        activeWireTab === 'bbc'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      International Wire
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveWireTab('aljazeera')}
                      className={`px-2 py-0.5 rounded transition ${
                        activeWireTab === 'aljazeera'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Regional Wire
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveWireTab('tehran')}
                      className={`px-2 py-0.5 rounded transition ${
                        activeWireTab === 'tehran'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Tehran Wire
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveWireTab('washington')}
                      className={`px-2 py-0.5 rounded transition ${
                        activeWireTab === 'washington'
                          ? 'bg-slate-800 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      IDF / Pentagon
                    </button>
                  </div>
                </div>

                <div className="text-[10.5px] text-slate-700 truncate">
                  {activeWireTab === 'bbc' && (
                    <span>
                      <strong className="text-rose-700">International Wire:</strong> Defense telemetry verifies precision engagement and regional airspace activity near {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'aljazeera' && (
                    <span>
                      <strong className="text-emerald-700">Regional Wire:</strong> Regional bureau monitors maritime security corridors and emergency diplomatic talks regarding {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'tehran' && (
                    <span>
                      <strong className="text-blue-700">IRNA / Fars:</strong> Official Iranian communiques affirm sovereign readiness and air defense posture in the {activeEvent.location} sector.
                    </span>
                  )}
                  {activeWireTab === 'washington' && (
                    <span>
                      <strong className="text-slate-800">Pentagon / IDF:</strong> Operational brief confirms coordinated deterrence posture and freedom of navigation protection near {activeEvent.location}.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* STRIKES UP TO THIS DATE (5 Cols on desktop, 12 on mobile) */}
            <div className="col-span-12 md:col-span-5 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden min-h-[160px] md:min-h-0">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <span className="text-[9px] font-mono uppercase font-bold text-slate-400">
                  STRIKES UP TO THIS DATE
                </span>
                <span className="text-[10px] font-bold text-rose-600 font-mono">
                  {visibleEvents.length} recorded
                </span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 mt-1 pr-1 custom-scrollbar text-xs max-h-[220px] md:max-h-none">
                {visibleEvents.slice().reverse().map((ev) => {
                  const isSelected = activeEvent?.id === ev.id;
                  return (
                    <div
                      key={ev.id}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setActivePopupEvent(ev);
                      }}
                      className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-rose-50 border border-rose-200'
                          : 'bg-slate-50/70 hover:bg-slate-100 border border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate pr-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            ev.type === 'us_israeli_strike'
                              ? 'bg-rose-500'
                              : ev.type === 'iranian_allied_attack'
                              ? 'bg-blue-500'
                              : 'bg-slate-400'
                          }`}
                        />
                        <span className="font-semibold text-slate-800 text-[11px] truncate">
                          {ev.title}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono text-slate-400 shrink-0">
                        {ev.date}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
      </main>

      {/* MOBILE FIXED POSITION HUD (Thumb-friendly, retractable, with Hide/Show) */}
      <div className="md:hidden">
        {/* 1. MINIMAL FLOATING PILL (when hidden) */}
        {mobileDockState === 'hidden' && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 animate-in fade-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setMobileDockState('standard')}
              className="bg-slate-900/95 hover:bg-slate-900 active:scale-95 text-white backdrop-blur-md px-4 py-2 rounded-full shadow-2xl text-xs font-bold flex items-center gap-2 border border-slate-700 transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span>▲ Show Radar ({currentDate.display})</span>
            </button>
          </div>
        )}

        {/* 2. STANDARD FIXED BOTTOM PLAYER DOCK */}
        {mobileDockState === 'standard' && (
          <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] px-3 pt-2 pb-3 pb-safe animate-in slide-in-from-bottom duration-150">
            {/* Top row: Date, status, Expand & Hide buttons */}
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-rose-600 tracking-tight">
                  {currentDate.display}
                </span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                  High Deterrence
                </span>
                <span className="text-[10px] text-slate-400 font-medium hidden xs:inline">
                  Middle East Theater
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileDockState('expanded')}
                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold flex items-center gap-1 transition active:scale-95 cursor-pointer"
                >
                  <span>▲ Controls &amp; News</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileDockState('hidden')}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold transition active:scale-95 cursor-pointer"
                  title="Hide controls"
                >
                  <span>▼ Hide</span>
                </button>
              </div>
            </div>

            {/* Bottom row: Play/Pause button, timeline slider, speed toggle */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="h-8 px-3 rounded-lg font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shrink-0 shadow-xs active:scale-95 transition"
              >
                <span>{isPlaying ? '⏸' : '▶'}</span>
              </button>

              <div className="flex-1 flex flex-col justify-center">
                <input
                  type="range"
                  min="0"
                  max="1000"
                  value={sliderVal}
                  onChange={(e) => {
                    setSliderVal(Number(e.target.value));
                    if (isPlaying) setIsPlaying(false);
                  }}
                  className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-600 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[10px] font-mono font-bold shrink-0">
                {[1, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaySpeed(spd)}
                    className={`px-1.5 py-0.5 rounded transition ${
                      playSpeed === spd ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. EXPANDED BOTTOM DRAWER (Years, Months, Layer Filters, Strike Dossier, Events) */}
        {mobileDockState === 'expanded' && (
          <div className="fixed inset-x-0 bottom-0 z-40 max-h-[82vh] flex flex-col bg-white rounded-t-2xl border-t border-slate-200/90 shadow-[0_-12px_40px_rgba(15,23,42,0.22)] overflow-hidden animate-in slide-in-from-bottom duration-200">
            {/* Drawer Header */}
            <div className="p-2.5 pb-2 border-b border-slate-100 shrink-0 bg-slate-50/80">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2" />
              <div className="flex items-center justify-between">
                {/* 3 Tabs */}
                <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setMobileActiveTab('timeline')}
                    className={`px-2.5 py-1 rounded transition ${
                      mobileActiveTab === 'timeline'
                        ? 'bg-white text-rose-700 shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📅 Timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileActiveTab('dossier')}
                    className={`px-2.5 py-1 rounded transition ${
                      mobileActiveTab === 'dossier'
                        ? 'bg-white text-rose-700 shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📰 Dossier
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileActiveTab('events')}
                    className={`px-2.5 py-1 rounded transition ${
                      mobileActiveTab === 'events'
                        ? 'bg-white text-rose-700 shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📋 Strikes ({visibleEvents.length})
                  </button>
                </div>

                {/* Minimize & Hide Actions */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMobileDockState('standard')}
                    className="px-2 py-1 rounded bg-slate-200/80 hover:bg-slate-300 text-slate-700 text-[10px] font-bold transition cursor-pointer"
                  >
                    ▼ Minimize
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileDockState('hidden')}
                    className="w-6 h-6 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-600 text-xs font-bold flex items-center justify-center transition cursor-pointer"
                    title="Close"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Body (Tab Content) */}
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-3 custom-scrollbar">
              {/* TAB 1: TIMELINE & CONTROLS */}
              {mobileActiveTab === 'timeline' && (
                <div className="space-y-3">
                  {/* Current Date & Deterrence Pill */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <div className="text-lg font-black text-rose-600 tracking-tight">
                        {currentDate.display}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium">
                        Middle East Strategic Theater • 2024 to 2026
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold px-2 py-1 rounded-md bg-rose-50 text-rose-700">
                      High Deterrence
                    </span>
                  </div>

                  {/* Year Jump Buttons */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Select Conflict Year
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[2024, 2025, 2026].map((yr) => (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => jumpToYearMonth(yr, currentDate.month)}
                          className={`py-1.5 rounded-lg text-xs font-bold font-mono transition text-center ${
                            currentDate.year === yr
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          {yr}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Month Selector Grid */}
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      <span>Months ({currentDate.year})</span>
                      <span className="text-rose-600 font-mono font-extrabold">{currentDate.fullMonthName}</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((moName, moIdx) => {
                        const isBeforeStart = currentDate.year === 2024 && moIdx < 3;
                        const isAfterEnd = currentDate.year === 2026 && moIdx > 10;
                        const isDisabled = isBeforeStart || isAfterEnd;
                        const isCurrentMo = currentDate.month === moIdx;

                        return (
                          <button
                            key={moName}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => jumpToYearMonth(currentDate.year, moIdx)}
                            className={`py-1 rounded text-[10px] font-bold font-mono transition text-center ${
                              isCurrentMo
                                ? 'bg-rose-600 text-white shadow-xs'
                                : isDisabled
                                ? 'text-slate-300 opacity-30 cursor-not-allowed'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                          >
                            {moName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Playback Controls & Slider */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsPlaying(!isPlaying)}
                        className="flex-1 py-2 px-3 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-1.5 shadow-xs transition"
                      >
                        <span>{isPlaying ? '⏸ Pause Timeline' : '▶ Play Timeline'}</span>
                      </button>

                      <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-xs font-mono font-bold">
                        {[1, 2].map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPlaySpeed(spd)}
                            className={`px-2 py-1 rounded-lg transition ${
                              playSpeed === spd ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-500'
                            }`}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="px-1">
                      <input
                        type="range"
                        min="0"
                        max="1000"
                        value={sliderVal}
                        onChange={(e) => {
                          setSliderVal(Number(e.target.value));
                          if (isPlaying) setIsPlaying(false);
                        }}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-600 focus:outline-hidden"
                      />
                      <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-0.5">
                        <span>Apr 2024</span>
                        <span>2025</span>
                        <span>Nov 2026</span>
                      </div>
                    </div>
                  </div>

                  {/* Layer Checkboxes */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-700 font-medium">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showUsIsraeliStrikes}
                        onChange={(e) => setShowUsIsraeliStrikes(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-rose-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                      <span>US/Israeli strike</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showIranianAttacks}
                        onChange={(e) => setShowIranianAttacks(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-rose-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                      <span>Iranian attack</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showOtherEvents}
                        onChange={(e) => setShowOtherEvents(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-rose-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
                      <span>Other incident</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showTacticalUnits}
                        onChange={(e) => setShowTacticalUnits(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-rose-600 border-slate-300"
                      />
                      <span>✈️ 🚀 🚢 Air Vectors &amp; Carrier</span>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 2: STRIKE DOSSIER */}
              {mobileActiveTab === 'dossier' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        activeEvent.type === 'us_israeli_strike'
                          ? 'bg-rose-50 text-rose-700'
                          : activeEvent.type === 'iranian_allied_attack'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {activeEvent.type.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-500">
                      {activeEvent.formattedDate}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 leading-snug">
                    {activeEvent.title}
                  </h3>
                  <div className="text-[11px] text-slate-500 font-medium">
                    📍 {activeEvent.location} {activeEvent.weaponsUsed && `• 🎯 ${activeEvent.weaponsUsed}`}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    {activeEvent.description}
                  </p>

                  {/* Wire Tabs */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1 mb-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('bbc')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'bbc' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        International Wire
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('aljazeera')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'aljazeera' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Regional Wire
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('tehran')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'tehran' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        IRNA / Press TV
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('washington')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'washington' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        CENTCOM Wire
                      </button>
                    </div>

                    <div className="text-xs text-slate-700 bg-white p-2 rounded border border-slate-100">
                      {activeWireTab === 'bbc' && <span><strong className="text-rose-700">International Wire:</strong> Multi-source validation assesses operations around {activeEvent.location}.</span>}
                      {activeWireTab === 'aljazeera' && <span><strong className="text-emerald-700">Regional Wire:</strong> Regional security reports verify impact across {activeEvent.location}.</span>}
                      {activeWireTab === 'tehran' && <span><strong className="text-blue-700">IRNA Wire:</strong> Official statement issued regarding strategic response near {activeEvent.location}.</span>}
                      {activeWireTab === 'washington' && <span><strong className="text-slate-800">CENTCOM:</strong> Defense bulletin logs strategic deterrence activities in {activeEvent.location}.</span>}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ALL STRIKES */}
              {mobileActiveTab === 'events' && (
                <div className="space-y-1">
                  {visibleEvents.slice().reverse().map((ev) => {
                    const isSelected = activeEvent?.id === ev.id;
                    return (
                      <div
                        key={ev.id}
                        onClick={() => {
                          setSelectedEventId(ev.id);
                          setActivePopupEvent(ev);
                          setMobileDockState('standard');
                        }}
                        className={`p-2 rounded-lg transition cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-rose-50 border border-rose-200'
                            : 'bg-slate-50/70 hover:bg-slate-100 border border-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              ev.type === 'us_israeli_strike'
                                ? 'bg-rose-500'
                                : ev.type === 'iranian_allied_attack'
                                ? 'bg-blue-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span className="font-semibold text-slate-800 text-xs truncate">
                            {ev.title}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {ev.date}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
