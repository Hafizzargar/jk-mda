'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  CONFLICT_EVENTS,
  TERRITORY_KEYFRAMES,
  TIMELINE_MILESTONES,
  MAP_CITIES,
  geoToSvgCoords,
  getTerritoryForDate,
  type ConflictEvent,
  type TerritoryKeyframe,
} from '@/lib/map/ukraine-conflict-data';

interface UkraineWarTrackerProps {
  lang?: string;
  brandName?: string;
}

// Convert date string YYYY-MM-DD to timestamp in ms
function toTime(dateStr: string): number {
  return new Date(dateStr).getTime();
}

const START_DATE = '2022-02-24';
const END_DATE = '2026-11-23';
const START_TIME = toTime(START_DATE);
const END_TIME = toTime(END_DATE);
const TOTAL_DURATION_MS = END_TIME - START_TIME;

export function UkraineWarTracker({
  lang = 'en',
  brandName = 'KJCPL Information Network',
}: UkraineWarTrackerProps) {
  // Timeline State: slider value from 0 to 1000
  const [sliderVal, setSliderVal] = useState<number>(1000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1); // 1x, 2x, 5x

  // Layer filters
  const [showRussianStrikes, setShowRussianStrikes] = useState<boolean>(true);
  const [showGroundOps, setShowGroundOps] = useState<boolean>(true);
  const [showUkrainianStrikes, setShowUkrainianStrikes] = useState<boolean>(true);
  const [showDisputedOther, setShowDisputedOther] = useState<boolean>(true);
  const [showTerritoryOverlay, setShowTerritoryOverlay] = useState<boolean>(true);

  // Selected event for detail view
  const [selectedEventId, setSelectedEventId] = useState<string | null>(CONFLICT_EVENTS[CONFLICT_EVENTS.length - 1].id);
  const [hoveredEvent, setHoveredEvent] = useState<ConflictEvent | null>(null);
  const [searchFilter, setSearchFilter] = useState<string>('');

  // Map Zoom & Pan State
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Calculate current date based on slider (0 to 1000)
  const currentDate = useMemo(() => {
    const time = START_TIME + (sliderVal / 1000) * TOTAL_DURATION_MS;
    const d = new Date(time);
    return {
      iso: d.toISOString().slice(0, 10),
      timestamp: time,
      display: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      daysIntoWar: Math.max(1, Math.floor((time - START_TIME) / (1000 * 3600 * 24))),
    };
  }, [sliderVal]);

  // Current territory status matching slider date
  const territoryStatus: TerritoryKeyframe = useMemo(() => {
    return getTerritoryForDate(currentDate.iso);
  }, [currentDate.iso]);

  // Filter events up to the selected date
  const visibleEvents = useMemo(() => {
    return CONFLICT_EVENTS.filter((ev) => {
      const eventTime = toTime(ev.date);
      if (eventTime > currentDate.timestamp) return false;

      if (ev.type === 'russian_strike' && !showRussianStrikes) return false;
      if (ev.type === 'ground_operation' && !showGroundOps) return false;
      if (ev.type === 'ukrainian_strike' && !showUkrainianStrikes) return false;
      if (ev.type === 'disputed_other' && !showDisputedOther) return false;

      return true;
    });
  }, [
    currentDate.timestamp,
    showRussianStrikes,
    showGroundOps,
    showUkrainianStrikes,
    showDisputedOther,
  ]);

  // Filtered search list in the sidebar
  const searchFilteredEvents = useMemo(() => {
    const q = searchFilter.toLowerCase().trim();
    if (!q) return visibleEvents;
    return visibleEvents.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        (ev.weaponsUsed && ev.weaponsUsed.toLowerCase().includes(q))
    );
  }, [visibleEvents, searchFilter]);

  // Currently selected event object
  const activeEvent = useMemo(() => {
    return CONFLICT_EVENTS.find((ev) => ev.id === selectedEventId) || CONFLICT_EVENTS[CONFLICT_EVENTS.length - 1];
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
        // Advance smoothly based on speed multiplier
        const step = 2 * playSpeed;
        return Math.min(1000, prev + step);
      });
    }, 50);

    return () => clearInterval(interval);
  }, [isPlaying, playSpeed]);

  // Jump to specific milestone date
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
                  Live Strategic Monitor
                </span>
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  Day {currentDate.daysIntoWar} • 2022–2026
                </span>
              </div>
              <h1 className="text-base sm:text-xl font-bold font-serif text-white tracking-tight mt-0.5">
                Russia–Ukraine War Interactive Conflict &amp; Territory Tracker
              </h1>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="bg-slate-800/60 border border-slate-700/60 px-3 py-1.5 rounded-lg flex items-center gap-2">
              <span className="text-slate-400">Frontline Control:</span>
              <span className="font-bold text-rose-400">~{territoryStatus.occupiedPercentage}%</span>
            </div>
            <div className="bg-slate-800/60 border border-slate-700/60 px-3 py-1.5 rounded-lg flex items-center gap-2">
              <span className="text-slate-400">Major Incidents:</span>
              <span className="font-bold text-cyan-400">{visibleEvents.length} recorded</span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 space-y-5">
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
            className="w-full h-[400px] sm:h-[500px] md:h-[560px] bg-[#0c1322] cursor-grab active:cursor-grabbing relative overflow-hidden select-none"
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
                {/* Radial gradients for attack pulses */}
                <radialGradient id="russianPulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity="0.8" />
                  <stop offset="60%" stopColor="#ef4444" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="ukrainianPulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.8" />
                  <stop offset="60%" stopColor="#3b82f6" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="groundPulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.8" />
                  <stop offset="60%" stopColor="#f59e0b" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
                <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* 1. Surrounding Oceans & Seas (Black Sea & Sea of Azov) */}
              <rect x="0" y="0" width="900" height="560" fill="#0b121e" />

              {/* Black Sea water body */}
              <path
                d="M 280,480 Q 380,460 520,490 T 750,560 L 900,560 L 900,480 L 780,450 L 740,430 L 680,460 L 620,440 L 520,450 L 460,460 L 420,465 L 340,490 Z"
                fill="#07182e"
                stroke="#172e4c"
                strokeWidth="1.5"
              />

              {/* Sea of Azov water body */}
              <path
                d="M 690,400 Q 750,390 800,420 T 780,460 Q 720,450 680,440 Z"
                fill="#071e36"
                stroke="#172e4c"
                strokeWidth="1.2"
              />
              <text x="715" y="425" fill="#38bdf8" opacity="0.3" fontSize="10" fontStyle="italic" textAnchor="middle">
                Sea of Azov
              </text>
              <text x="460" y="520" fill="#38bdf8" opacity="0.3" fontSize="12" fontStyle="italic" textAnchor="middle">
                BLACK SEA
              </text>

              {/* 2. Neighboring Nations Polygons (Subtle Dark styling) */}
              {/* Belarus (North) */}
              <path
                d="M 190,0 L 580,0 L 560,90 L 480,95 L 420,85 L 340,90 L 250,85 L 180,50 Z"
                fill="#131c2d"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="360" y="45" fill="#64748b" opacity="0.5" fontSize="13" fontWeight="bold" letterSpacing="3">
                BELARUS
              </text>

              {/* Russian Federation (East & Northeast) */}
              <path
                d="M 580,0 L 900,0 L 900,460 L 840,400 L 820,330 L 830,260 L 750,170 L 690,140 L 630,110 L 580,0 Z"
                fill="#151e30"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="760" y="70" fill="#64748b" opacity="0.5" fontSize="14" fontWeight="bold" letterSpacing="4">
                RUSSIA
              </text>

              {/* Poland (West) */}
              <path
                d="M 0,0 L 190,0 L 170,120 L 110,230 L 50,320 L 0,360 Z"
                fill="#111827"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="40" y="140" fill="#64748b" opacity="0.4" fontSize="12" fontWeight="bold" letterSpacing="2">
                POLAND
              </text>

              {/* Romania & Moldova (Southwest) */}
              <path
                d="M 0,360 L 110,380 L 220,440 L 280,480 L 320,490 L 240,560 L 0,560 Z"
                fill="#111926"
                stroke="#223249"
                strokeWidth="1"
              />
              <text x="80" y="490" fill="#64748b" opacity="0.4" fontSize="12" fontWeight="bold" letterSpacing="2">
                ROMANIA
              </text>

              {/* 3. Sovereign Ukraine Outline Territory */}
              {/* Ukraine Mainland + Donbas + Southern Seaboard */}
              <path
                d="M 170,120 L 250,85 L 340,90 L 420,85 L 480,95 L 560,90 L 630,110 L 690,140 L 750,170 L 830,260 L 820,330 L 840,400 L 780,420 L 750,390 L 680,410 L 640,440 L 560,450 L 500,455 L 440,450 L 340,480 L 280,460 L 220,430 L 150,360 L 120,290 L 160,200 Z"
                fill="#1b2a3d"
                stroke="#38bdf8"
                strokeWidth="1.8"
                strokeOpacity="0.7"
              />

              {/* Crimean Peninsula Polygon */}
              <path
                d="M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z"
                fill="#1e2e42"
                stroke="#38bdf8"
                strokeWidth="1.4"
                strokeOpacity="0.6"
              />
              <text x="635" y="505" fill="#94a3b8" opacity="0.5" fontSize="9" textAnchor="middle">
                Crimea
              </text>

              {/* Dnipro River Path (Flowing from North to Black Sea) */}
              <path
                d="M 450,90 Q 460,160 455,200 T 510,280 Q 560,330 550,390 T 470,445"
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="2.2"
                strokeOpacity="0.45"
                strokeDasharray="4 2"
              />

              {/* 4. Dynamic Russian-Held / Occupied Territory Overlay */}
              {showTerritoryOverlay && (
                <g className="transition-all duration-300 ease-in-out">
                  <path
                    d={territoryStatus.polygonPath}
                    fill="rgba(239, 68, 68, 0.38)"
                    stroke="#ef4444"
                    strokeWidth="2"
                    strokeDasharray="4 2"
                    className="animate-pulse"
                  />
                  {/* Subtle red hatch pattern indicator for occupied region */}
                  <path
                    d={territoryStatus.polygonPath}
                    fill="url(#hatchPattern)"
                    opacity="0.3"
                  />
                </g>
              )}

              {/* 5. Strategic Cities & Labels */}
              {MAP_CITIES.map((city) => {
                const { x, y } = geoToSvgCoords(city.lng, city.lat);
                return (
                  <g key={city.name} className="pointer-events-none">
                    <circle
                      cx={x}
                      cy={y}
                      r={city.isCapital ? 4.5 : 2.8}
                      fill={city.country === 'Ukraine' ? '#ffffff' : '#94a3b8'}
                      stroke="#0f172a"
                      strokeWidth="1.5"
                    />
                    <text
                      x={x + 6}
                      y={y + 3}
                      fill={city.isCapital ? '#ffffff' : '#cbd5e1'}
                      fontSize={city.isCapital ? 11 : 9.5}
                      fontWeight={city.isCapital ? 'bold' : 'normal'}
                      fontFamily="sans-serif"
                      className="drop-shadow-md select-none"
                    >
                      {city.name}
                    </text>
                  </g>
                );
              })}

              {/* 6. Active Military Conflict Events / Strike Markers */}
              {visibleEvents.map((ev) => {
                const { x, y } = geoToSvgCoords(ev.lng, ev.lat);
                const isSelected = ev.id === selectedEventId;
                const isHovered = hoveredEvent?.id === ev.id;

                let color = '#ef4444'; // Red Russian Strike
                let pulseId = '#russianPulse';
                if (ev.type === 'ground_operation') {
                  color = '#f59e0b'; // Amber Ground Op
                  pulseId = '#groundPulse';
                } else if (ev.type === 'ukrainian_strike') {
                  color = '#3b82f6'; // Blue Ukrainian Strike
                  pulseId = '#ukrainianPulse';
                } else if (ev.type === 'disputed_other') {
                  color = '#94a3b8'; // Grey Disputed
                }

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
                    {/* Glowing pulse ring */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 16 : isHovered ? 12 : 8}
                      fill={`url(${pulseId})`}
                      opacity={isSelected ? 0.9 : 0.6}
                    />

                    {/* Outer border for active selection */}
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

                    {/* Central marker dot */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 5.5 : 4}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 2 : 1}
                      filter="url(#glow)"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Map Hover Tooltip */}
            {hoveredEvent && (
              <div
                className="absolute z-40 pointer-events-none bg-slate-950/95 border border-slate-700 p-2.5 rounded-lg shadow-xl text-xs max-w-xs transition-opacity duration-150"
                style={{
                  left: Math.min(window?.innerWidth || 500, Math.max(10, geoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).x - 100)),
                  top: Math.max(10, geoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).y - 65),
                }}
              >
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      hoveredEvent.type === 'russian_strike'
                        ? 'bg-rose-500'
                        : hoveredEvent.type === 'ground_operation'
                        ? 'bg-amber-500'
                        : hoveredEvent.type === 'ukrainian_strike'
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

                {/* Speed toggle */}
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
                  title="Jump to Start (Feb 2022)"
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

              {/* Formatted Date & Territorial Occupancy Badge */}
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
                <span>24 Feb 2022 (Invasion)</span>
                <span>Nov 2022 (Kherson)</span>
                <span>May 2023 (Bakhmut)</span>
                <span>Aug 2024 (Kursk)</span>
                <span className="text-cyan-400 font-bold">23 Nov 2026 (Today)</span>
              </div>
            </div>

            {/* Quick Milestones Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar">
              <span className="text-[11px] text-slate-500 font-mono shrink-0 mr-1">Milestones:</span>
              {TIMELINE_MILESTONES.map((m) => (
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

        {/* 4. Legend & Layer Filter Toggles */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="font-bold text-slate-300">Map Legend &amp; Filters:</span>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showRussianStrikes}
                onChange={(e) => setShowRussianStrikes(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-rose-500 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
              <span>Russian strike on Ukraine</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showGroundOps}
                onChange={(e) => setShowGroundOps(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-amber-500 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
              <span>Ground operation / capture</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showUkrainianStrikes}
                onChange={(e) => setShowUkrainianStrikes(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-blue-500 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
              <span>Ukrainian strike / operation</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showDisputedOther}
                onChange={(e) => setShowDisputedOther(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-slate-400 focus:ring-0"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
              <span>Other / disputed</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-white transition">
              <input
                type="checkbox"
                checked={showTerritoryOverlay}
                onChange={(e) => setShowTerritoryOverlay(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-rose-500 focus:ring-0"
              />
              <span className="w-3.5 h-2 rounded bg-rose-500/50 border border-rose-500 inline-block" />
              <span>Approx. Russian-held area ({territoryStatus.occupiedPercentage}%)</span>
            </label>
          </div>
        </div>

        {/* 5. Intelligence Dossier: 2-Column Split (Selected Event & Historical Feed) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column (7 cols): Selected Event Tactical Dossier */}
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
                    activeEvent.type === 'russian_strike'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : activeEvent.type === 'ground_operation'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : activeEvent.type === 'ukrainian_strike'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                      : 'bg-slate-500/20 text-slate-300 border-slate-500/40'
                  }`}
                >
                  {activeEvent.type.replace('_', ' ').toUpperCase()}
                </span>
              </div>

              {/* Event Description */}
              <div className="space-y-2 text-sm text-slate-200 leading-relaxed">
                <p>{activeEvent.description}</p>
              </div>

              {/* Tactical Assessment Grid */}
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

              {/* Verified Source */}
              {activeEvent.verifiedSource && (
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <span>Source Verification:</span>
                  <span className="text-slate-300">{activeEvent.verifiedSource}</span>
                </div>
              )}
            </div>

            {/* Latest Strategic Developments Card */}
            <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900 space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <span>Latest Developments (November 2026)</span>
              </h4>
              <ul className="space-y-2 text-xs text-slate-300 list-disc pl-4 leading-relaxed">
                <li>
                  <strong className="text-white">Trilateral Diplomacy:</strong> Consultations in Abu Dhabi addressed energy infrastructure protection and humanitarian guarantees while core territorial disputes remain unresolved.
                </li>
                <li>
                  <strong className="text-white">Frontline Dynamics:</strong> Positional warfare persists along the Pokrovsk-Kurakhove axis and Kupiansk sectors with extensive FPV drone mutual denial.
                </li>
                <li>
                  <strong className="text-white">Deep Strike Exchange:</strong> Ukraine targets logistical and energy hubs in southern Russia, while Russian aerospace forces maintain stand-off glide-bomb strikes against fortified strongpoints.
                </li>
                <li>
                  <strong className="text-white">Nuclear Safety:</strong> Zaporizhzhia Nuclear Power Plant remains under permanent IAEA monitoring teams amidst off-site power grid stabilization.
                </li>
              </ul>
            </div>
          </div>

          {/* Right Column (5 cols): Events Feed up to Selected Date */}
          <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-800 bg-slate-900 flex flex-col h-[520px]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-white">Events Up to Selected Date</h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  Showing {searchFilteredEvents.length} of {CONFLICT_EVENTS.length} milestones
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
                              ev.type === 'russian_strike'
                                ? 'bg-rose-500'
                                : ev.type === 'ground_operation'
                                ? 'bg-amber-500'
                                : ev.type === 'ukrainian_strike'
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
            Schematic tactical conflict map: Outlines and territorial shaded zones are approximate representations compiled from public dispatches, UN reports, and independent conflict monitors.
          </p>
          <p>© {new Date().getFullYear()} {brandName} • Global Affairs &amp; Conflict Telemetry Desk</p>
        </footer>
      </main>
    </div>
  );
}
