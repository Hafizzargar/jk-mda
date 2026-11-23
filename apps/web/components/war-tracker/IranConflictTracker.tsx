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
}

function toTime(dateStr: string): number {
  return new Date(dateStr).getTime();
}

const START_DATE = '2024-04-01';
const END_DATE = '2026-11-23';
const START_TIME = toTime(START_DATE);
const END_TIME = toTime(END_DATE);
const TOTAL_DURATION_MS = END_TIME - START_TIME;

export function IranConflictTracker({
  lang = 'en',
  brandName = 'KJCPL Information Network',
}: IranConflictTrackerProps) {
  // Timeline slider from 0 to 1000
  const [sliderVal, setSliderVal] = useState<number>(1000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  // Layer filters
  const [showUsIsraeliStrikes, setShowUsIsraeliStrikes] = useState<boolean>(true);
  const [showIranianAttacks, setShowIranianAttacks] = useState<boolean>(true);
  const [showOtherEvents, setShowOtherEvents] = useState<boolean>(true);

  // Selected event
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    IRAN_CONFLICT_EVENTS[IRAN_CONFLICT_EVENTS.length - 1].id
  );
  const [hoveredEvent, setHoveredEvent] = useState<IranConflictEvent | null>(null);
  const [searchFilter, setSearchFilter] = useState<string>('');

  // Map Zoom & Pan State
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Current date calculation
  const currentDate = useMemo(() => {
    const time = START_TIME + (sliderVal / 1000) * TOTAL_DURATION_MS;
    const d = new Date(time);
    return {
      iso: d.toISOString().slice(0, 10),
      timestamp: time,
      display: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      daysIntoConflict: Math.max(1, Math.floor((time - START_TIME) / (1000 * 3600 * 24))),
    };
  }, [sliderVal]);

  // Filter events up to current date
  const visibleEvents = useMemo(() => {
    return IRAN_CONFLICT_EVENTS.filter((ev) => {
      const evTime = toTime(ev.date);
      if (evTime > currentDate.timestamp) return false;

      if (ev.type === 'us_israeli_strike' && !showUsIsraeliStrikes) return false;
      if (ev.type === 'iranian_allied_attack' && !showIranianAttacks) return false;
      if (ev.type === 'other_disputed' && !showOtherEvents) return false;

      return true;
    });
  }, [currentDate.timestamp, showUsIsraeliStrikes, showIranianAttacks, showOtherEvents]);

  // Search filtered list, sorted newest-first (matching tactical dashboard standard)
  const searchFilteredEvents = useMemo(() => {
    const q = searchFilter.toLowerCase().trim();
    const base = !q
      ? visibleEvents
      : visibleEvents.filter(
          (ev) =>
            ev.title.toLowerCase().includes(q) ||
            ev.location.toLowerCase().includes(q) ||
            ev.description.toLowerCase().includes(q) ||
            (ev.weaponsUsed && ev.weaponsUsed.toLowerCase().includes(q))
        );
    return [...base].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [visibleEvents, searchFilter]);

  const activeEvent = useMemo(() => {
    return (
      IRAN_CONFLICT_EVENTS.find((ev) => ev.id === selectedEventId) ||
      IRAN_CONFLICT_EVENTS[IRAN_CONFLICT_EVENTS.length - 1]
    );
  }, [selectedEventId]);

  // Timeline playback loop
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

  const jumpToDate = useCallback((dateStr: string) => {
    const target = toTime(dateStr);
    const fraction = Math.max(0, Math.min(1, (target - START_TIME) / TOTAL_DURATION_MS));
    setSliderVal(Math.round(fraction * 1000));
  }, []);

  // Map pan handling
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

  const resetMapTransform = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-black">
      {/* 1. Header Bar */}
      <header className="border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={`/${lang}/international`}
              className="text-xs font-bold text-slate-400 hover:text-cyan-400 transition flex items-center gap-1 shrink-0"
            >
              <span>← International Desk</span>
            </Link>
            <span className="text-slate-700">|</span>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  Middle East Theater
                </span>
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  Apr 2024 – Nov 2026 • 24/7 Intel
                </span>
              </div>
              <h1 className="text-base sm:text-xl font-bold font-serif text-white tracking-tight mt-0.5">
                Iran–US–Israel Conflict: Key Strikes Map
              </h1>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="bg-slate-800/60 border border-slate-700/60 px-3 py-1.5 rounded-lg flex items-center gap-2">
              <span className="text-slate-400">Theater Phase:</span>
              <span className="font-bold text-amber-400">High Deterrence</span>
            </div>
            <div className="bg-slate-800/60 border border-slate-700/60 px-3 py-1.5 rounded-lg flex items-center gap-2">
              <span className="text-slate-400">Key Exchanges:</span>
              <span className="font-bold text-cyan-400">{visibleEvents.length} strikes recorded</span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 space-y-5">
        <div className="text-xs text-slate-400">
          A curated timeline of major strikes and attacks between Iran, Israel and the United States, from the first direct exchange in April 2024 to November 2026. Drag the slider or press Play.
        </div>

        {/* Map Canvas Card */}
        <div className="relative rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-2xl">
          {/* Map Controls Floating Header */}
          <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between pointer-events-none">
            <div className="bg-slate-950/85 backdrop-blur-md border border-slate-800 px-3 py-1.5 rounded-xl shadow-lg pointer-events-auto flex items-center gap-2">
              <span className="text-xs font-bold text-slate-200">Date Viewed:</span>
              <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-800/60">
                {currentDate.display}
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950/85 backdrop-blur-md border border-slate-800 p-1 rounded-xl shadow-lg pointer-events-auto">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center transition"
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={resetMapTransform}
                className="px-2 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[11px] flex items-center justify-center transition"
                title="Reset View"
              >
                Reset
              </button>
            </div>
          </div>

          {/* SVG Map Canvas */}
          <div
            className="w-full h-[400px] sm:h-[500px] md:h-[560px] bg-[#0c1424] cursor-grab active:cursor-grabbing relative overflow-hidden select-none"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <svg
              viewBox="0 0 900 560"
              className="w-full h-full transition-transform duration-75 ease-out"
              style={{
                transform: `scale(${zoomLevel}) translate(${panOffset.x / zoomLevel}px, ${panOffset.y / zoomLevel}px)`,
                transformOrigin: 'center center',
              }}
            >
              <defs>
                <radialGradient id="iranRedPulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity="0.85" />
                  <stop offset="60%" stopColor="#ef4444" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="iranBluePulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.85" />
                  <stop offset="60%" stopColor="#3b82f6" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
                </radialGradient>
                <filter id="iranGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Background Oceans & Seas */}
              <rect x="0" y="0" width="900" height="560" fill="#09111e" />

              {/* Caspian Sea (North) */}
              <path
                d="M 480,0 Q 520,30 540,65 T 570,120 L 520,135 Q 490,90 480,0 Z"
                fill="#07192f"
                stroke="#172e4c"
                strokeWidth="1.2"
              />
              <text x="590" y="70" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic">
                Caspian Sea
              </text>

              {/* Mediterranean Sea (West) */}
              <path
                d="M 0,140 Q 60,170 110,230 L 110,340 Q 50,380 0,400 Z"
                fill="#07192f"
                stroke="#172e4c"
                strokeWidth="1.2"
              />
              <text x="140" y="260" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic" textAnchor="middle">
                Mediterranean
              </text>

              {/* Persian Gulf water body */}
              <path
                d="M 420,320 Q 450,360 480,390 T 560,420 Q 600,430 650,450 L 680,480 Q 610,470 540,430 T 450,370 Z"
                fill="#081e37"
                stroke="#172e4c"
                strokeWidth="1.2"
              />
              <text x="435" y="380" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic">
                Persian Gulf
              </text>

              {/* Strait of Hormuz */}
              <text x="575" y="445" fill="#38bdf8" opacity="0.4" fontSize="9" fontStyle="italic">
                Strait of Hormuz
              </text>

              {/* Gulf of Oman */}
              <path
                d="M 680,470 Q 750,490 820,530 L 760,560 Q 690,530 650,490 Z"
                fill="#081e37"
                stroke="#172e4c"
                strokeWidth="1"
              />
              <text x="620" y="495" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic">
                Gulf of Oman
              </text>

              {/* Surrounding Nations (Dark styling) */}
              {/* Turkey (Northwest) */}
              <path
                d="M 90,0 L 400,0 L 360,150 L 220,160 L 110,140 Z"
                fill="#131b2c"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="240" y="105" fill="#64748b" opacity="0.4" fontSize="13" fontWeight="bold" letterSpacing="3">
                TURKEY
              </text>

              {/* Iraq (West of Iran) */}
              <path
                d="M 220,160 L 360,150 L 410,240 L 450,320 L 410,380 L 300,320 L 250,220 Z"
                fill="#111827"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="320" y="280" fill="#64748b" opacity="0.4" fontSize="14" fontWeight="bold" letterSpacing="4">
                IRAQ
              </text>

              {/* Saudi Arabia (South) */}
              <path
                d="M 120,340 L 300,320 L 410,380 L 460,430 L 530,470 L 480,560 L 120,560 Z"
                fill="#101825"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="410" y="510" fill="#64748b" opacity="0.4" fontSize="14" fontWeight="bold" letterSpacing="4">
                SAUDI ARABIA
              </text>

              {/* IRAN SOVEREIGN TERRITORY (Distinct highlighted polygon) */}
              <path
                d="M 355,130 L 480,150 L 520,135 L 590,140 L 680,160 L 760,190 L 810,250 L 800,340 L 850,410 L 790,460 L 730,480 L 670,470 L 640,430 L 570,410 L 520,380 L 460,320 L 410,240 L 360,150 Z"
                fill="#312a1a"
                stroke="#786a3d"
                strokeWidth="1.8"
              />
              <text x="560" y="235" fill="#a89a66" opacity="0.6" fontSize="18" fontWeight="bold" letterSpacing="6">
                IRAN
              </text>

              {/* Strategic Cities & Military Anchors */}
              {IRAN_MAP_CITIES.map((city) => {
                const { x, y } = iranGeoToSvgCoords(city.lng, city.lat);
                return (
                  <g key={city.name} className="pointer-events-none">
                    <circle
                      cx={x}
                      cy={y}
                      r={city.isCapital ? 4 : 2.8}
                      fill={city.country === 'Iran' ? '#fde047' : '#94a3b8'}
                      stroke="#0f172a"
                      strokeWidth="1.5"
                    />
                    <text
                      x={x + 6}
                      y={y + 3}
                      fill={city.isCapital ? '#ffffff' : '#cbd5e1'}
                      fontSize={city.isCapital ? 10.5 : 9}
                      fontWeight={city.isCapital ? 'bold' : 'normal'}
                      fontFamily="sans-serif"
                      className="drop-shadow-md select-none"
                    >
                      {city.name}
                    </text>
                  </g>
                );
              })}

              {/* Active Kinetic Strike & Exchange Markers */}
              {visibleEvents.map((ev) => {
                const { x, y } = iranGeoToSvgCoords(ev.lng, ev.lat);
                const isSelected = ev.id === selectedEventId;
                const isHovered = hoveredEvent?.id === ev.id;

                const color =
                  ev.type === 'us_israeli_strike'
                    ? '#ef4444' // Red US / Israeli
                    : ev.type === 'iranian_allied_attack'
                    ? '#3b82f6' // Blue Iranian / Allied
                    : '#94a3b8'; // Grey Other / Maritime

                const pulseId =
                  ev.type === 'us_israeli_strike'
                    ? '#iranRedPulse'
                    : '#iranBluePulse';

                return (
                  <g
                    key={ev.id}
                    className="cursor-pointer group"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEventId(ev.id);
                    }}
                    onMouseEnter={() => setHoveredEvent(ev)}
                    onMouseLeave={() => setHoveredEvent(null)}
                  >
                    {/* Pulsing halo */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 16 : isHovered ? 12 : 8}
                      fill={`url(${pulseId})`}
                      opacity={isSelected ? 0.9 : 0.6}
                    />

                    {/* Ping for selected event */}
                    {isSelected && (
                      <circle
                        cx={x}
                        cy={y}
                        r={8}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2"
                        className="animate-ping"
                      />
                    )}

                    {/* Central strike marker */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 5.5 : 4}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 2 : 1}
                      filter="url(#iranGlow)"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip */}
            {hoveredEvent && (
              <div
                className="absolute z-40 pointer-events-none bg-slate-950/95 border border-slate-700 p-2.5 rounded-lg shadow-xl text-xs max-w-xs transition-opacity duration-150"
                style={{
                  left: Math.min(
                    window?.innerWidth || 500,
                    Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).x - 100)
                  ),
                  top: Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).y - 65),
                }}
              >
                <div className="flex items-center gap-1.5 font-bold text-white">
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
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {hoveredEvent.formattedDate} • {hoveredEvent.location}
                </div>
              </div>
            )}
          </div>

          {/* 3. Interactive Timeline Controller Bar */}
          <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Play / Pause & Speed Controls */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 shadow-md transition ${
                    isPlaying
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                  }`}
                >
                  <span>{isPlaying ? '⏸ Pause' : '▶ Play'}</span>
                </button>

                <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-[11px] font-mono">
                  {[1, 2, 5].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaySpeed(spd)}
                      className={`px-2 py-0.5 rounded-lg transition ${
                        playSpeed === spd
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setSliderVal(0)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white text-xs border border-slate-800 transition font-mono"
                  title="Jump to April 2024"
                >
                  Start
                </button>
                <button
                  type="button"
                  onClick={() => setSliderVal(1000)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white text-xs border border-slate-800 transition font-mono"
                  title="Jump to Current Date (Nov 2026)"
                >
                  Current
                </button>
              </div>

              {/* Current Date Display */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400 font-mono hidden md:inline">
                  Timeline Progress: {Math.round((sliderVal / 1000) * 100)}%
                </span>
                <div className="px-3 py-1 rounded-xl bg-slate-900 border border-slate-700/80 text-cyan-400 font-bold text-sm font-mono shadow-xs">
                  📅 {currentDate.display}
                </div>
              </div>
            </div>

            {/* Slider Input */}
            <div className="relative pt-1">
              <input
                type="range"
                min="0"
                max="1000"
                value={sliderVal}
                onChange={(e) => {
                  setSliderVal(Number(e.target.value));
                  if (isPlaying) setIsPlaying(false);
                }}
                className="w-full h-2.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-hidden"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                <span>01 Apr 2024 (Damascus)</span>
                <span>Oct 2024 (True Promise II)</span>
                <span>2025 (Maritime Friction)</span>
                <span className="text-cyan-400 font-bold">23 Nov 2026 (Today)</span>
              </div>
            </div>

            {/* Quick Milestones Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar">
              <span className="text-[11px] text-slate-500 font-mono shrink-0 mr-1">Milestones:</span>
              {IRAN_TIMELINE_MILESTONES.map((m) => (
                <button
                  key={m.date}
                  type="button"
                  onClick={() => jumpToDate(m.date)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-cyan-400 font-medium whitespace-nowrap transition shrink-0"
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Legend & Filter Toggles */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="font-bold text-slate-300">Map Legend &amp; Filters:</span>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showUsIsraeliStrikes}
                onChange={(e) => setShowUsIsraeliStrikes(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-rose-500 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
              <span>US / Israeli strikes</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showIranianAttacks}
                onChange={(e) => setShowIranianAttacks(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-blue-500 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
              <span>Iranian / allied attacks</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showOtherEvents}
                onChange={(e) => setShowOtherEvents(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-slate-400 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
              <span>Other (maritime / diplomatic / contested)</span>
            </label>
          </div>
        </div>

        {/* 5. Intelligence Dossier: 2-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column (7 cols): Selected Event Dossier & 2026 Turning Points */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase text-slate-400 tracking-wider">
                    Selected Event Intelligence Dossier
                  </span>
                  <h3 className="text-lg font-bold text-white mt-0.5">
                    {activeEvent.title}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    📍 {activeEvent.location} • 📅 {activeEvent.formattedDate}
                  </p>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${
                    activeEvent.type === 'us_israeli_strike'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : activeEvent.type === 'iranian_allied_attack'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                      : 'bg-slate-500/20 text-slate-300 border-slate-500/40'
                  }`}
                >
                  {activeEvent.type.replace(/_/g, ' ').toUpperCase()}
                </span>
              </div>

              <div className="space-y-2 text-sm text-slate-200 leading-relaxed">
                <p>{activeEvent.description}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="bg-slate-950/70 border border-slate-800 p-3 rounded-xl space-y-1">
                  <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                    Strategic Significance
                  </span>
                  <p className="text-slate-200">{activeEvent.strategicSignificance}</p>
                </div>

                {activeEvent.weaponsUsed && (
                  <div className="bg-slate-950/70 border border-slate-800 p-3 rounded-xl space-y-1">
                    <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                      Weapons &amp; Systems Deployed
                    </span>
                    <p className="text-slate-200">{activeEvent.weaponsUsed}</p>
                  </div>
                )}
              </div>

              {activeEvent.verifiedSource && (
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <span>Source Verification:</span>
                  <span className="text-slate-300">{activeEvent.verifiedSource}</span>
                </div>
              )}
            </div>

            {/* Turning Points of the 2026 Conflict & Latest Assessment */}
            <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900 space-y-4">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Turning Points of the 2026 Theater</span>
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-white">28 Feb 2026:</strong> Direct standoff strikes hit hardened nuclear and missile infrastructure across central Iran.
                  </li>
                  <li>
                    <strong className="text-white">7 Apr:</strong> Regional mediation framework initiated through Qatari and international diplomatic channels.
                  </li>
                  <li>
                    <strong className="text-white">14 Jun:</strong> Strategic understandings reached on freedom of navigation through the Strait of Hormuz.
                  </li>
                  <li>
                    <strong className="text-white">Jul–Nov:</strong> Calibrated deterrence endures with surgical strikes targeting drone infrastructure on Qeshm.
                  </li>
                </ul>
              </div>

              <div className="pt-3 border-t border-slate-800">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span>Latest Intelligence (November 2026)</span>
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                  <li>Nuclear consultations continue through Qatari mediators while Washington weighs renewed deterrence options.</li>
                  <li>The New York Times reported US and regional coordination plans following the US midterm elections.</li>
                  <li>Iran has warned against any sovereign airspace violation; the USS Theodore Roosevelt carrier strike group remains positioned in the northern Arabian Sea.</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Events Feed up to Selected Date */}
          <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-800 bg-slate-900 flex flex-col h-[520px]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-white">Events Up to Selected Date</h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  Showing {searchFilteredEvents.length} of {IRAN_CONFLICT_EVENTS.length} milestones
                </p>
              </div>

              <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/60 font-mono text-[11px]">
                {currentDate.iso}
              </span>
            </div>

            {/* Search Filter Box */}
            <div className="my-3">
              <input
                type="text"
                placeholder="Search city, missile, operation..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-hidden focus:border-cyan-500"
              />
            </div>

            {/* Scrollable Event Feed */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              {searchFilteredEvents.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  No events found for this date range or filter.
                </div>
              ) : (
                searchFilteredEvents.map((ev) => {
                  const isSelected = ev.id === selectedEventId;
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      className={`p-3 rounded-xl border transition cursor-pointer ${
                        isSelected
                          ? 'border-cyan-500 bg-cyan-950/30'
                          : 'border-slate-800/80 bg-slate-950/50 hover:bg-slate-800/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              ev.type === 'us_israeli_strike'
                                ? 'bg-rose-500'
                                : ev.type === 'iranian_allied_attack'
                                ? 'bg-blue-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span className="font-bold text-white text-xs line-clamp-1">
                            {ev.title}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono shrink-0 ml-2">
                          {ev.date}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {ev.description}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 6. Context Disclaimer */}
        <footer className="text-center text-xs text-slate-500 border-t border-slate-900 pt-4 pb-8 space-y-1">
          <p>
            Schematic tactical conflict map: Outlines and strike coordinates are compiled from official military statements, UN monitors, and independent satellite telemetry.
          </p>
          <p>© {new Date().getFullYear()} {brandName} • Middle East &amp; Strategic Chokepoints Desk</p>
        </footer>
      </main>
    </div>
  );
}
