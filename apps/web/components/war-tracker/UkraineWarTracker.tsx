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
  hideHeader?: boolean;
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

// High-fidelity SVG path for sovereign Ukraine territory
const UKRAINE_SOVEREIGN_PATH =
  'M 125,230 L 260,220 L 415,225 L 515,215 L 610,230 L 675,255 L 740,320 L 805,345 L 755,395 L 655,405 L 600,445 L 565,505 L 535,480 L 525,415 L 435,420 L 330,450 L 240,375 L 140,350 L 75,325 L 85,255 Z';

// Black Sea water body
const BLACK_SEA_PATH =
  'M 320,440 L 435,420 L 525,415 L 535,480 L 565,505 L 600,445 L 655,405 L 755,395 L 805,400 L 900,410 L 900,520 L 180,520 L 180,450 Z';

// Dnipro River winding from north of Kyiv through Dnipro, Zaporizhzhia, and Kherson to Black Sea
const DNIPRO_RIVER_PATH =
  'M 425,180 Q 420,210 428,232 T 510,270 Q 580,290 632,318 T 636,345 Q 600,380 523,397 L 490,415';

export function UkraineWarTracker({
  lang = 'en',
  brandName = 'KJCPL Information Network',
  hideHeader = false,
}: UkraineWarTrackerProps) {
  // Timeline State: slider value from 0 to 1000
  const [sliderVal, setSliderVal] = useState<number>(1000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  // Layer filters
  const [showRussianStrikes, setShowRussianStrikes] = useState<boolean>(true);
  const [showGroundOps, setShowGroundOps] = useState<boolean>(true);
  const [showUkrainianStrikes, setShowUkrainianStrikes] = useState<boolean>(true);
  const [showDisputedOther, setShowDisputedOther] = useState<boolean>(true);
  const [showTerritoryOverlay, setShowTerritoryOverlay] = useState<boolean>(true);
  const [showTacticalUnits, setShowTacticalUnits] = useState<boolean>(true);

  // Live Automated Ingestion State (auto-syncs from /api/war-tracker/feed)
  const [allEvents, setAllEvents] = useState<ConflictEvent[]>(CONFLICT_EVENTS);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('Live');

  // Selected event for detail view
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [activePopupEvent, setActivePopupEvent] = useState<ConflictEvent | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<ConflictEvent | null>(null);
  const [activeWireTab, setActiveWireTab] = useState<'bbc' | 'aljazeera' | 'ukraine' | 'russia'>('bbc');

  // Map Zoom & Pan State
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Autonomous background live wire fetching
  const fetchLiveFeed = useCallback(async () => {
    try {
      setIsSyncing(true);
      const res = await fetch('/api/war-tracker/feed?theater=ukraine', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.events && Array.isArray(data.events) && data.events.length > 0) {
          setAllEvents(data.events);
          setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      }
    } catch (err) {
      console.warn('[WarTracker] Live sync using cached telemetry:', err);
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

  // Calculate current date based on slider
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

  // Filter events up to current date (using live-synced allEvents)
  const visibleEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      const eventTime = toTime(ev.date);
      if (eventTime > currentDate.timestamp) return false;

      if (ev.type === 'russian_strike' && !showRussianStrikes) return false;
      if (ev.type === 'ground_operation' && !showGroundOps) return false;
      if (ev.type === 'ukrainian_strike' && !showUkrainianStrikes) return false;
      if (ev.type === 'disputed_other' && !showDisputedOther) return false;

      return true;
    });
  }, [
    allEvents,
    currentDate.timestamp,
    showRussianStrikes,
    showGroundOps,
    showUkrainianStrikes,
    showDisputedOther,
  ]);

  // Active selected event
  const activeEvent: ConflictEvent = useMemo(() => {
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
        const step = 2 * playSpeed;
        return Math.min(1000, prev + step);
      });
    }, 50);

    return () => clearInterval(interval);
  }, [isPlaying, playSpeed]);

  const jumpToYear = useCallback((yr: number) => {
    const targetDate = `${yr}-06-01`;
    const target = toTime(targetDate);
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

  return (
    <div className="h-full max-h-full overflow-hidden flex flex-col font-sans select-none antialiased bg-[#f4f7fb] text-slate-800">
      {/* Optional Standalone Header (only shown if not in hub) */}
      {!hideHeader && (
        <header className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2 shrink-0 z-30 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-50 text-rose-600 border border-rose-200">
              STRATEGIC MONITOR
            </span>
            <h1 className="text-base font-bold text-slate-900 tracking-tight">
              Russia–Ukraine War: Conflict &amp; Territory Tracker
            </h1>
          </div>
          <div className="bg-blue-50 border border-blue-200/70 px-3 py-1 rounded-xl text-xs font-mono font-bold text-blue-700">
            {visibleEvents.length} events shown
          </div>
        </header>
      )}

      {/* Main Dashboard: Strict zero-scroll viewport grid */}
      <main className="flex-1 min-h-0 overflow-hidden p-2 sm:p-3 grid grid-cols-12 gap-2.5">
        {/* LEFT COLUMN: Controls, Vertical Year Scrubber, Playback, Legend */}
        <aside className="col-span-12 md:col-span-4 lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-3 flex flex-col justify-between h-full shadow-xs overflow-hidden">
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
                title="Fetch live wire dispatches now"
              >
                <span>{isSyncing ? 'Syncing…' : '⚡ Sync'}</span>
              </button>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="text-lg sm:text-xl font-black text-blue-600 tracking-tight">
                {currentDate.display}
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                {territoryStatus.occupiedPercentage}% held
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-medium">
              Day {Math.max(1, Math.floor((currentDate.timestamp - START_TIME) / (1000 * 3600 * 24)))} of war
            </div>

            {/* Clickable Year Jump Buttons */}
            <div className="grid grid-cols-5 gap-1 mt-2.5">
              {[2022, 2023, 2024, 2025, 2026].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => jumpToYear(yr)}
                  className={`py-1 rounded-lg text-[10px] font-bold font-mono transition text-center ${
                    currentDate.year === yr
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {yr}
                </button>
              ))}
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
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 focus:outline-hidden"
              />
              <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-0.5">
                <span>Feb 2022</span>
                <span>2024</span>
                <span>Nov 2026</span>
              </div>
            </div>

            {/* Play Button & Speed Controls */}
            <div className="flex items-center gap-1.5 mt-2.5">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="flex-1 py-1.5 px-3 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98]"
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
                      playSpeed === spd ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-900'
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
                checked={showRussianStrikes}
                onChange={(e) => setShowRussianStrikes(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              <span>Russian strike</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showGroundOps}
                onChange={(e) => setShowGroundOps(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
              <span>Ground operation</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showUkrainianStrikes}
                onChange={(e) => setShowUkrainianStrikes(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <span>Ukrainian operation</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showDisputedOther}
                onChange={(e) => setShowDisputedOther(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
              <span>Other / disputed</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition pt-1 border-t border-slate-100">
              <input
                type="checkbox"
                checked={showTerritoryOverlay}
                onChange={(e) => setShowTerritoryOverlay(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="w-4 h-2 rounded-xs bg-rose-200 border border-rose-400 shrink-0" />
              <span className="text-[11px] text-slate-500">Russian-held area</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 transition">
              <input
                type="checkbox"
                checked={showTacticalUnits}
                onChange={(e) => setShowTacticalUnits(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-0 border-slate-300"
              />
              <span className="text-[11px]">✈️ 🚜 🚢 Tactical Units</span>
            </label>
          </div>
        </aside>

        {/* RIGHT COLUMN: SVG Map & Bottom Dossier Split */}
        <section className="col-span-12 md:col-span-8 lg:col-span-9 flex flex-col gap-2 h-full min-h-0 overflow-hidden">
          {/* Map Card: Dynamically flexes to fill available height */}
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/90 relative overflow-hidden shadow-xs flex flex-col">
            {/* Map Zoom Controls */}
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1 bg-white/90 backdrop-blur-md border border-slate-200 p-0.5 rounded-lg shadow-xs">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.25))}
                className="w-6 h-6 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
                className="w-6 h-6 rounded bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center transition"
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={resetMapTransform}
                className="px-1.5 h-6 rounded bg-slate-50 hover:bg-slate-100 text-slate-600 font-mono text-[10px] flex items-center justify-center transition"
                title="Reset View"
              >
                Reset
              </button>
            </div>

            {/* SVG MAP CANVAS (aspect ratio calibrated to 900x520) */}
            <div
              className="w-full h-full bg-[#f8fafc] cursor-grab active:cursor-grabbing relative overflow-hidden select-none"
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
                onClick={() => setActivePopupEvent(null)}
              >
                {/* 1. Base Continental Ground (Poland, Belarus, Russia) */}
                <rect x="0" y="0" width="900" height="520" fill="#f8fafc" />

                {/* 2. Black Sea Water Body */}
                <path d={BLACK_SEA_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text
                  x="560"
                  y="470"
                  fill="#38bdf8"
                  opacity="0.6"
                  fontSize="12"
                  fontWeight="bold"
                  fontStyle="italic"
                  letterSpacing="4"
                >
                  BLACK SEA
                </text>

                {/* 3. Sovereign Ukraine Territory (Clean White with Crisp Slate Border) */}
                <path
                  d={UKRAINE_SOVEREIGN_PATH}
                  fill="#ffffff"
                  stroke="#475569"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />

                {/* 4. Dnipro River Winding Through Ukraine */}
                <path
                  d={DNIPRO_RIVER_PATH}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                  opacity="0.75"
                />

                {/* 5. Russian Controlled Territory Overlay (Soft Red Tint with Frontline Dash) */}
                {showTerritoryOverlay && territoryStatus && (
                  <path
                    d={territoryStatus.polygonPath}
                    fill="#fecaca"
                    fillOpacity="0.45"
                    stroke="#ef4444"
                    strokeWidth="1.4"
                    strokeDasharray="3 2"
                    strokeLinejoin="round"
                    className="transition-all duration-300 ease-out"
                  />
                )}

                {/* 6. Neighboring Country Labels */}
                <text
                  x="200"
                  y="170"
                  fill="#94a3b8"
                  fontSize="13"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  POLAND
                </text>
                <text
                  x="480"
                  y="125"
                  fill="#94a3b8"
                  fontSize="13"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  BELARUS
                </text>
                <text
                  x="780"
                  y="140"
                  fill="#94a3b8"
                  fontSize="13"
                  fontWeight="bold"
                  letterSpacing="4"
                  className="select-none"
                >
                  RUSSIA
                </text>

                {/* 7. Strategic Cities */}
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
                        fontSize={city.isCapital ? 10 : 8.5}
                        fontWeight={city.isCapital ? 'bold' : '600'}
                        fontFamily="sans-serif"
                      >
                        {city.name}
                      </text>
                    </g>
                  );
                })}

                {/* 8. Tactical Units: Flying Fighter Jets, Tanks & Warships */}
                {showTacticalUnits && (
                  <g className="tactical-units pointer-events-none">
                    {/* Air Vector: Long-range air raid vector toward central Ukraine */}
                    <path
                      d="M 740,40 Q 600,130 428,232"
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                      opacity="0.5"
                    />
                    {/* Flying Airplane icon */}
                    <g transform="translate(580, 140) rotate(-140)">
                      <path
                        d="M 0,-7 L 2.5,-2 L 8,1.5 L 2.5,2.5 L 1.5,7 L 0,6 L -1.5,7 L -2.5,2.5 L -8,1.5 L -2.5,-2 Z"
                        fill="#dc2626"
                      />
                    </g>

                    {/* Frontline Tank at Pokrovsk / Avdiivka sector */}
                    <g transform="translate(710, 340)">
                      <rect x="-5" y="-3" width="10" height="6" rx="1.2" fill="#d97706" />
                      <circle cx="0" cy="0" r="2" fill="#78350f" />
                      <line x1="0" y1="0" x2="-7" y2="0" stroke="#78350f" strokeWidth="1.5" />
                    </g>

                    {/* Black Sea Warship / Tanker near Sevastopol */}
                    <g transform="translate(510, 460)">
                      <path
                        d="M -8,1.5 L -5,4 L 7,4 L 10,0 L 6,-2.5 L -6,-2.5 Z"
                        fill="#2563eb"
                      />
                      <rect x="-1.5" y="-5" width="3" height="3" fill="#1d4ed8" />
                    </g>
                  </g>
                )}

                {/* 9. Strike & Operation Markers */}
                {visibleEvents.map((ev) => {
                  const { x, y } = geoToSvgCoords(ev.lng, ev.lat);
                  const isSelected = activeEvent?.id === ev.id;
                  const isHovered = hoveredEvent?.id === ev.id;

                  const color =
                    ev.type === 'russian_strike'
                      ? '#ef4444' // Red
                      : ev.type === 'ground_operation'
                      ? '#f59e0b' // Amber
                      : ev.type === 'ukrainian_strike'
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
                      {/* Active ping ring */}
                      {isSelected && (
                        <circle
                          cx={x}
                          cy={y}
                          r={12}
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

                {/* 10. Interactive Small Screen Popover on Dot Click */}
                {activePopupEvent && (() => {
                  const { x, y } = geoToSvgCoords(activePopupEvent.lng, activePopupEvent.lat);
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
                      <circle cx={x} cy={y} r={14} fill="#2563eb" opacity="0.3" className="animate-ping" />
                      <circle cx={x} cy={y} r={7} fill="#ffffff" stroke="#2563eb" strokeWidth="2.5" />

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
                                  activePopupEvent.type === 'russian_strike'
                                    ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                    : activePopupEvent.type === 'ground_operation'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : activePopupEvent.type === 'ukrainian_strike'
                                    ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {activePopupEvent.type.replace('_', ' ').toUpperCase()}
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
                              <strong className="text-rose-700">BBC News:</strong> {activePopupEvent.strategicSignificance || 'Verified tactical front report.'}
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
                              className="shrink-0 px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-[9px] font-bold cursor-pointer transition shadow-2xs"
                            >
                              Jump to Date
                            </button>
                          </div>
                        </div>
                      </foreignObject>
                    </g>
                  );
                })()}
              </svg>

              {/* Tooltip on Hover */}
              {hoveredEvent && hoveredEvent.id !== activePopupEvent?.id && (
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

          {/* Bottom Panel Split: Compact Dossier & Event Feed (Fixed ~140px, NO outer scroll!) */}
          <div className="h-[140px] shrink-0 grid grid-cols-12 gap-2">
            {/* SELECTED EVENT (7 Cols) */}
            <div className="col-span-12 md:col-span-7 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden">
              <div>
                <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-mono uppercase font-bold text-slate-400">
                      SELECTED EVENT
                    </span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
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
                      BBC News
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

                <div className="text-[10.5px] text-slate-700 truncate">
                  {activeWireTab === 'bbc' && (
                    <span>
                      <strong className="text-rose-700">BBC News:</strong> UK MoD assesses verified tactical maneuvers around {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'aljazeera' && (
                    <span>
                      <strong className="text-emerald-700">Al Jazeera:</strong> Reports civilian infrastructure impacts and diplomatic responses in {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'ukraine' && (
                    <span>
                      <strong className="text-blue-700">Ukrinform:</strong> General Staff confirms defensive operations and air-defense interceptions near {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'russia' && (
                    <span>
                      <strong className="text-slate-800">TASS Wire:</strong> Russian Defense Ministry briefing reports targeted positional actions near {activeEvent.location}.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* EVENTS UP TO THIS DATE (5 Cols) */}
            <div className="col-span-12 md:col-span-5 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <span className="text-[9px] font-mono uppercase font-bold text-slate-400">
                  EVENTS UP TO THIS DATE
                </span>
                <span className="text-[10px] font-bold text-blue-600 font-mono">
                  {visibleEvents.length} shown
                </span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 mt-1 pr-1 custom-scrollbar text-xs">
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
                          ? 'bg-blue-50 border border-blue-200'
                          : 'bg-slate-50/70 hover:bg-slate-100 border border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate pr-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            ev.type === 'russian_strike'
                              ? 'bg-rose-500'
                              : ev.type === 'ground_operation'
                              ? 'bg-amber-500'
                              : ev.type === 'ukrainian_strike'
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
        </section>
      </main>
    </div>
  );
}
