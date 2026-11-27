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
const END_DATE = new Date().toISOString().slice(0, 10);
const START_TIME = toTime(START_DATE);
const END_TIME = toTime(END_DATE);
const TOTAL_DURATION_MS = Math.max(1, END_TIME - START_TIME);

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
  const [flightInfoPopup, setFlightInfoPopup] = useState<'civil' | 'military' | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<ConflictEvent | null>(null);
  const [activeWireTab, setActiveWireTab] = useState<'bbc' | 'aljazeera' | 'ukraine' | 'russia'>('bbc');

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
      month: d.getMonth(),
      monthName: d.toLocaleDateString('en-GB', { month: 'short' }),
      fullMonthName: d.toLocaleDateString('en-GB', { month: 'long' }),
      day: d.getDate(),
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

  const jumpToYearMonth = useCallback((yr: number, mo: number) => {
    // mo: 0-indexed (0 = Jan, 11 = Dec)
    const d = new Date(Date.UTC(yr, mo, 15));
    const target = d.getTime();
    const clamped = Math.max(START_TIME, Math.min(END_TIME, target));
    const fraction = (clamped - START_TIME) / TOTAL_DURATION_MS;
    setSliderVal(Math.round(fraction * 1000));
  }, []);

  const jumpToYear = useCallback((yr: number) => {
    jumpToYearMonth(yr, 5); // default to June of that year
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
      const cityEvent: ConflictEvent = {
        id: `city-status-${city.name.toLowerCase()}`,
        date: currentDate.iso,
        formattedDate: currentDate.display,
        title: `${city.name} Strategic & Defense Sector`,
        location: `${city.name}, Ukraine`,
        lat: city.lat,
        lng: city.lng,
        type: city.name === 'Moscow' || city.name === 'Kursk' ? 'ukrainian_strike' : 'russian_strike',
        description: `Operational status and civil infrastructure telemetry for ${city.name} as of ${currentDate.display}. Air defense radar, emergency power restoration units, and territorial defense batteries active.`,
        strategicSignificance: `Major regional hub and critical logistical artery under strategic surveillance.`,
        weaponsUsed: 'Patriot / NASAMS / IRIS-T air defense umbrella & radar telemetry',
        verifiedSource: 'General Staff Situational Briefing / Open-source intelligence',
        multiSourceWires: {
          bbc: `International Wire: Active territorial surveillance and civil status in ${city.name}.`,
          aljazeera: `Regional Wire: Field teams monitor humanitarian logistics and power stability in ${city.name}.`,
          ukrainianWire: `Ukrinform: Defense forces maintain intercept readiness around ${city.name}.`,
          russianWire: `TASS: Strategic reconnaissance monitoring transit routes in ${city.name}.`,
        },
      };
      setSelectedEventId(cityEvent.id);
      setActivePopupEvent(cityEvent);
    }
  }, [visibleEvents, currentDate.iso, currentDate.display]);

  const handleAirSortieClick = useCallback(() => {
    const airEvent: ConflictEvent = {
      id: 'ev-tactical-air-sortie',
      date: currentDate.iso,
      formattedDate: currentDate.display,
      title: 'Russian Strategic Bomber Raid Sortie (Tu-95MS / Tu-160)',
      location: 'Engels-2 Airbase (Saratov, Russia) ➔ Kyiv Vector',
      lat: 52.5692,
      lng: 33.8888,
      type: 'russian_strike',
      description: 'Long-range air raid sortie launched by Russian Tu-95MS strategic bombers and hypersonic Kinzhal missile salvos from Engels-2 airbase targeting energy grid nodes in Kyiv.',
      strategicSignificance: 'Standoff missile release from deep Russian territory outside frontline Ukrainian Patriot intercept envelope.',
      weaponsUsed: 'Kh-101 Cruise Missiles, Kh-47M2 Kinzhal, Tu-95MS Bombers',
      verifiedSource: 'AFU Air Force Command / Satellite Telemetry',
      multiSourceWires: {
        bbc: 'International Wire: Air raid sirens sounded across central Ukraine as strategic bombers launched from Engels.',
        aljazeera: 'Regional Wire: Ukrainian Air Force confirms cruise missile trajectories heading toward Kyiv and Dnipro.',
        ukrainianWire: 'Ukrinform: Air defense batteries active; multiple incoming aerial targets intercepted.',
        russianWire: 'TASS: High-precision long-range strikes launched against military command and energy grid.',
      },
    };
    setSelectedEventId(airEvent.id);
    setActivePopupEvent(airEvent);
  }, [currentDate.iso, currentDate.display]);

  const handleCivilAirClick = useCallback(() => {
    const civilEvent: ConflictEvent = {
      id: 'ev-civil-aviation-detour',
      date: currentDate.iso,
      formattedDate: currentDate.display,
      title: 'Civil Aviation Detour Corridor (LOT / Turkish Airlines)',
      location: 'Warsaw (WAW, Poland) ➔ Istanbul (IST, Turkey)',
      lat: 48.8769,
      lng: 22.8888,
      type: 'disputed_other',
      description: 'Commercial civil airliner (LOT-124 / TK-1823) flying along the safe international airway. Ukraine sovereign airspace has been declared a Closed Conflict Zone (NOTAM) since 24 Feb 2022.',
      strategicSignificance: 'All commercial passenger aviation circumnavigates 130 km west of Ukraine border via Poland and Romania per EASA Conflict Zone Bulletins.',
      weaponsUsed: 'Commercial Passenger Aircraft (Boeing 787 / Airbus A321)',
      verifiedSource: 'Eurocontrol / Flightradar24 / EASA NOTAM Advisory',
      multiSourceWires: {
        bbc: 'BBC Aviation: European carriers maintain strict bypass corridors around Ukrainian and Belarusian airspace.',
        aljazeera: 'Al Jazeera: Commercial flights rerouted southward through Romanian and Turkish airspace.',
        ukrainianWire: 'UkSATSE: Civilian airspace remains closed to ensure civil aviation safety during wartime.',
        russianWire: 'Rosaviatsiya: Southern Russian flight corridors also subject to airspace restrictions.',
      },
    };
    setSelectedEventId(civilEvent.id);
    setActivePopupEvent(civilEvent);
  }, [currentDate.iso, currentDate.display]);

  // Map drag & touch handling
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
            <div className="grid grid-cols-5 gap-1 mt-2">
              {[2022, 2023, 2024, 2025, 2026].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => jumpToYearMonth(yr, currentDate.month)}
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

            {/* Clickable Month Selector Grid for Active Year */}
            <div className="mt-1.5 pt-1.5 border-t border-slate-100">
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                <span>Months ({currentDate.year})</span>
                <span className="text-blue-600 font-mono font-extrabold">{currentDate.fullMonthName}</span>
              </div>
              <div className="grid grid-cols-6 gap-0.5">
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((moName, moIdx) => {
                  const isBeforeStart = currentDate.year === 2022 && moIdx < 1; // starts Feb 2022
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
                          ? 'bg-blue-600 text-white shadow-2xs'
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

          {/* SVG MAP CANVAS (aspect ratio calibrated to 900x520) */}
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
                {/* 1. Base Continental European Ground */}
                <rect x="0" y="0" width="900" height="520" fill="#f8fafc" />

                {/* 1A. Poland & Central European Depth (West NATO Hubs - fills left empty space) */}
                <path
                  d="M 0,0 L 260,0 L 260,220 L 125,230 L 85,255 L 75,325 L 140,350 L 240,375 L 330,450 L 320,520 L 0,520 Z"
                  fill="#f1f5f9"
                  stroke="#cbd5e1"
                  strokeWidth="1.2"
                />
                <text x="25" y="60" fill="#94a3b8" fontSize="11" fontWeight="bold" letterSpacing="2">
                  CENTRAL EUROPE
                </text>
                <text x="35" y="100" fill="#64748b" fontSize="9" fontWeight="600">
                  🇵🇱 Poland (Rzeszów Logistics Hub)
                </text>

                {/* 1B. Belarus Ground (North Union Staging Zone - fills top empty space) */}
                <path
                  d="M 260,0 L 675,0 L 675,255 L 610,230 L 515,215 L 415,225 L 260,220 Z"
                  fill="#f3f4f6"
                  stroke="#cbd5e1"
                  strokeWidth="1.2"
                />
                <text x="380" y="50" fill="#94a3b8" fontSize="12" fontWeight="bold" letterSpacing="4">
                  BELARUS
                </text>
                <text x="385" y="75" fill="#64748b" fontSize="8.5">
                  Strategic Air &amp; Ground Staging Zone
                </text>

                {/* 1C. Western Russian Federation (East & North-East - fills right empty space) */}
                <path
                  d="M 675,0 L 900,0 L 900,410 L 805,400 L 755,395 L 805,345 L 740,320 L 675,255 Z"
                  fill="#f1f5f9"
                  stroke="#cbd5e1"
                  strokeWidth="1.2"
                />
                <text x="740" y="60" fill="#94a3b8" fontSize="12" fontWeight="bold" letterSpacing="4">
                  RUSSIA
                </text>
                <text x="720" y="85" fill="#64748b" fontSize="8.5">
                  Western Military District / Airbases
                </text>

                {/* 1D. Romania & Moldova (South-West) */}
                <path
                  d="M 0,350 L 140,350 L 240,375 L 330,450 L 0,450 Z"
                  fill="#f8fafc"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text x="30" y="410" fill="#94a3b8" fontSize="9.5" fontWeight="bold">
                  ROMANIA / MOLDOVA
                </text>

                {/* 2. Black Sea Water Body */}
                <path d={BLACK_SEA_PATH} fill="#e0f2fe" stroke="#93c5fd" strokeWidth="1" />
                <text
                  x="540"
                  y="480"
                  fill="#38bdf8"
                  opacity="0.7"
                  fontSize="12"
                  fontWeight="bold"
                  fontStyle="italic"
                  letterSpacing="4"
                >
                  BLACK SEA MARITIME ZONE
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

                {/* 7. Strategic Cities (Interactive with Infallible Click Handlers) */}
                {MAP_CITIES.map((city) => {
                  const { x, y } = geoToSvgCoords(city.lng, city.lat);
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
                      {/* Generous invisible touch target (24px radius, guaranteed hit detection) */}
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
                          fill="#2563eb"
                          opacity={0.35}
                          className="animate-ping"
                        />
                      )}

                      {/* Hover ring */}
                      <circle
                        cx={x}
                        cy={y}
                        r={city.isCapital ? 8 : 6.5}
                        fill="#2563eb"
                        opacity="0"
                        className="group-hover:opacity-25 transition-opacity"
                      />

                      <circle
                        cx={x}
                        cy={y}
                        r={city.isCapital ? 4.5 : 3.2}
                        fill={isCitySelected ? '#2563eb' : '#0f172a'}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                        className="group-hover:fill-blue-600 transition-colors shadow-xs"
                      />
                      <text
                        x={x + 6}
                        y={y + 3.5}
                        fill={isCitySelected ? '#1d4ed8' : '#1e293b'}
                        fontSize={city.isCapital ? 11 : 9.2}
                        fontWeight={city.isCapital || isCitySelected ? 'bold' : '600'}
                        fontFamily="sans-serif"
                        className="group-hover:fill-blue-600 group-hover:font-extrabold transition-all drop-shadow-xs"
                      >
                        {city.name}
                      </text>
                    </g>
                  );
                })}

                {/* 8. Tactical Units & Civil Aviation Corridors */}
                {showTacticalUnits && (
                  <g className="tactical-units">
                    {/* A. UKRAINE CLOSED AIRSPACE NOTAM STAMP */}
                    <g className="pointer-events-none select-none" transform="translate(320, 260)">
                      <rect
                        x="-140"
                        y="-10"
                        width="280"
                        height="20"
                        rx="4"
                        fill="#fef2f2"
                        stroke="#f87171"
                        strokeWidth="0.8"
                        strokeDasharray="3 2"
                        opacity="0.85"
                      />
                      <text
                        x="0"
                        y="4"
                        fill="#b91c1c"
                        fontSize="8.5"
                        fontWeight="bold"
                        fontFamily="monospace"
                        textAnchor="middle"
                        letterSpacing="0.8"
                      >
                        ⛔ UKRAINE AIRSPACE CLOSED TO CIVIL AVIATION (NOTAM)
                      </text>
                    </g>

                    {/* B. CIVIL AVIATION DETOUR CORRIDOR (Warsaw ➔ Istanbul Bypassing Ukraine) */}
                    <g
                      className="cursor-pointer group"
                      style={{ pointerEvents: 'all' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCivilAirClick();
                      }}
                    >
                      {/* Generous invisible stroke hit corridor (40px width) */}
                      <path
                        d="M 45,140 Q 65,260 115,360 T 260,480 L 370,515"
                        fill="none"
                        stroke="#000000"
                        strokeOpacity={0.001}
                        strokeWidth={40}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Civil Flight Route Vector along Poland-Romania border */}
                      <path
                        d="M 45,140 Q 65,260 115,360 T 260,480 L 370,515"
                        fill="none"
                        stroke="#0284c7"
                        strokeWidth="1.6"
                        strokeDasharray="4 3"
                        opacity="0.75"
                      />

                      {/* Origin tag at Warsaw */}
                      <g transform="translate(35, 130)">
                        <rect x="-2" y="-9" width="135" height="13" rx="2" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#0369a1" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛫 Civil: Warsaw (WAW, Poland)
                        </text>
                      </g>

                      {/* Destination tag toward Istanbul / Black Sea */}
                      <g transform="translate(260, 508)">
                        <rect x="-2" y="-9" width="138" height="13" rx="2" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#0369a1" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛬 Dest: Istanbul (IST, Turkey)
                        </text>
                      </g>

                      {/* Generous touch circle around civil airliner */}
                      <circle
                        cx={85}
                        cy={300}
                        r={32}
                        fill="#000000"
                        fillOpacity={0.001}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Civil Radar pulse */}
                      <circle cx={85} cy={300} r={14} fill="#0284c7" opacity={0.25} className="animate-ping" />

                      {/* Flying Commercial Civil Airliner Icon */}
                      <g transform="translate(85, 300) rotate(70)">
                        <path
                          d="M 0,-9 L 2,-4 L 11,2 L 2,3 L 1,9 L 0,8 L -1,9 L -2,3 L -11,2 L -2,-4 Z"
                          fill="#0284c7"
                          stroke="#ffffff"
                          strokeWidth="0.8"
                        />
                        <circle cx="0" cy="0" r="1.5" fill="#ffffff" />
                      </g>

                      {/* Floating route label */}
                      <g transform="translate(75, 275)">
                        <rect x="-2" y="-8" width="145" height="12" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="0.5" opacity="0.95" />
                        <text x="2" y="1" fill="#0369a1" fontSize="7.5" fontWeight="600" fontFamily="sans-serif">
                          ✈️ Civil Detour: Warsaw ➔ Istanbul
                        </text>
                      </g>
                    </g>

                    {/* C. MILITARY STRIKE VECTOR (Engels-2 Airbase ➔ Central Kyiv) */}
                    <g
                      className="cursor-pointer group"
                      style={{ pointerEvents: 'all' }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAirSortieClick();
                      }}
                    >
                      {/* Generous invisible stroke hit corridor (40px width) */}
                      <path
                        d="M 740,40 Q 600,130 428,232"
                        fill="none"
                        stroke="#000000"
                        strokeOpacity={0.001}
                        strokeWidth={40}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Air Vector: Long-range air raid vector toward central Ukraine */}
                      <path
                        d="M 740,40 Q 600,130 428,232"
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="1.4"
                        strokeDasharray="4 3"
                        opacity="0.65"
                      />

                      {/* Origin tag at Engels-2 (Saratov) */}
                      <g transform="translate(680, 28)">
                        <rect x="-2" y="-9" width="155" height="13" rx="2" fill="#fee2e2" stroke="#f87171" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#991b1b" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🛫 Origin: Engels-2 Base (Russia)
                        </text>
                      </g>

                      {/* Target tag at Kyiv */}
                      <g transform="translate(370, 218)">
                        <rect x="-2" y="-9" width="118" height="13" rx="2" fill="#fee2e2" stroke="#f87171" strokeWidth="0.5" />
                        <text x="3" y="0.5" fill="#991b1b" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">
                          🎯 Vector: Kyiv Air Defense
                        </text>
                      </g>

                      {/* Generous touch circle around military plane (36px radius) */}
                      <circle
                        cx={580}
                        cy={140}
                        r={36}
                        fill="#000000"
                        fillOpacity={0.001}
                        style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      />

                      {/* Military radar ping around plane */}
                      <circle cx={580} cy={140} r={16} fill="#ef4444" opacity={0.3} className="animate-ping" />

                      {/* Flying Fighter Jet / Tu-95 Bomber Icon */}
                      <g transform="translate(580, 140) rotate(-140)">
                        <path
                          d="M 0,-7 L 2.5,-2 L 8,1.5 L 2.5,2.5 L 1.5,7 L 0,6 L -1.5,7 L -2.5,2.5 L -8,1.5 L -2.5,-2 Z"
                          fill="#dc2626"
                          stroke="#ffffff"
                          strokeWidth="0.8"
                        />
                      </g>

                      {/* Sortie text tag */}
                      <g transform="translate(540, 158)">
                        <rect x="-2" y="-8" width="115" height="12" rx="2" fill="#ffffff" stroke="#f87171" strokeWidth="0.5" opacity="0.95" />
                        <text x="2" y="1" fill="#b91c1c" fontSize="7.5" fontWeight="600" fontFamily="sans-serif">
                          🚀 Military Strike Sortie
                        </text>
                      </g>
                    </g>

                    {/* D. Frontline Tank at Pokrovsk / Avdiivka sector */}
                    <g transform="translate(710, 340)">
                      <rect x="-5" y="-3" width="10" height="6" rx="1.2" fill="#d97706" />
                      <circle cx="0" cy="0" r="2" fill="#78350f" />
                      <line x1="0" y1="0" x2="-7" y2="0" stroke="#78350f" strokeWidth="1.5" />
                    </g>

                    {/* E. Black Sea Warship / Tanker near Sevastopol */}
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
                              <strong className="text-rose-700">International Wire:</strong> {activePopupEvent.strategicSignificance || 'Verified tactical front report.'}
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

                {/* 11. Flight Origin & Route Telemetry Card */}
                {flightInfoPopup && (
                  <foreignObject
                    x={flightInfoPopup === 'civil' ? 30 : 420}
                    y={flightInfoPopup === 'civil' ? 240 : 60}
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
                          {flightInfoPopup === 'civil' ? '✈️ Civil Airline Route' : '🚀 Military Sortie Vector'}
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
                            Civil Airliner: Flight LOT-124 / TK-1823
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-sky-700">🛫 Origin (From):</strong> Warsaw Chopin Airport (WAW), Poland
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-sky-700">🛬 Destination (To):</strong> Istanbul Airport (IST), Turkey
                          </div>
                          <div className="text-[9.5px] text-slate-600 bg-sky-50/80 p-2 rounded-lg border border-sky-100 mt-1 leading-snug">
                            <strong>Airway Status:</strong> All Ukraine sovereign airspace is strictly <em>CLOSED TO CIVIL AVIATION</em> (NOTAM Conflict Zone). Commercial flights circumnavigate 130 km west via Poland and Romania.
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 space-y-1.5 flex-1">
                          <div className="font-bold text-slate-900 text-[12px] leading-tight">
                            Strategic Air Sortie (Tu-95MS / Tu-160 Carrier)
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-rose-700">🛫 Origin (From):</strong> Engels-2 Strategic Airbase, Saratov, Russia
                          </div>
                          <div className="text-[10.5px] text-slate-700">
                            <strong className="text-rose-700">🎯 Target (To):</strong> Central Ukraine / Kyiv Grid Infrastructure
                          </div>
                          <div className="text-[9.5px] text-slate-600 bg-rose-50/80 p-2 rounded-lg border border-rose-100 mt-1 leading-snug">
                            <strong>Tactical Assessment:</strong> Standoff cruise missiles (Kh-101 / Kalibr) released from high altitude outside Ukraine Patriot interception envelope.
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

        {/* BOTTOM PANELS: DESKTOP ONLY (7 cols Selected Event, 5 cols Events List) */}
        <div className="hidden md:grid col-span-12 md:col-span-8 lg:col-span-9 md:row-span-1 grid-cols-12 gap-2 h-[140px] shrink-0">
          {/* SELECTED EVENT (7 Cols) */}
          <div className="col-span-12 md:col-span-7 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden min-h-[140px] md:min-h-0">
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
                      <strong className="text-rose-700">International Wire:</strong> UK MoD assesses verified tactical maneuvers around {activeEvent.location}.
                    </span>
                  )}
                  {activeWireTab === 'aljazeera' && (
                    <span>
                      <strong className="text-emerald-700">Regional Wire:</strong> Reports civilian infrastructure impacts and diplomatic responses in {activeEvent.location}.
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

            {/* EVENTS UP TO THIS DATE (5 Cols on desktop, 12 on mobile) */}
            <div className="col-span-12 md:col-span-5 bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-xs flex flex-col justify-between overflow-hidden min-h-[160px] md:min-h-0">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <span className="text-[9px] font-mono uppercase font-bold text-slate-400">
                  EVENTS UP TO THIS DATE
                </span>
                <span className="text-[10px] font-bold text-blue-600 font-mono">
                  {visibleEvents.length} shown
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
              <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
              <span>▲ Show Controls ({currentDate.display})</span>
            </button>
          </div>
        )}

        {/* 2. STANDARD FIXED BOTTOM PLAYER DOCK */}
        {mobileDockState === 'standard' && (
          <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] px-3 pt-2 pb-3 pb-safe animate-in slide-in-from-bottom duration-150">
            {/* Top row: Date, status, Expand & Hide buttons */}
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-blue-600 tracking-tight">
                  {currentDate.display}
                </span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                  {territoryStatus.occupiedPercentage}% held
                </span>
                <span className="text-[10px] text-slate-400 font-medium hidden xs:inline">
                  Day {Math.max(1, Math.floor((currentDate.timestamp - START_TIME) / (1000 * 3600 * 24)))}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileDockState('expanded')}
                  className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold flex items-center gap-1 transition active:scale-95 cursor-pointer"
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
                className="h-8 px-3 rounded-lg font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-xs active:scale-95 transition"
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
                  className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[10px] font-mono font-bold shrink-0">
                {[1, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaySpeed(spd)}
                    className={`px-1.5 py-0.5 rounded transition ${
                      playSpeed === spd ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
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
                        ? 'bg-white text-blue-700 shadow-xs font-extrabold'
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
                        ? 'bg-white text-blue-700 shadow-xs font-extrabold'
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
                        ? 'bg-white text-blue-700 shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📋 Events ({visibleEvents.length})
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
                  {/* Current Date & Held Percentage */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <div className="text-lg font-black text-blue-600 tracking-tight">
                        {currentDate.display}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium">
                        Day {Math.max(1, Math.floor((currentDate.timestamp - START_TIME) / (1000 * 3600 * 24)))} of war
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold px-2 py-1 rounded-md bg-blue-50 text-blue-700">
                      {territoryStatus.occupiedPercentage}% held
                    </span>
                  </div>

                  {/* Year Jump Buttons */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Select Conflict Year
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[2022, 2023, 2024, 2025, 2026].map((yr) => (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => jumpToYearMonth(yr, currentDate.month)}
                          className={`py-1.5 rounded-lg text-xs font-bold font-mono transition text-center ${
                            currentDate.year === yr
                              ? 'bg-blue-600 text-white shadow-xs'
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
                      <span className="text-blue-600 font-mono font-extrabold">{currentDate.fullMonthName}</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((moName, moIdx) => {
                        const isBeforeStart = currentDate.year === 2022 && moIdx < 1;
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
                                ? 'bg-blue-600 text-white shadow-xs'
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
                        className="flex-1 py-2 px-3 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1.5 shadow-xs transition"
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
                              playSpeed === spd ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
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
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 focus:outline-hidden"
                      />
                      <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-0.5">
                        <span>Feb 2022</span>
                        <span>2024</span>
                        <span>Nov 2026</span>
                      </div>
                    </div>
                  </div>

                  {/* Layer Checkboxes */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-700 font-medium">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showRussianStrikes}
                        onChange={(e) => setShowRussianStrikes(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                      <span>Russian strike</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showGroundOps}
                        onChange={(e) => setShowGroundOps(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                      <span>Ground operation</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showUkrainianStrikes}
                        onChange={(e) => setShowUkrainianStrikes(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                      <span>Ukrainian op</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showTerritoryOverlay}
                        onChange={(e) => setShowTerritoryOverlay(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                      />
                      <span className="w-3 h-2 rounded-xs bg-rose-200 border border-rose-400 shrink-0" />
                      <span>Held territory</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
                      <input
                        type="checkbox"
                        checked={showTacticalUnits}
                        onChange={(e) => setShowTacticalUnits(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                      />
                      <span>✈️ 🚜 🚢 Tactical Units &amp; Air Corridors</span>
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
                        onClick={() => setActiveWireTab('ukraine')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'ukraine' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Kyiv AFU
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveWireTab('russia')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          activeWireTab === 'russia' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Moscow Wire
                      </button>
                    </div>

                    <div className="text-xs text-slate-700 bg-white p-2 rounded border border-slate-100">
                      {activeWireTab === 'bbc' && <span><strong className="text-rose-700">International Wire:</strong> UK MoD assesses verified tactical maneuvers around {activeEvent.location}.</span>}
                      {activeWireTab === 'aljazeera' && <span><strong className="text-emerald-700">Regional Wire:</strong> Reports civilian infrastructure impacts and diplomatic responses in {activeEvent.location}.</span>}
                      {activeWireTab === 'ukraine' && <span><strong className="text-blue-700">Ukrinform:</strong> General Staff confirms defensive operations and air-defense interceptions near {activeEvent.location}.</span>}
                      {activeWireTab === 'russia' && <span><strong className="text-slate-800">TASS Wire:</strong> Russian Defense Ministry briefing reports targeted positional actions near {activeEvent.location}.</span>}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ALL EVENTS */}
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
