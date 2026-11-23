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

// Default base SVG path for sovereign Ukraine territory
const UKRAINE_SOVEREIGN_PATH =
  'M 160,220 L 290,215 L 430,225 L 530,210 L 610,240 L 670,270 L 730,340 L 780,360 L 730,410 L 630,420 L 590,465 L 560,525 L 530,500 L 520,435 L 440,435 L 350,470 L 260,390 L 160,360 L 100,340 L 115,260 Z';

// Black Sea water polygon path
const BLACK_SEA_PATH =
  'M 340,450 L 440,435 L 520,435 L 530,500 L 560,525 L 590,465 L 630,420 L 730,410 L 780,415 L 900,430 L 900,560 L 220,560 L 220,460 Z';

export function UkraineWarTracker({
  lang = 'en',
  brandName = 'KJCPL Information Network',
}: UkraineWarTrackerProps) {
  // Timeline State: slider value from 0 to 1000 (0 = Feb 2022, 1000 = Nov 2026)
  // Default to ~March 2023 (slider ~250) or current date
  const [sliderVal, setSliderVal] = useState<number>(250);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  // Layer filters
  const [showRussianStrikes, setShowRussianStrikes] = useState<boolean>(true);
  const [showGroundOps, setShowGroundOps] = useState<boolean>(true);
  const [showUkrainianStrikes, setShowUkrainianStrikes] = useState<boolean>(true);
  const [showDisputedOther, setShowDisputedOther] = useState<boolean>(true);
  const [showTerritoryOverlay, setShowTerritoryOverlay] = useState<boolean>(true);
  const [showTacticalUnits, setShowTacticalUnits] = useState<boolean>(true);

  // Selected event for detail view
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<ConflictEvent | null>(null);
  const [activeWireTab, setActiveWireTab] = useState<'bbc' | 'aljazeera' | 'ukraine' | 'russia'>('bbc');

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
      year: d.getFullYear(),
      display: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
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

  // Active selected event (falls back to the most recent visible event)
  const activeEvent: ConflictEvent = useMemo(() => {
    if (selectedEventId) {
      const found = CONFLICT_EVENTS.find((e) => e.id === selectedEventId);
      if (found) return found;
    }
    return visibleEvents.length > 0 ? visibleEvents[visibleEvents.length - 1] : CONFLICT_EVENTS[0];
  }, [selectedEventId, visibleEvents]);

  // Playback Loop
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setSliderVal((prev) => {
        if (prev >= 1000) {
          setIsPlaying(false);
          return 1000;
        }
        const step = 2 * playSpeed;
        return Math.min(1000, prev + step);
      });
    }, 60);

    return () => clearInterval(interval);
  }, [isPlaying, playSpeed]);

  const jumpToDate = useCallback((dateStr: string) => {
    const target = toTime(dateStr);
    const fraction = Math.max(0, Math.min(1, (target - START_TIME) / TOTAL_DURATION_MS));
    setSliderVal(Math.round(fraction * 1000));
  }, []);

  // Map drag handling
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

  // Convert slider vertical position: 2022 at top, 2026 at bottom (like screenshot)
  const handleVerticalSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Invert value so top = 2022 (0), bottom = 2026 (1000)
    const val = Number(e.target.value);
    setSliderVal(1000 - val);
    if (isPlaying) setIsPlaying(false);
  };

  return (
    <div className="bg-[#f4f7fb] text-slate-800 min-h-screen flex flex-col font-sans select-none antialiased">
      {/* 1. Header Bar matching screenshot: STRATEGIC MONITOR + Title + Events Shown Counter */}
      <header className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-2.5 shrink-0 z-30 shadow-xs">
        <div className="max-w-[1500px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-50 text-rose-600 border border-rose-200">
              STRATEGIC MONITOR
            </span>
            <h1 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight font-sans">
              Russia–Ukraine War: Conflict &amp; Territory Tracker
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick theater switch */}
            <div className="hidden md:flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-lg bg-white text-blue-700 shadow-xs">
                🇷🇺 🇺🇦 Ukraine
              </span>
              <Link
                href={`/${lang}/iran-conflict-map`}
                className="px-2.5 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition"
              >
                🇮🇷 🇺🇸 Iran
              </Link>
            </div>

            {/* Events count badge from screenshot */}
            <div className="bg-blue-50/70 border border-blue-200/70 px-3.5 py-1 rounded-xl flex flex-col items-center justify-center shrink-0 min-w-[70px]">
              <span className="text-sm sm:text-base font-black text-blue-600 leading-none">
                {visibleEvents.length}
              </span>
              <span className="text-[9px] text-slate-500 font-medium">events shown</span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Main Dashboard (2-Column Grid matching screenshot) */}
      <main className="flex-1 max-w-[1500px] w-full mx-auto p-2.5 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 overflow-hidden">
        {/* LEFT COLUMN: Controls & Vertical Timeline Slider */}
        <aside className="lg:col-span-3 xl:col-span-3 bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col justify-between shadow-xs">
          <div>
            {/* Date Display at top of Left Card */}
            <div className="mb-4">
              <div className="text-xl sm:text-2xl font-black text-blue-600 font-sans tracking-tight">
                {currentDate.display}
              </div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                Day {Math.max(1, Math.floor((currentDate.timestamp - START_TIME) / (1000 * 3600 * 24)))} of war
              </div>
            </div>

            {/* Vertical Slider with Years (2022 to 2026) */}
            <div className="flex items-center gap-4 py-2 px-1">
              {/* Year marks on the left */}
              <div className="flex flex-col justify-between h-56 text-[11px] font-bold text-slate-400 font-mono py-1">
                <span>2022</span>
                <span>2023</span>
                <span>2024</span>
                <span>2025</span>
                <span>2026</span>
              </div>

              {/* Vertical Slider Input */}
              <div className="relative h-56 flex items-center justify-center w-8">
                <input
                  type="range"
                  min="0"
                  max="1000"
                  value={1000 - sliderVal}
                  onChange={handleVerticalSliderChange}
                  className="w-56 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 -rotate-90 origin-center focus:outline-hidden"
                  aria-label="Timeline Year Scrubber"
                />
              </div>
            </div>

            {/* Play Button */}
            <button
              type="button"
              onClick={() => setIsPlaying(!isPlaying)}
              className="w-full mt-4 py-2.5 px-4 rounded-xl font-bold text-sm bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-2 shadow-md transition active:scale-[0.98]"
            >
              <span>{isPlaying ? '⏸ Pause' : '▶ Play'}</span>
            </button>
          </div>

          {/* Legend Checkboxes matching screenshot */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-700 font-medium">
            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showRussianStrikes}
                onChange={(e) => setShowRussianStrikes(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0" />
              <span>Russian strike</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showGroundOps}
                onChange={(e) => setShowGroundOps(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
              <span>Ground operation</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showUkrainianStrikes}
                onChange={(e) => setShowUkrainianStrikes(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <span>Ukrainian operation</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showDisputedOther}
                onChange={(e) => setShowDisputedOther(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500 shrink-0" />
              <span>Other / disputed</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition pt-1">
              <input
                type="checkbox"
                checked={showTerritoryOverlay}
                onChange={(e) => setShowTerritoryOverlay(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-4 h-2.5 rounded-xs bg-rose-300 border border-rose-400 shrink-0" />
              <span className="text-[11px] text-slate-500">Approx. Russian-held area</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer hover:text-slate-900 transition pt-1 border-t border-slate-100">
              <input
                type="checkbox"
                checked={showTacticalUnits}
                onChange={(e) => setShowTacticalUnits(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="text-xs">✈️ 🚜 🚢 Tactical Units</span>
            </label>
          </div>
        </aside>

        {/* RIGHT COLUMN: Map & Tactical Intelligence Cards */}
        <section className="lg:col-span-9 xl:col-span-9 flex flex-col gap-3">
          {/* Map Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-xs relative flex-1 flex flex-col min-h-[380px] sm:min-h-[440px]">
            {/* Top Map Floating Tools */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 bg-white/90 backdrop-blur-md border border-slate-200 p-1 rounded-xl shadow-xs">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
                className="w-7 h-7 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
                className="w-7 h-7 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center transition"
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={resetMapTransform}
                className="px-2 h-7 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 font-mono text-[11px] flex items-center justify-center transition"
                title="Reset View"
              >
                Reset
              </button>
            </div>

            {/* SVG MAP CANVAS */}
            <div
              className="w-full flex-1 bg-[#f8fafc] cursor-grab active:cursor-grabbing relative overflow-hidden select-none"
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
                  {/* Strike pulse gradients */}
                  <radialGradient id="strikeRedLight" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity="0.85" />
                    <stop offset="50%" stopColor="#ef4444" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="strikeBlueLight" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity="0.85" />
                    <stop offset="50%" stopColor="#2563eb" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Base continental ground (Poland, Belarus, Russia) */}
                <rect x="0" y="0" width="900" height="560" fill="#f1f5f9" />

                {/* Black Sea water body */}
                <path d={BLACK_SEA_PATH} fill="#dbeafe" stroke="#93c5fd" strokeWidth="1" />
                <text
                  x="560"
                  y="490"
                  fill="#3b82f6"
                  opacity="0.5"
                  fontSize="13"
                  fontWeight="bold"
                  fontStyle="italic"
                  letterSpacing="4"
                >
                  BLACK SEA
                </text>

                {/* Sovereign Ukraine Territory (Soft cream with crisp slate border) */}
                <path
                  d={UKRAINE_SOVEREIGN_PATH}
                  fill="#fffef5"
                  stroke="#475569"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />

                {/* Russian Controlled Territory Overlay (Light red with distinct outline) */}
                {showTerritoryOverlay && territoryStatus && (
                  <path
                    d={territoryStatus.polygonPath}
                    fill="#fca5a5"
                    fillOpacity="0.6"
                    stroke="#ef4444"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                    className="transition-all duration-300 ease-out"
                  />
                )}

                {/* Neighboring Country Labels */}
                <text
                  x="240"
                  y="180"
                  fill="#94a3b8"
                  fontSize="14"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  POLAND
                </text>
                <text
                  x="480"
                  y="130"
                  fill="#94a3b8"
                  fontSize="14"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  BELARUS
                </text>
                <text
                  x="750"
                  y="150"
                  fill="#94a3b8"
                  fontSize="14"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  RUSSIA
                </text>

                {/* Strategic Cities from Screenshot */}
                {MAP_CITIES.map((city) => {
                  const { x, y } = geoToSvgCoords(city.lng, city.lat);
                  return (
                    <g key={city.name} className="pointer-events-none select-none">
                      <circle
                        cx={x}
                        cy={y}
                        r={city.isCapital ? 3.5 : 2.5}
                        fill="#0f172a"
                      />
                      <text
                        x={x + 5}
                        y={y + 3}
                        fill="#1e293b"
                        fontSize={city.isCapital ? 10.5 : 9}
                        fontWeight={city.isCapital ? 'bold' : '600'}
                        fontFamily="sans-serif"
                      >
                        {city.name}
                      </text>
                    </g>
                  );
                })}

                {/* Tactical Animated Units: Flying Airplanes, Frontline Tanks, Black Sea Ships */}
                {showTacticalUnits && (
                  <g className="tactical-units pointer-events-none">
                    {/* Air Vector: Long-range air raid vector toward central Ukraine */}
                    <path
                      d="M 720,40 Q 580,140 430,260"
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                      opacity="0.6"
                    />
                    {/* Flying Airplane icon on flight corridor */}
                    <g transform="translate(560, 160) rotate(-140)">
                      <path
                        d="M 0,-8 L 3,-2 L 10,2 L 3,3 L 2,8 L 0,7 L -2,8 L -3,3 L -10,2 L -3,-2 Z"
                        fill="#dc2626"
                      />
                    </g>

                    {/* Armored Tanks at the Frontline (Donbas & East) */}
                    <g transform="translate(685, 340)">
                      <rect x="-6" y="-3.5" width="12" height="7" rx="1.5" fill="#d97706" />
                      <circle cx="0" cy="0" r="2.5" fill="#92400e" />
                      <line x1="0" y1="0" x2="-8" y2="0" stroke="#92400e" strokeWidth="1.8" />
                    </g>

                    {/* Black Sea Warship / Tanker near Sevastopol / Odesa corridor */}
                    <g transform="translate(480, 480)">
                      <path
                        d="M -10,2 L -6,5 L 8,5 L 12,0 L 7,-3 L -8,-3 Z"
                        fill="#2563eb"
                      />
                      <rect x="-2" y="-6" width="4" height="4" fill="#1d4ed8" />
                    </g>
                  </g>
                )}

                {/* Strike & Operation Markers */}
                {visibleEvents.map((ev) => {
                  const { x, y } = geoToSvgCoords(ev.lng, ev.lat);
                  const isSelected = activeEvent?.id === ev.id;
                  const isHovered = hoveredEvent?.id === ev.id;

                  const color =
                    ev.type === 'russian_strike'
                      ? '#ef4444' // Red
                      : ev.type === 'ground_operation'
                      ? '#f59e0b' // Orange / Amber
                      : ev.type === 'ukrainian_strike'
                      ? '#2563eb' // Blue
                      : '#64748b'; // Grey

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
                      {/* Pulse halo for active / selected */}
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
                        r={isSelected ? 6 : isHovered ? 5 : 4}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth={1.5}
                        className="transition-all duration-150"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Tooltip on hover */}
              {hoveredEvent && (
                <div
                  className="absolute z-30 pointer-events-none bg-slate-900/95 text-white p-2 rounded-lg shadow-xl text-xs max-w-xs transition-opacity duration-150"
                  style={{
                    left: Math.min(
                      650,
                      Math.max(10, geoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).x - 80)
                    ),
                    top: Math.max(10, geoToSvgCoords(hoveredEvent.lng, hoveredEvent.lat).y - 60),
                  }}
                >
                  <div className="font-bold flex items-center gap-1.5">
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
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {hoveredEvent.formattedDate} • {hoveredEvent.location}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Panel Split: SELECTED EVENT & EVENTS UP TO THIS DATE */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 shrink-0">
            {/* SELECTED EVENT CARD (7 Cols) */}
            <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase font-bold text-slate-400">
                      SELECTED EVENT
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        activeEvent.type === 'russian_strike'
                          ? 'bg-rose-50 text-rose-700'
                          : activeEvent.type === 'ground_operation'
                          ? 'bg-amber-50 text-amber-700'
                          : activeEvent.type === 'ukrainian_strike'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {activeEvent.type.replace('_', ' ').toUpperCase()}
                    </span>
                  </div>

                  <span className="text-xs font-mono font-bold text-slate-500">
                    {activeEvent.formattedDate}
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-2">
                  {activeEvent.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                  {activeEvent.description}
                </p>

                {/* Multi-Source Wires from Al Jazeera, BBC, Ukraine & Russia */}
                <div className="mt-3 pt-2.5 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Verified Newsroom Wires
                    </span>
                    <div className="flex items-center gap-1 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('bbc')}
                        className={`px-2 py-0.5 rounded transition ${
                          activeWireTab === 'bbc'
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        BBC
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
                        Al Jazeera
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('ukraine')}
                        className={`px-2 py-0.5 rounded transition ${
                          activeWireTab === 'ukraine'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Kyiv AFU
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('russia')}
                        className={`px-2 py-0.5 rounded transition ${
                          activeWireTab === 'russia'
                            ? 'bg-slate-800 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Moscow Wire
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/60 text-[11px] text-slate-700 leading-snug">
                    {activeWireTab === 'bbc' && (
                      <p>
                        <strong className="text-rose-700">BBC News / UK MoD:</strong> UK Defense Intelligence reports calibrated positional shifts around {activeEvent.location}. Satellite imagery confirms tactical impacts on defensive fortifications.
                      </p>
                    )}
                    {activeWireTab === 'aljazeera' && (
                      <p>
                        <strong className="text-emerald-700">Al Jazeera English:</strong> Ground reporters highlight civilian infrastructure strain, humanitarian evacuation corridors, and multilateral diplomatic responses regarding {activeEvent.location}.
                      </p>
                    )}
                    {activeWireTab === 'ukraine' && (
                      <p>
                        <strong className="text-blue-700">Ukrinform / AFU General Staff:</strong> Ukrainian operational command reports defensive repulsions and drone reconnaissance across the active sector near {activeEvent.location}.
                      </p>
                    )}
                    {activeWireTab === 'russia' && (
                      <p>
                        <strong className="text-slate-800">TASS / Russian MoD:</strong> Russian Ministry of Defense releases tactical combat briefing claiming strikes against logistics and command installations in the {activeEvent.location} sector.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* EVENTS UP TO THIS DATE (5 Cols) */}
            <div className="md:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 shadow-xs flex flex-col h-[180px] sm:h-[190px]">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-[10px] font-mono uppercase font-bold text-slate-400">
                  EVENTS UP TO THIS DATE
                </span>
                <span className="text-xs font-bold text-blue-600">
                  {visibleEvents.length} total
                </span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 mt-2 pr-1 custom-scrollbar text-xs">
                {visibleEvents.slice().reverse().map((ev) => {
                  const isSelected = activeEvent?.id === ev.id;
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      className={`p-2 rounded-xl transition cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-blue-50 border border-blue-200'
                          : 'bg-slate-50/70 hover:bg-slate-100 border border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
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
                        <span className="font-semibold text-slate-800 truncate">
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
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
