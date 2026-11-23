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
const END_DATE = '2026-11-23';
const START_TIME = toTime(START_DATE);
const END_TIME = toTime(END_DATE);
const TOTAL_DURATION_MS = END_TIME - START_TIME;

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
    <div className="h-full max-h-full overflow-hidden flex flex-col font-sans selection:bg-cyan-500 selection:text-black bg-slate-950 text-slate-100">
      {/* 1. Header Bar (Only rendered if standalone, not in hub) */}
      {!hideHeader && (
        <header className="border-b border-slate-800/80 bg-slate-900/90 px-4 py-2 shrink-0 z-40 flex items-center justify-between">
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
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  Middle East Theater
                </span>
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  Apr 2024 – Nov 2026
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-bold text-white tracking-tight mt-0.5">
                Iran–US–Israel Conflict: Key Strikes Map
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <div className="bg-slate-800/60 border border-slate-700/60 px-2.5 py-1 rounded-lg">
              <span className="text-slate-400">Phase:</span>{' '}
              <span className="font-bold text-amber-400">High Deterrence</span>
            </div>
            <div className="bg-slate-800/60 border border-slate-700/60 px-2.5 py-1 rounded-lg">
              <span className="font-bold text-cyan-400">{visibleEvents.length} recorded</span>
            </div>
          </div>
        </header>
      )}

      {/* 2. Main Content: Strict Viewport Fit (No window scroll) */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col p-2 sm:p-2.5 gap-2">
        {/* Map Canvas Card: Flex-1 takes all vertical space */}
        <div className="flex-1 min-h-0 relative rounded-xl border border-slate-800 bg-[#0c1424] overflow-hidden shadow-xl flex flex-col">
          {/* Floating Date & Zoom Controls */}
          <div className="absolute top-2 left-2 right-2 z-30 flex items-center justify-between pointer-events-none">
            <div className="bg-slate-950/90 backdrop-blur-md border border-slate-800 px-2.5 py-1 rounded-lg shadow-md pointer-events-auto flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-300">Date Viewed:</span>
              <span className="text-xs font-mono font-bold text-cyan-400">
                {currentDate.display}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-slate-950/90 backdrop-blur-md border border-slate-800 p-0.5 rounded-lg shadow-md pointer-events-auto">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center transition"
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={resetMapTransform}
                className="px-1.5 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] flex items-center justify-center transition"
                title="Reset View"
              >
                Reset
              </button>
            </div>
          </div>

          {/* SVG Map Canvas */}
          <div
            className="w-full flex-1 cursor-grab active:cursor-grabbing relative overflow-hidden select-none"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <svg
              viewBox="0 0 900 520"
              preserveAspectRatio="xMidYMid meet"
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
              </defs>

              {/* Background Oceans & Seas */}
              <rect x="0" y="0" width="900" height="520" fill="#09111e" />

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

              {/* Persian Gulf */}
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
                d="M 680,470 Q 750,490 820,520 L 760,520 Q 690,510 650,490 Z"
                fill="#081e37"
                stroke="#172e4c"
                strokeWidth="1"
              />
              <text x="640" y="495" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic">
                Gulf of Oman
              </text>

              {/* Turkey */}
              <path
                d="M 90,0 L 400,0 L 360,150 L 220,160 L 110,140 Z"
                fill="#131b2c"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="240" y="105" fill="#64748b" opacity="0.4" fontSize="12" fontWeight="bold" letterSpacing="3">
                TURKEY
              </text>

              {/* Iraq */}
              <path
                d="M 220,160 L 360,150 L 410,240 L 450,320 L 410,380 L 300,320 L 250,220 Z"
                fill="#111827"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="320" y="280" fill="#64748b" opacity="0.4" fontSize="13" fontWeight="bold" letterSpacing="4">
                IRAQ
              </text>

              {/* Saudi Arabia */}
              <path
                d="M 120,340 L 300,320 L 410,380 L 460,430 L 530,470 L 480,520 L 120,520 Z"
                fill="#101825"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="410" y="495" fill="#64748b" opacity="0.4" fontSize="13" fontWeight="bold" letterSpacing="4">
                SAUDI ARABIA
              </text>

              {/* IRAN Sovereign Territory */}
              <path
                d="M 350,55 L 430,40 L 490,70 L 520,135 L 590,140 L 680,160 L 760,190 L 810,250 L 800,340 L 850,410 L 790,460 L 730,480 L 670,470 L 640,430 L 570,410 L 520,380 L 460,320 L 410,240 L 360,150 L 340,95 Z"
                fill="#312a1a"
                stroke="#786a3d"
                strokeWidth="1.8"
              />
              <text x="560" y="235" fill="#a89a66" opacity="0.6" fontSize="18" fontWeight="bold" letterSpacing="6">
                IRAN
              </text>

              {/* Cities */}
              {IRAN_MAP_CITIES.map((city) => {
                const { x, y } = iranGeoToSvgCoords(city.lng, city.lat);
                return (
                  <g key={city.name} className="pointer-events-none select-none">
                    <circle
                      cx={x}
                      cy={y}
                      r={city.isCapital ? 3.5 : 2.5}
                      fill={city.country === 'Iran' ? '#fde047' : '#94a3b8'}
                      stroke="#0f172a"
                      strokeWidth="1.2"
                    />
                    <text
                      x={x + 5}
                      y={y + 3}
                      fill={city.isCapital ? '#ffffff' : '#cbd5e1'}
                      fontSize={city.isCapital ? 10 : 8.5}
                      fontWeight={city.isCapital ? 'bold' : 'normal'}
                      fontFamily="sans-serif"
                    >
                      {city.name}
                    </text>
                  </g>
                );
              })}

              {/* Active Strike Markers */}
              {visibleEvents.map((ev) => {
                const { x, y } = iranGeoToSvgCoords(ev.lng, ev.lat);
                const isSelected = ev.id === selectedEventId;
                const isHovered = hoveredEvent?.id === ev.id;

                const color =
                  ev.type === 'us_israeli_strike'
                    ? '#ef4444'
                    : ev.type === 'iranian_allied_attack'
                    ? '#3b82f6'
                    : '#94a3b8';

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
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 14 : isHovered ? 10 : 7}
                      fill={color}
                      opacity={isSelected ? 0.4 : 0.25}
                      className={isSelected ? 'animate-ping' : ''}
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 5.5 : 4}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 2 : 1}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip */}
            {hoveredEvent && (
              <div
                className="absolute z-40 pointer-events-none bg-slate-950/95 border border-slate-700 p-2 rounded-lg shadow-xl text-xs max-w-xs transition-opacity duration-150"
                style={{
                  left: Math.min(
                    650,
                    Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).x - 80)
                  ),
                  top: Math.max(10, iranGeoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).y - 55),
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
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {hoveredEvent.formattedDate} • {hoveredEvent.location}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Timeline Controller Bar (Compact) */}
          <div className="px-3 py-2 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-sm transition ${
                  isPlaying
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-cyan-500 text-slate-950'
                }`}
              >
                <span>{isPlaying ? '⏸ Pause' : '▶ Play'}</span>
              </button>

              <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[10px] font-mono">
                {[1, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaySpeed(spd)}
                    className={`px-1.5 py-0.5 rounded transition ${
                      playSpeed === spd ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {/* Slider */}
            <div className="flex-1 max-w-xl mx-2">
              <input
                type="range"
                min="0"
                max="1000"
                value={sliderVal}
                onChange={(e) => {
                  setSliderVal(Number(e.target.value));
                  if (isPlaying) setIsPlaying(false);
                }}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-hidden"
              />
            </div>

            {/* Filter checkboxes */}
            <div className="hidden lg:flex items-center gap-3 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showUsIsraeliStrikes}
                  onChange={(e) => setShowUsIsraeliStrikes(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-800 text-rose-500 w-3 h-3"
                />
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>US/Israel</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showIranianAttacks}
                  onChange={(e) => setShowIranianAttacks(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-800 text-blue-500 w-3 h-3"
                />
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                <span>Iran/Allied</span>
              </label>
            </div>
          </div>
        </div>

        {/* Bottom Split Dossier: Fixed ~140px, NO outer scroll! */}
        <div className="h-[140px] shrink-0 grid grid-cols-12 gap-2.5">
          {/* Selected Event Dossier (7 Cols) */}
          <div className="col-span-12 md:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden">
            <div>
              <div className="flex items-center justify-between pb-1 border-b border-slate-800 text-[10px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono uppercase font-bold text-slate-400">
                    SELECTED DOSSIER
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded font-bold ${
                      activeEvent.type === 'us_israeli_strike'
                        ? 'bg-rose-500/20 text-rose-300'
                        : activeEvent.type === 'iranian_allied_attack'
                        ? 'bg-blue-500/20 text-blue-300'
                        : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {activeEvent.type.replace(/_/g, ' ').toUpperCase()}
                  </span>
                </div>
                <span className="font-mono text-slate-400">{activeEvent.formattedDate}</span>
              </div>

              <h3 className="text-xs sm:text-sm font-bold text-white mt-1 truncate">
                {activeEvent.title}
              </h3>
              <p className="text-[11px] text-slate-300 line-clamp-1 leading-snug">
                {activeEvent.description}
              </p>
            </div>

            <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
              <span className="truncate max-w-[70%]">
                <strong className="text-slate-300">Impact:</strong> {activeEvent.strategicSignificance}
              </span>
              <span className="text-cyan-400 font-mono shrink-0">Verified Telemetry</span>
            </div>
          </div>

          {/* Events Feed (5 Cols) with internal scroll */}
          <div className="col-span-12 md:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden">
            <div className="flex items-center justify-between pb-1 border-b border-slate-800 text-[10px]">
              <span className="font-mono uppercase font-bold text-slate-400">
                EVENTS UP TO SELECTED DATE
              </span>
              <span className="font-mono text-cyan-400 font-bold">{searchFilteredEvents.length} strikes</span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 mt-1 pr-1 custom-scrollbar text-xs">
              {searchFilteredEvents.map((ev) => {
                const isSelected = ev.id === selectedEventId;
                return (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedEventId(ev.id)}
                    className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? 'bg-cyan-950/60 border border-cyan-700 text-white'
                        : 'bg-slate-950/60 hover:bg-slate-800 border border-slate-800/80 text-slate-300'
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
                      <span className="font-semibold text-[11px] truncate">{ev.title}</span>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 shrink-0">{ev.date}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
