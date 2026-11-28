'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
// MapLibre GL is lazy-loaded on the client to keep edge bundles small.
// The library is imported dynamically inside a useEffect; no static import here.
import {
  GLOBAL_CRISIS_EVENTS,
  THEATER_PRESETS,
  CONFLICT_FRONTLINES_GEOJSON,
  STRIKE_TRAJECTORIES,
  getTrajectoriesGeoJSON,
  computeTrajectoryArc,
  type GlobalCrisisEvent,
  type CrisisCategory,
  type TheaterCameraPreset,
  type StrikeTrajectory,
} from '@/lib/map/global-crisis-data';
import {
  getIndiaSovereignBoundaryGeoJSON,
  getIndiaSovereignJKPolygonGeoJSON,
} from '@/lib/map/jk-districts-data';

interface GlobalCrisisMapProps {
  lang?: string;
  brandName?: string;
  hideHeader?: boolean;
  selectedPreset?: string;
  onPresetChange?: (presetId: string) => void;
}

function toTime(dateStr: string): number {
  return new Date(dateStr).getTime();
}

export interface DynamicDayTab {
  date: string;
  label: string;
  full: string;
  badge: string;
  isLive: boolean;
}

export function computePast5Days(baseDate: Date = new Date()): {
  days: DynamicDayTab[];
  todayIso: string;
  yesterdayIso: string;
  startDate: string;
  endDate: string;
  startTime: number;
  endTime: number;
  totalDurationMs: number;
} {
  const today = new Date(baseDate);
  const days: DynamicDayTab[] = [];
  for (let i = 4; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const full = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    let badge = `${i}d ago`;
    if (i === 0) badge = '● LIVE';
    else if (i === 1) badge = "Y'day";
    days.push({ date: iso, label, full, badge, isLive: i === 0 });
  }

  const todayIso = days[4].date;
  const yesterdayIso = days[3].date;
  const startDate = `${days[0].date}T00:00:00Z`;
  const endDate = `${days[4].date}T23:59:59Z`;
  const startTime = new Date(startDate).getTime();
  const endTime = new Date(endDate).getTime();
  const totalDurationMs = Math.max(1, endTime - startTime);

  return {
    days,
    todayIso,
    yesterdayIso,
    startDate,
    endDate,
    startTime,
    endTime,
    totalDurationMs,
  };
}

const CATEGORY_META: Record<
  CrisisCategory,
  {
    color: string;
    name: string;
    svg: string;
  }
> = {
  war: {
    color: '#dc2626',
    name: 'Wars & Frontlines',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="m13 19 6 2 2-6-2-6-6-2"/><path d="M17.5 14.5L6 3H3v3l11.5 11.5"/><path d="M8 16l-5 5"/><path d="M16 8l5-5"/></svg>',
  },
  strike: {
    color: '#ef4444',
    name: 'Air & Drone Strikes',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  },
  ship: {
    color: '#0284c7',
    name: 'Ship & Cargo Crashes',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76"/><path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/><line x1="12" y1="2" x2="12" y2="10"/></svg>',
  },
  plane: {
    color: '#8b5cf6',
    name: 'Planes & Aviation',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
  },
  disaster: {
    color: '#f97316',
    name: 'Planetary Hazards',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  },
  accident: {
    color: '#d97706',
    name: 'Critical Accidents',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  },
  treaty: {
    color: '#0284c7',
    name: 'Diplomatic Treaties',
    svg: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  },
};

function getProjectileVisual(traj: StrikeTrajectory) {
  const color = traj.color || '#ef4444';

  switch (traj.type) {
    case 'drone':
      return {
        label: 'DRONE',
        typeBadgeBg: '#f59e0b',
        svg: `
          <svg viewBox="0 0 32 32" width="28" height="28" fill="none" style="filter: drop-shadow(0 0 8px ${color}); overflow: visible;">
            <!-- Twin Boom / Fuselage Structure -->
            <path d="M16 3 L18 11 L18 24 L16 28 L14 24 L14 11 Z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.3"/>
            <!-- Forward Infrared Camera Gimbal -->
            <circle cx="16" cy="5" r="2.2" fill="${color}" stroke="#ffffff" stroke-width="0.8"/>
            <circle cx="16" cy="5" r="0.9" fill="#ffffff"/>
            <!-- Delta Swept Strike Wings with Weapon Hardpoints -->
            <path d="M16 11 L31 22 L29 24.5 L18 19 L14 19 L3 24.5 L1 22 Z" fill="#1e293b" stroke="#e2e8f0" stroke-width="1.3"/>
            <!-- Underwing Miniature Glide Ordnance -->
            <rect x="7" y="21" width="1.6" height="4" rx="0.8" fill="${color}"/>
            <rect x="23.4" y="21" width="1.6" height="4" rx="0.8" fill="${color}"/>
            <!-- Twin V-Tail Fins -->
            <path d="M14 23 L7 28 L8.5 29.5 L15 26" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
            <path d="M18 23 L25 28 L23.5 29.5 L17 26" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
            <!-- Wingtip Navigation Strobes -->
            <circle cx="2" cy="22.5" r="1.3" fill="#22c55e" style="filter: drop-shadow(0 0 4px #22c55e);"/>
            <circle cx="30" cy="22.5" r="1.3" fill="#ef4444" style="filter: drop-shadow(0 0 4px #ef4444);"/>
            <!-- Center Avionics & Turbine Core -->
            <rect x="15" y="13" width="2" height="7" rx="1" fill="#38bdf8"/>
          </svg>
        `,
        flare: `
          <div style="display: flex; flex-direction: column; align-items: center; margin-top: -2px;">
            <div style="width: 8px; height: 3px; background: linear-gradient(to bottom, #38bdf8, transparent); border-radius: 9999px;"></div>
          </div>
        `,
      };

    case 'jet':
      return {
        label: 'JET',
        typeBadgeBg: '#e11d48',
        svg: `
          <svg viewBox="0 0 32 32" width="30" height="30" fill="none" style="filter: drop-shadow(0 0 9px ${color}); overflow: visible;">
            <!-- Sharp Supersonic Needle Fuselage -->
            <path d="M16 1 L18.8 8.5 L18.8 24 L16 29 L13.2 24 L13.2 8.5 Z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.3"/>
            <!-- Cockpit Tinted Canopy -->
            <ellipse cx="16" cy="8" rx="2" ry="4.5" fill="#38bdf8" opacity="0.95" stroke="#ffffff" stroke-width="0.8"/>
            <!-- Main Swept Wings -->
            <path d="M16 10 L31 20 L30 22.5 L18.8 19 L13.2 19 L2 22.5 L1 20 Z" fill="#1e293b" stroke="#f8fafc" stroke-width="1.3"/>
            <!-- Wingtip Missiles -->
            <rect x="0.8" y="18" width="1.4" height="6.5" rx="0.7" fill="${color}" stroke="#ffffff" stroke-width="0.5"/>
            <rect x="29.8" y="18" width="1.4" height="6.5" rx="0.7" fill="${color}" stroke="#ffffff" stroke-width="0.5"/>
            <!-- Twin Vertical Stabilizer Fins -->
            <path d="M14 21 L10 27 L11.5 28.5 L15 25" fill="#334155" stroke="#94a3b8" stroke-width="0.9"/>
            <path d="M18 21 L22 27 L20.5 28.5 L17 25" fill="#334155" stroke="#94a3b8" stroke-width="0.9"/>
          </svg>
        `,
        flare: `
          <div style="display: flex; gap: 4px; margin-top: -3px;">
            <div style="width: 5px; height: 9px; background: linear-gradient(to bottom, #ffffff 10%, #38bdf8 40%, #ef4444 80%, transparent 100%); border-radius: 9999px; filter: drop-shadow(0 0 6px #f59e0b);"></div>
            <div style="width: 5px; height: 9px; background: linear-gradient(to bottom, #ffffff 10%, #38bdf8 40%, #ef4444 80%, transparent 100%); border-radius: 9999px; filter: drop-shadow(0 0 6px #f59e0b);"></div>
          </div>
        `,
      };

    case 'ship':
      return {
        label: 'SHIP',
        typeBadgeBg: '#0284c7',
        svg: `
          <svg viewBox="0 0 32 32" width="30" height="30" fill="none" style="filter: drop-shadow(0 0 8px ${color}); overflow: visible;">
            <!-- Hydrodynamic Bow Wake Spray Lines -->
            <path d="M8 8 C 5 13, 4 21, 2 27" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2 2" opacity="0.85"/>
            <path d="M24 8 C 27 13, 28 21, 30 27" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2 2" opacity="0.85"/>
            <!-- Warship / USV Angular Stealth Hull -->
            <path d="M16 2 L22.5 10 L21.5 27.5 L10.5 27.5 L9.5 10 Z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.4"/>
            <!-- Deck Bow Gun Cannon -->
            <circle cx="16" cy="9" r="2.2" fill="#334155" stroke="#94a3b8" stroke-width="0.9"/>
            <line x1="16" y1="9" x2="16" y2="4" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
            <!-- Bridge Superstructure & Phased Array Mast -->
            <rect x="13" y="13" width="6" height="7.5" rx="1.5" fill="#1e293b" stroke="#38bdf8" stroke-width="1"/>
            <line x1="16" y1="14" x2="16" y2="19" stroke="${color}" stroke-width="2"/>
            <circle cx="16" cy="15" r="1.5" fill="${color}"/>
            <!-- Stern Flight / Missile Silo Deck -->
            <rect x="12" y="22" width="8" height="4.5" fill="#334155" stroke="#94a3b8" stroke-width="0.9"/>
            <line x1="14" y1="24.2" x2="18" y2="24.2" stroke="#f8fafc" stroke-width="1.2"/>
          </svg>
        `,
        flare: `
          <div style="width: 14px; height: 5px; background: radial-gradient(circle, #e0f2fe 30%, #38bdf8 70%, transparent 100%); border-radius: 9999px; margin-top: -2px; opacity: 0.85;"></div>
        `,
      };

    case 'ballistic_missile':
      return {
        label: 'MISSILE',
        typeBadgeBg: '#dc2626',
        svg: `
          <svg viewBox="0 0 32 32" width="27" height="27" fill="none" style="filter: drop-shadow(0 0 9px ${color}); overflow: visible;">
            <!-- Conical Warhead Nosecone -->
            <path d="M16 1 L19.2 8.5 L12.8 8.5 Z" fill="${color}" stroke="#ffffff" stroke-width="1"/>
            <!-- Heavy Ballistic Booster Stage -->
            <rect x="13.2" y="8.5" width="5.6" height="17" fill="#0f172a" stroke="#e2e8f0" stroke-width="1.3"/>
            <!-- Guidance Roll Band Markings -->
            <rect x="13.2" y="11" width="5.6" height="2" fill="#ef4444"/>
            <rect x="13.2" y="16" width="5.6" height="2" fill="#ffffff"/>
            <!-- Heavy Hypersonic Grid Steering Fins -->
            <polygon points="13.2,21 8.5,27.5 13.2,26" fill="#334155" stroke="#cbd5e1" stroke-width="0.9"/>
            <polygon points="18.8,21 23.5,27.5 18.8,26" fill="#334155" stroke="#cbd5e1" stroke-width="0.9"/>
            <!-- Rocket Nozzle -->
            <rect x="14.2" y="25.5" width="3.6" height="2.5" fill="#f59e0b"/>
          </svg>
        `,
        flare: `
          <div style="width: 8px; height: 14px; background: linear-gradient(to bottom, #ffffff 10%, #fbbf24 40%, #ef4444 80%, transparent 100%); border-radius: 9999px; filter: drop-shadow(0 0 8px #f59e0b); margin-top: -3px;"></div>
        `,
      };

    case 'cruise_missile':
    default:
      return {
        label: 'MISSILE',
        typeBadgeBg: '#ef4444',
        svg: `
          <svg viewBox="0 0 32 32" width="27" height="27" fill="none" style="filter: drop-shadow(0 0 8px ${color}); overflow: visible;">
            <!-- Aerodynamic Pointed Radome -->
            <path d="M16 1 C17 3, 18 6, 18 8.5 L14 8.5 C14 6, 15 3, 16 1 Z" fill="${color}" stroke="#ffffff" stroke-width="1"/>
            <!-- Slender Cruise Missile Fuselage -->
            <rect x="14" y="8.5" width="4" height="17" rx="1" fill="#0f172a" stroke="#e2e8f0" stroke-width="1.3"/>
            <!-- Deployed Mid-Wings -->
            <polygon points="14,14 2,19.5 3,21 14,16.5" fill="#334155" stroke="#cbd5e1" stroke-width="0.9"/>
            <polygon points="18,14 30,19.5 29,21 18,16.5" fill="#334155" stroke="#cbd5e1" stroke-width="0.9"/>
            <!-- Cruciform Tail Guidance Fins -->
            <polygon points="14,22 9.5,27.5 11,28 14,25.5" fill="${color}" stroke="#cbd5e1" stroke-width="0.9"/>
            <polygon points="18,22 22.5,27.5 21,28 18,25.5" fill="${color}" stroke="#cbd5e1" stroke-width="0.9"/>
            <!-- Turbofan Air Intake -->
            <rect x="15" y="17.5" width="2" height="4.5" fill="#38bdf8"/>
          </svg>
        `,
        flare: `
          <div style="width: 6px; height: 11px; background: linear-gradient(to bottom, #ffffff 10%, #fbbf24 45%, #ef4444 85%, transparent 100%); border-radius: 9999px; filter: drop-shadow(0 0 7px #ef4444); margin-top: -3px;"></div>
        `,
      };
  }
}

export function GlobalCrisisMap({
  lang = 'en',
  brandName = 'KJCPL Information Network',
  hideHeader = false,
  selectedPreset,
  onPresetChange,
}: GlobalCrisisMapProps) {
  // Map Container & Instance References
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [mapStyle, setMapStyle] = useState<'positron' | 'liberty' | 'bright'>('positron');

  // Dynamic Rolling 5-Day Window (Always ending Today / Live)
  const timelineWindow = useMemo(() => {
    return computePast5Days(new Date());
  }, []);

  // Timeline State: 0 to 1000
  const [sliderVal, setSliderVal] = useState<number>(1000);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed, setPlaySpeed] = useState<number>(1);

  // Filters
  const [activeCategory, setActiveCategory] = useState<CrisisCategory | 'all'>('all');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>(timelineWindow.todayIso);
  const [activeTheaterPreset, setActiveTheaterPreset] = useState<string>('world');

  // Selected event & dossier view (starts null so user sees full map unobstructed)
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);


  const [showEventsFeed, setShowEventsFeed] = useState<boolean>(false);
  const [showTrajectories, setShowTrajectories] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const userInteractedWithSidebarRef = useRef<boolean>(false);
  const [autoHideCountdown, setAutoHideCountdown] = useState<number | null>(5);

  // Top Google-Style Interactive Search Bar
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);

  // Auto-hide the sidebar after 5 seconds on initial entry so users can see the full map clearly
  useEffect(() => {
    const timer = setInterval(() => {
      setAutoHideCountdown((prev) => {
        if (prev === null) return null;
        if (userInteractedWithSidebarRef.current) return null;
        if (prev <= 1) {
          setSidebarOpen(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Resize MapLibre GL smoothly whenever sidebar expands or collapses
  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.resize();
    }, 150);
    return () => clearTimeout(timer);
  }, [sidebarOpen]);

  // Trajectory Animation Refs
  const trajectoryMarkersRef = useRef<
    {
      projectileMarker: any;
      impactMarker: any;
      launchMarker: any;
      points: [number, number][];
      duration: number;
      traj: StrikeTrajectory;
      projEl: HTMLDivElement;
      impactEl: HTMLDivElement;
    }[]
  >([]);
  const animFrameIdRef = useRef<number | null>(null);
  const animStartTimeRef = useRef<number>(Date.now());
  const newsCardRef = useRef<HTMLDivElement | null>(null);

  // Mobile HUD fixed dock state ('standard' | 'expanded' | 'hidden')
  const [mobileDockState, setMobileDockState] = useState<'standard' | 'expanded' | 'hidden'>('standard');
  const [mobileActiveTab, setMobileActiveTab] = useState<'timeline' | 'dossier' | 'events'>('timeline');

  // Calculate current date based on timeline slider (across previous 5 days)
  const currentDate = useMemo(() => {
    const time = timelineWindow.startTime + (sliderVal / 1000) * timelineWindow.totalDurationMs;
    const d = new Date(time);
    const iso = d.toISOString().slice(0, 10);
    const isToday = iso === timelineWindow.todayIso;
    return {
      iso,
      timestamp: time,
      year: d.getUTCFullYear(),
      month: d.getUTCMonth(),
      monthName: d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
      fullMonthName: d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }),
      day: d.getUTCDate(),
      display: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
      isToday,
      timeDisplay: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC',
    };
  }, [sliderVal, timelineWindow]);

  // Jump to specific day in the past 5 days
  const jumpToDay = (dateStr: string) => {
    setSelectedDateFilter(dateStr);
    if (dateStr === timelineWindow.todayIso) {
      setSliderVal(1000);
      return;
    }
    const targetDate = new Date(`${dateStr}T14:00:00Z`);
    const targetMs = targetDate.getTime();
    const clampedMs = Math.max(timelineWindow.startTime, Math.min(timelineWindow.endTime, targetMs));
    const pct = ((clampedMs - timelineWindow.startTime) / timelineWindow.totalDurationMs) * 1000;
    setSliderVal(Math.round(pct));
  };

  // Timeline playback animation loop
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setSliderVal((prev) => {
        if (prev >= 1000) {
          setIsPlaying(false);
          setSelectedDateFilter(timelineWindow.todayIso);
          return 1000;
        }
        const nextVal = Math.min(1000, prev + 2 * playSpeed);
        const time = timelineWindow.startTime + (nextVal / 1000) * timelineWindow.totalDurationMs;
        const iso = new Date(time).toISOString().slice(0, 10);
        setSelectedDateFilter(iso);
        return nextVal;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [isPlaying, playSpeed, timelineWindow]);

  // Autonomous 2-Hour Live Feed Poller (Runs on mount, then automatically fetches every 2 hours)
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000; // 2 hours = 7,200,000 ms
  const [eventsList, setEventsList] = useState<GlobalCrisisEvent[]>(GLOBAL_CRISIS_EVENTS);
  const eventsListRef = useRef<GlobalCrisisEvent[]>(eventsList);
  useEffect(() => {
    eventsListRef.current = eventsList;
  }, [eventsList]);

  // Click outside of news popup to dismiss it immediately
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent | TouchEvent) => {
      if (!selectedEventId) return;
      const target = e.target as HTMLElement | null;
      if (newsCardRef.current && newsCardRef.current.contains(target)) {
        return;
      }
      if (
        target?.closest('.group.cursor-pointer') ||
        target?.closest('button') ||
        target?.closest('input') ||
        target?.closest('.maplibregl-canvas')
      ) {
        return;
      }
      setSelectedEventId(null);
    };

    document.addEventListener('pointerdown', handleDocumentClick);
    return () => document.removeEventListener('pointerdown', handleDocumentClick);
  }, [selectedEventId]);

  const [lastSyncedTime, setLastSyncedTime] = useState<string>('Just now');
  const [isAutoSyncing, setIsAutoSyncing] = useState<boolean>(false);

  const pollLiveFeed = useCallback(async () => {
    try {
      setIsAutoSyncing(true);
      const res = await fetch('/api/war-tracker/feed?theater=world', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.events) && data.events.length > 0) {
          setEventsList(data.events);
          setLastSyncedTime(
            new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' UTC'
          );
        }
      }
    } catch {
      // Silently preserve existing telemetry on network pause
    } finally {
      setIsAutoSyncing(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch on mount for immediate freshness
    pollLiveFeed();

    // Automatically fetch news every 2 hours
    const interval = setInterval(pollLiveFeed, TWO_HOURS_MS);
    return () => clearInterval(interval);
  }, [pollLiveFeed, TWO_HOURS_MS]);

  // Filter events strictly by selected day (if specific day selected) and category, sorted strictly Newest to Oldest
  const visibleEvents = useMemo(() => {
    return eventsList
      .filter((ev) => {
        if (selectedDateFilter !== 'all' && ev.date !== selectedDateFilter) return false;
        if (activeCategory !== 'all' && ev.category !== activeCategory) return false;
        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.publishedAt || a.date).getTime();
        const timeB = new Date(b.publishedAt || b.date).getTime();
        return timeB - timeA;
      });
  }, [eventsList, selectedDateFilter, activeCategory]);

  // Google-Style Search: Instant conflict, country, ship or strike filtering
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return eventsList
      .filter(
        (ev) =>
          ev.title.toLowerCase().includes(q) ||
          ev.location.toLowerCase().includes(q) ||
          ev.country.toLowerCase().includes(q) ||
          (ev.fromCountry && ev.fromCountry.toLowerCase().includes(q)) ||
          (ev.toCountry && ev.toCountry.toLowerCase().includes(q)) ||
          (ev.whoFired && ev.whoFired.toLowerCase().includes(q)) ||
          (ev.target && ev.target.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [eventsList, searchQuery]);

  // Automated Live Incident Radar: Auto-cycles every 4.5 seconds so user sees ship crashes, plane emergencies & strikes automatically
  const [autoSpotlightIndex, setAutoSpotlightIndex] = useState<number>(0);

  useEffect(() => {
    if (visibleEvents.length === 0) return;
    const interval = setInterval(() => {
      setAutoSpotlightIndex((prev) => (prev + 1) % visibleEvents.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [visibleEvents.length]);

  const currentSpotlightEvent = visibleEvents[autoSpotlightIndex] || visibleEvents[0];

  // Active selected event (null when no marker clicked)
  const activeEvent: GlobalCrisisEvent | null = useMemo(() => {
    if (!selectedEventId) return null;
    return eventsList.find((e) => e.id === selectedEventId) || null;
  }, [eventsList, selectedEventId]);

  const maplibreRef = useRef<any>(null);

  // Initialize MapLibre GL Map - lazy-loaded to keep edge bundle small
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let cancelled = false;
    (async () => {
      const maplibregl = await import('maplibre-gl');
      // @ts-ignore - CSS import for maplibre styles
      await import('maplibre-gl/dist/maplibre-gl.css');
      maplibreRef.current = maplibregl;
      if (cancelled || !mapContainerRef.current) return;

      if (typeof window !== 'undefined') {
        try {
          (maplibregl as any).config.WORKER_URL = '/maplibre-gl-worker.mjs';
        } catch (err) {
          console.warn('MapLibre worker config notice:', err);
        }
      }

    const getBasemapStyle = (sty: 'positron' | 'liberty' | 'bright'): any => {
      if (sty === 'liberty') {
        return {
          version: 8,
          sources: {
            'esri-street': {
              type: 'raster',
              tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
              tileSize: 256,
              attribution: 'Esri, HERE, Garmin, USGS, NGA, EPA, USDA, NPS',
            },
          },
          layers: [
            {
              id: 'esri-street-layer',
              type: 'raster',
              source: 'esri-street',
              minzoom: 0,
              maxzoom: 20,
            },
          ],
        };
      }

      if (sty === 'bright') {
        return {
          version: 8,
          sources: {
            'osm-tiles': {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: '&copy; OpenStreetMap contributors',
            },
          },
          layers: [
            {
              id: 'osm-layer',
              type: 'raster',
              source: 'osm-tiles',
              minzoom: 0,
              maxzoom: 19,
            },
          ],
        };
      }

      // Default Tactical Positron: ESRI World Light Gray Base + Reference (Zero watermark, completely free)
      return {
        version: 8,
        sources: {
          'esri-light-base': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            attribution: 'Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
          },
          'esri-light-ref': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: 'esri-light-base-layer',
            type: 'raster',
            source: 'esri-light-base',
            minzoom: 0,
            maxzoom: 20,
          },
          {
            id: 'esri-light-ref-layer',
            type: 'raster',
            source: 'esri-light-ref',
            minzoom: 0,
            maxzoom: 20,
          },
        ],
      };
    };

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: getBasemapStyle(mapStyle),
      center: [-10, 20],
      zoom: 1.35,
      minZoom: 1.0,
      maxZoom: 16,
      pitch: 0,
      attributionControl: false,
      localIdeographFontFamily: 'sans-serif',
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    map.on('error', (err) => {
      // Suppress unhandled AJAXError when browser privacy shields or network conditions interrupt tile downloads
      if (err.error && (err.error.message?.includes('Failed to fetch') || (err.error as any)?.status === 0)) {
        console.warn('MapLibre tile fetch notice (network/shield):', err.error.message);
        return;
      }
      console.warn('MapLibre GL warning:', err);
    });

    map.on('load', () => {
      setMapLoaded(true);

      // 1. Bulletproof sanitization of basemap boundaries: completely neutralize dashed disputed border lines (Line of Control / PoK / Aksai Chin dashed lines)
      const sanitizeBoundaryLayers = () => {
        ['boundary_disputed', 'boundary_3'].forEach((id) => {
          if (map.getLayer(id)) {
            try {
              map.setLayoutProperty(id, 'visibility', 'none');
              map.setPaintProperty(id, 'line-opacity', 0);
              map.setFilter(id, ['==', 'disputed', 999999]);
            } catch {
              // ignore
            }
          }
        });

        const mapLayers = map.getStyle()?.layers;
        if (mapLayers) {
          mapLayers.forEach((layer) => {
            if (layer.id.includes('disputed')) {
              try {
                map.setLayoutProperty(layer.id, 'visibility', 'none');
                map.setPaintProperty(layer.id, 'line-opacity', 0);
              } catch {
                // ignore
              }
            }
          });
        }
      };

      sanitizeBoundaryLayers();

      // 2. Add Official Sovereign International Boundary of India (Survey of India Alignment)
      // Strictly encloses Jammu, Kashmir, and Ladakh seamlessly within India with a solid international border
      // Styled identically to basemap boundary_2 so it blends natively into OpenFreeMap cartography
      try {
        if (!map.getSource('india-sovereign-boundary')) {
          map.addSource('india-sovereign-boundary', {
            type: 'geojson',
            data: getIndiaSovereignBoundaryGeoJSON() as any,
          });

          // Match OpenMapTiles boundary_2 styling exactly
          map.addLayer({
            id: 'india-sovereign-border',
            type: 'line',
            source: 'india-sovereign-boundary',
            layout: {
              'line-cap': 'round',
              'line-join': 'round',
            },
            paint: {
              'line-color': 'hsl(0,0%,70%)',
              'line-opacity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                0, 0.4,
                4, 1.0,
              ],
              'line-width': [
                'interpolate',
                ['linear'],
                ['zoom'],
                3, 1.0,
                5, 1.2,
                12, 3.0,
              ],
            },
          });
        }
      } catch (sovereignErr) {
        console.warn('Sovereign boundary layer notice:', sovereignErr);
      }

      // Add active frontline corridors GeoJSON Source & Layers
      try {
        if (!map.getSource('frontlines')) {
          map.addSource('frontlines', {
            type: 'geojson',
            data: CONFLICT_FRONTLINES_GEOJSON,
          });

          // Red lines for frontlines
          map.addLayer({
            id: 'frontlines-glow',
            type: 'line',
            source: 'frontlines',
            filter: ['==', '$type', 'LineString'],
            paint: {
              'line-color': ['get', 'color'],
              'line-width': 6,
              'line-opacity': 0.3,
            },
          });

          map.addLayer({
            id: 'frontlines-core',
            type: 'line',
            source: 'frontlines',
            filter: ['==', '$type', 'LineString'],
            paint: {
              'line-color': ['get', 'color'],
              'line-width': 2.5,
              'line-dasharray': [3, 2],
            },
          });

          // Polygon fills for contested buffer zones (e.g. Kursk)
          map.addLayer({
            id: 'frontlines-polygons',
            type: 'fill',
            source: 'frontlines',
            filter: ['==', '$type', 'Polygon'],
            paint: {
              'fill-color': ['get', 'color'],
              'fill-opacity': 0.18,
            },
          });
        }

        // Add Missile & Drone Trajectory Curved Lines
        if (!map.getSource('trajectories')) {
          map.addSource('trajectories', {
            type: 'geojson',
            data: getTrajectoriesGeoJSON(),
          });

          map.addLayer({
            id: 'trajectories-glow',
            type: 'line',
            source: 'trajectories',
            paint: {
              'line-color': ['get', 'color'],
              'line-width': 3,
              'line-opacity': 0.2,
            },
          });

          map.addLayer({
            id: 'trajectories-core',
            type: 'line',
            source: 'trajectories',
            paint: {
              'line-color': ['get', 'color'],
              'line-width': 1.5,
              'line-dasharray': [4, 3],
              'line-opacity': 0.6,
            },
          });
        }

        // Interactive Line & Frontline Click & Hover Handlers
        const interactiveLayers = [
          'frontlines-core',
          'frontlines-glow',
          'frontlines-polygons',
          'trajectories-core',
          'trajectories-glow',
        ];

        interactiveLayers.forEach((layerId) => {
          if (!map.getLayer(layerId)) return;

          map.on('mouseenter', layerId, () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', layerId, () => {
            map.getCanvas().style.cursor = '';
          });

          map.on('click', layerId, (e) => {
            if (!e.features || e.features.length === 0) return;
            const feat = e.features[0];
            const featId = feat.properties?.id;
            const list = eventsListRef.current || GLOBAL_CRISIS_EVENTS;

            // 1. Trajectory Line Click
            const traj = STRIKE_TRAJECTORIES.find((t) => t.id === featId);
            if (traj) {
              let matchedEv = list.find((item) => item.id === traj.associatedEventId);
              if (!matchedEv) {
                matchedEv = list.find(
                  (item) =>
                    Math.abs(item.coordinates[0] - traj.targetCoords[0]) < 1.5 &&
                    Math.abs(item.coordinates[1] - traj.targetCoords[1]) < 1.5
                );
              }
              if (!matchedEv) {
                matchedEv = list.find(
                  (item) =>
                    Math.abs(item.coordinates[0] - traj.originCoords[0]) < 1.5 &&
                    Math.abs(item.coordinates[1] - traj.originCoords[1]) < 1.5
                );
              }
              if (matchedEv) {
                setSelectedEventId(matchedEv.id);
              }
              setShowTrajectories(true);
              animStartTimeRef.current = Date.now();

              const minLng = Math.min(traj.originCoords[0], traj.targetCoords[0]);
              const maxLng = Math.max(traj.originCoords[0], traj.targetCoords[0]);
              const minLat = Math.min(traj.originCoords[1], traj.targetCoords[1]);
              const maxLat = Math.max(traj.originCoords[1], traj.targetCoords[1]);
              map.fitBounds(
                [
                  [minLng, minLat],
                  [maxLng, maxLat],
                ],
                { padding: 65, maxZoom: 4.5, speed: 0.85 }
              );
              return;
            }

            // 2. Frontline Line Click
            const FRONTLINE_EVENT_MAP: Record<string, string> = {
              'front-donbas': 'gc-2026-11-24-pokrovsk-donbas-fortified-salient',
              'front-kursk': 'gc-2026-11-24-kursk-border-salient-artillery-clashes',
              'front-lac-ladakh': 'gc-2026-11-24-lac-eastern-ladakh-winter-patrol',
              'front-durand-line': 'gc-2026-11-24-pak-afghan-torkham-border-alert',
              'front-taiwan': 'gc-2026-11-24-taiwan-strait-naval-task-group',
              'front-hormuz': 'gc-2026-11-24-red-sea-bab-el-mandeb-drone-intercept',
            };

            const targetId = featId ? FRONTLINE_EVENT_MAP[featId] : undefined;
            let matchedEv = targetId ? list.find((item) => item.id === targetId) : null;

            if (!matchedEv) {
              const clickLng = e.lngLat.lng;
              const clickLat = e.lngLat.lat;
              let closestDist = Infinity;
              let closestEv: GlobalCrisisEvent | null = null;
              for (const item of list) {
                const dLng = item.coordinates[0] - clickLng;
                const dLat = item.coordinates[1] - clickLat;
                const dist = dLng * dLng + dLat * dLat;
                if (dist < closestDist) {
                  closestDist = dist;
                  closestEv = item;
                }
              }
              if (closestDist < 25 && closestEv) {
                matchedEv = closestEv;
              }
            }

            if (matchedEv) {
              setSelectedEventId(matchedEv.id);
              setShowTrajectories(true);
              animStartTimeRef.current = Date.now();
              const currentZ = map.getZoom();
              const targetZoom = currentZ < 2.5 ? 3.0 : Math.min(currentZ, 4.2);
              map.flyTo({
                center: [e.lngLat.lng, e.lngLat.lat],
                zoom: targetZoom,
                speed: 0.8,
              });
            }
          });
        });

        // Click outside on map closes the news popup
        map.on('click', (e) => {
          const lineFeatures = map.queryRenderedFeatures(e.point, {
            layers: interactiveLayers.filter((l) => map.getLayer(l)),
          });
          if (lineFeatures && lineFeatures.length > 0) {
            return;
          }
          setSelectedEventId(null);
        });
      } catch (err) {
        console.warn('GeoJSON layers notice:', err);
      }
    });

    mapRef.current = map;
    })(); // end async IIFE

    const handleResize = () => {
      if (mapRef.current) {
        mapRef.current.resize();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleResize);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [mapStyle]);

  // Update Markers whenever visibleEvents changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    // Clear previous markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    visibleEvents.forEach((ev) => {
      const isSelected = ev.id === selectedEventId;
      const isSpotlighted = !selectedEventId && currentSpotlightEvent?.id === ev.id;
      const meta = CATEGORY_META[ev.category] || CATEGORY_META.war;
      const isToday = ev.date === '2026-11-24';

      // Create custom DOM element for marker
      const el = document.createElement('div');
      el.className = 'group cursor-pointer select-none';
      el.style.width = isSelected || isSpotlighted ? '34px' : '26px';
      el.style.height = isSelected || isSpotlighted ? '34px' : '26px';
      el.style.transform = 'translate(-50%, -50%)';

      el.innerHTML = `
        <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
          <!-- Animated Radar Ping -->
          <div style="position: absolute; inset: ${isSpotlighted ? '-7px' : '-4px'}; border-radius: 9999px; background-color: ${meta.color}; opacity: ${isSelected || isSpotlighted ? '0.65' : '0.22'}; animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
          ${isSpotlighted ? `<div style="position: absolute; inset: -3px; border-radius: 9999px; border: 1.5px solid #22c55e; box-shadow: 0 0 8px #22c55e;"></div>` : ''}
          <!-- Outer Tactical Badge -->
          <div style="position: relative; width: 100%; height: 100%; border-radius: 9999px; background: ${meta.color}; color: #ffffff; border: 2px solid #ffffff; box-shadow: 0 3px 10px rgba(15,23,42,0.35); display: flex; align-items: center; justify-content: center; transform: ${isSelected ? 'scale(1.15)' : 'scale(1)'}; transition: transform 0.15s ease;">
            ${meta.svg}
          </div>
          ${isToday ? `<div style="position: absolute; top: -1px; right: -1px; width: 7px; height: 7px; border-radius: 9999px; background-color: #22c55e; border: 1.5px solid #ffffff; box-shadow: 0 0 5px #22c55e;"></div>` : ''}
          <!-- Tactical Hover Tag -->
          <div style="position: absolute; bottom: calc(100% + 5px); left: 50%; transform: translateX(-50%); background: rgba(15,23,42,0.92); color: #ffffff; padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity 0.15s ease; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 8px rgba(0,0,0,0.4);" class="group-hover:opacity-100">
            ${ev.formattedDate}: ${ev.title.slice(0, 30)}${ev.title.length > 30 ? '...' : ''}
          </div>
        </div>
      `;

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelectedEventId(ev.id);
        const currentZ = map.getZoom();
        const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
        map.flyTo({
          center: ev.coordinates,
          zoom: targetZoom,
          speed: 0.8,
        });
      });

      const mlib = maplibreRef.current; if (!mlib) return; const marker = new mlib.Marker({ element: el })
        .setLngLat(ev.coordinates)
        .addTo(map);

      markersRef.current.push(marker);
    });
  }, [visibleEvents, selectedEventId, currentSpotlightEvent?.id, mapLoaded]);

  // Sync Trajectory Line Layer Visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const visibility = showTrajectories ? 'visible' : 'none';
    try {
      if (map.getLayer('trajectories-glow')) {
        map.setLayoutProperty('trajectories-glow', 'visibility', visibility);
      }
      if (map.getLayer('trajectories-core')) {
        map.setLayoutProperty('trajectories-core', 'visibility', visibility);
      }
    } catch (e) {
      // style may be reloading
    }
  }, [showTrajectories, mapLoaded]);

  // Animation Loop for Flying Missiles, Drones & Detonations (Sequential & Uncluttered)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !showTrajectories) return;

    // Clear any previous animation markers and cancel active frame
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    trajectoryMarkersRef.current.forEach((t) => {
      t.projectileMarker.remove();
      t.impactMarker.remove();
      t.launchMarker.remove();
    });
    trajectoryMarkersRef.current = [];

    // Filter trajectories by active theater or selected event so the map is never cluttered
    let relevantTrajectories = STRIKE_TRAJECTORIES;
    if (selectedEventId) {
      const matched = STRIKE_TRAJECTORIES.filter(
        (t) =>
          t.associatedEventId === selectedEventId ||
          (activeEvent &&
            Math.abs(t.targetCoords[0] - activeEvent.coordinates[0]) < 0.3 &&
            Math.abs(t.targetCoords[1] - activeEvent.coordinates[1]) < 0.3)
      );
      if (matched.length > 0) relevantTrajectories = matched;
    } else if (activeTheaterPreset === 'ukraine') {
      relevantTrajectories = STRIKE_TRAJECTORIES.filter((t) => t.targetCountry === 'Ukraine' || t.originCountry === 'Ukraine');
    } else if (activeTheaterPreset === 'middle-east') {
      relevantTrajectories = STRIKE_TRAJECTORIES.filter((t) => t.originCountry.includes('Iran') || t.targetCountry === 'Israel');
    } else if (activeTheaterPreset === 'red-sea') {
      relevantTrajectories = STRIKE_TRAJECTORIES.filter((t) => t.targetCountry.includes('International') || t.originCountry.includes('Yemen'));
    }

    if (relevantTrajectories.length === 0) relevantTrajectories = STRIKE_TRAJECTORIES;

    // Initialize markers for each relevant trajectory
    relevantTrajectories.forEach((traj) => {
      const points = computeTrajectoryArc(traj.originCoords, traj.targetCoords, 75);

      // 1. Sleek Launch Origin Site Marker (clean, compact pill)
      const launchEl = document.createElement('div');
      launchEl.className = 'select-none pointer-events-none transition-opacity duration-300';
      launchEl.style.display = 'none';
      launchEl.innerHTML = `
        <div style="display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -100%);">
          <div style="background: rgba(15,23,42,0.88); color: #ffffff; font-size: 8px; font-weight: 800; padding: 1px 4.5px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.25); white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.3);">
            🛫 Launch: ${traj.originName}
          </div>
          <div style="width: 6px; height: 6px; border-radius: 9999px; background: ${traj.color}; box-shadow: 0 0 8px ${traj.color}; margin-top: 2px;"></div>
        </div>
      `;
      const mlib = maplibreRef.current; if (!mlib) return; const launchMarker = new mlib.Marker({ element: launchEl })
        .setLngLat(traj.originCoords)
        .addTo(map);

      // 2. Animated Moving Projectile Marker (Missile 🚀 / Drone 🛸)
      const projEl = document.createElement('div');
      projEl.className = 'select-none pointer-events-none transition-opacity duration-200';
      projEl.style.transform = 'translate(-50%, -50%)';
      projEl.style.display = 'none';
      const projectileMarker = new mlib.Marker({ element: projEl })
        .setLngLat(traj.originCoords)
        .addTo(map);

      // 3. Detonation Impact Explosion Marker (💥 Bomb Blast Shockwave)
      const impactEl = document.createElement('div');
      impactEl.className = 'select-none pointer-events-none transition-opacity duration-200';
      impactEl.style.transform = 'translate(-50%, -50%)';
      impactEl.style.display = 'none';
      const impactMarker = new mlib.Marker({ element: impactEl })
        .setLngLat(traj.targetCoords)
        .addTo(map);

      trajectoryMarkersRef.current.push({
        projectileMarker,
        impactMarker,
        launchMarker,
        points,
        duration: traj.durationSeconds * 1000,
        traj,
        projEl,
        impactEl,
      });
    });

    // SEQUENTIAL PLAYBACK: Exactly ONE missile or drone flies at a time!
    // Each flight takes ~4.5 seconds + 1.2s impact detonation = 5.7s total, then switches to the next strike.
    const STRIKE_CYCLE_DURATION = 5500;

    const animate = () => {
      const now = Date.now();
      const count = trajectoryMarkersRef.current.length;
      if (count === 0) return;

      // Determine which trajectory is active in the sequence
      const activeIdx = Math.floor(now / STRIKE_CYCLE_DURATION) % count;
      const elapsedInCycle = now % STRIKE_CYCLE_DURATION;
      const cycleProgress = elapsedInCycle / STRIKE_CYCLE_DURATION;

      trajectoryMarkersRef.current.forEach((item, idx) => {
        const { projectileMarker, points, traj, projEl, impactEl, launchMarker } = item;
        const launchContainer = launchMarker.getElement();

        if (idx !== activeIdx) {
          // Hide all inactive trajectories completely to prevent any screen clutter
          projEl.style.display = 'none';
          impactEl.style.display = 'none';
          if (launchContainer) launchContainer.style.display = 'none';
          return;
        }

        // Active trajectory: Show launch site
        if (launchContainer) launchContainer.style.display = 'block';

        if (cycleProgress < 0.82) {
          // A. IN-FLIGHT: Projectile moves along the parabolic arc towards target
          projEl.style.display = 'block';
          impactEl.style.display = 'none';

          const flightProgress = cycleProgress / 0.82;
          const floatIdx = flightProgress * (points.length - 1);
          const pIdx = Math.floor(floatIdx);
          const nextIdx = Math.min(pIdx + 1, points.length - 1);
          const sub = floatIdx - pIdx;

          const currentLng = points[pIdx][0] + (points[nextIdx][0] - points[pIdx][0]) * sub;
          const currentLat = points[pIdx][1] + (points[nextIdx][1] - points[pIdx][1]) * sub;

          // Compute angle for missile orientation
          const dx = points[nextIdx][0] - points[pIdx][0];
          const dy = points[nextIdx][1] - points[pIdx][1];
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

          projectileMarker.setLngLat([currentLng, currentLat]);

          const visual = getProjectileVisual(traj);

          projEl.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; position: relative;">
              <!-- Authentic Rotated Combat Asset (Drone / Jet / Ship / Missile) -->
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(${90 - angle}deg); transform-origin: center center;">
                ${visual.svg}
                ${visual.flare}
              </div>
              <!-- Clean Minimal Tag (Origin → Target) with Asset Type Badge -->
              <div style="background: rgba(15,23,42,0.92); color: #ffffff; font-size: 8px; font-weight: 800; padding: 1.5px 5px; border-radius: 4px; white-space: nowrap; border: 1px solid rgba(255,255,255,0.25); box-shadow: 0 2px 6px rgba(0,0,0,0.4); margin-top: 3px; display: flex; align-items: center; gap: 3.5px;">
                <span style="background: ${visual.typeBadgeBg}; color: #ffffff; font-size: 7px; font-weight: 900; padding: 0.5px 3px; border-radius: 2px; text-transform: uppercase;">
                  ${visual.label}
                </span>
                <span>${traj.weaponName}</span>
                <span style="opacity: 0.5;">•</span>
                <span>${traj.originCountry} → ${traj.targetCountry}</span>
              </div>
            </div>
          `;
        } else {
          // B. IMPACT: Bomb / Missile reaches target city and detonates with shockwave explosion
          projEl.style.display = 'none';
          impactEl.style.display = 'block';

          impactEl.innerHTML = `
            <div style="position: relative; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">
              <!-- Outer Expanding Shockwave Ring -->
              <div style="position: absolute; inset: -12px; border-radius: 9999px; background: rgba(220, 38, 38, 0.4); animation: ping 0.8s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
              <!-- Inner Flash Wave -->
              <div style="position: absolute; inset: -3px; border-radius: 9999px; border: 2px solid #f59e0b; background: rgba(245, 158, 11, 0.3);"></div>
              <!-- Detonation Fireball -->
              <div style="font-size: 24px; filter: drop-shadow(0 0 10px #ef4444); transform: scale(1.15);">
                💥
              </div>
              <!-- Clean Impact Tag -->
              <div style="position: absolute; top: -16px; background: #dc2626; color: #ffffff; font-size: 8px; font-weight: 900; padding: 1px 5px; border-radius: 4px; text-transform: uppercase; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.45);">
                💥 IMPACT: ${traj.targetName}
              </div>
            </div>
          `;
        }
      });

      animFrameIdRef.current = requestAnimationFrame(animate);
    };

    animFrameIdRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      trajectoryMarkersRef.current.forEach((t) => {
        t.projectileMarker.remove();
        t.impactMarker.remove();
        t.launchMarker.remove();
      });
      trajectoryMarkersRef.current = [];
    };
  }, [mapLoaded, showTrajectories, selectedEventId, activeTheaterPreset, activeEvent]);

  // Fly Camera to Preset Theater
  const flyToTheater = useCallback(
    (preset: TheaterCameraPreset) => {
      setActiveTheaterPreset(preset.id);
      onPresetChange?.(preset.id);
      const map = mapRef.current;
      if (!map) return;
      map.flyTo({
        center: preset.center,
        zoom: preset.zoom,
        pitch: preset.pitch || 0,
        bearing: 0,
        speed: 1.2,
        curve: 1.42,
      });
    },
    [onPresetChange]
  );

  // Sync external selectedPreset changes to camera
  useEffect(() => {
    if (!selectedPreset) return;
    const targetId = selectedPreset === 'iran' ? 'middle-east' : selectedPreset;
    const target = THEATER_PRESETS.find((p) => p.id === targetId);
    if (target && target.id !== activeTheaterPreset) {
      flyToTheater(target);
    }
  }, [selectedPreset, activeTheaterPreset, flyToTheater]);

  return (
    <div className="h-full max-h-full overflow-hidden flex flex-col font-sans select-none antialiased bg-[#f4f7fb] text-slate-800">
      <style>{'\
        @keyframes autoCycleFill {\
          0% { width: 0%; }\
          100% { width: 100%; }\
        }\
      '}</style>
      {/* Optional Standalone Header */}
      {!hideHeader && (
        <header className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2 shrink-0 z-30 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-50 text-rose-600 border border-rose-200">
              GLOBAL CRISIS MONITOR
            </span>
            <h1 className="text-base font-bold text-slate-900 tracking-tight">
              One Map: All Wars, Catastrophes &amp; Key Events
            </h1>
          </div>
          <div className="bg-rose-50 border border-rose-200/70 px-3 py-1 rounded-xl text-xs font-mono font-bold text-rose-700">
            {visibleEvents.length} active global events
          </div>
        </header>
      )}

      {/* Main Dashboard: Zero-scroll on desktop, full-viewport MapLibre canvas on mobile */}
      <main className="flex-1 min-h-0 overflow-hidden p-0 md:p-3 flex flex-col md:grid md:grid-cols-12 gap-0 md:gap-2.5 relative">
        {/* LEFT COLUMN: Desktop Only Controls Sidebar */}
        <aside
          onMouseEnter={() => {
            userInteractedWithSidebarRef.current = true;
            setAutoHideCountdown(null);
          }}
          onClick={() => {
            userInteractedWithSidebarRef.current = true;
            setAutoHideCountdown(null);
          }}
          className={`${
            sidebarOpen ? 'hidden md:flex' : 'hidden'
          } col-span-12 md:col-span-4 lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-3 flex-col justify-between h-full shadow-xs overflow-hidden transition-all duration-300`}
        >
          {/* Top: Header, Date & Timeline */}
          <div>
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600"></span>
                </span>
                <span className="text-[10px] font-bold tracking-wider uppercase text-rose-700">
                  Global Live Intelligence
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {autoHideCountdown !== null && (
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200/70 animate-pulse">
                    Auto-hide in {autoHideCountdown}s
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    userInteractedWithSidebarRef.current = true;
                    setAutoHideCountdown(null);
                    setSidebarOpen(false);
                  }}
                  className="px-2 py-0.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition cursor-pointer text-[10px] font-bold flex items-center gap-1"
                  title="Hide sidebar controls"
                >
                  <span>◀ Hide</span>
                </button>
              </div>
            </div>

            {/* 2-Hour Autonomous Auto-Fetch Radar Badge */}
            <div className="flex items-center justify-between px-2.5 py-1 mb-2 rounded-lg bg-slate-50 border border-slate-100 text-[9px] font-mono text-slate-600">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`w-1.5 h-1.5 rounded-full ${isAutoSyncing ? 'bg-amber-500 animate-spin' : 'bg-emerald-500'}`} />
                <span className="truncate font-semibold">
                  {isAutoSyncing ? 'Fetching 2h updates...' : `2h Auto-Fetch: Active (${lastSyncedTime})`}
                </span>
              </div>
              <button
                type="button"
                onClick={pollLiveFeed}
                disabled={isAutoSyncing}
                className="text-blue-600 hover:text-blue-800 font-bold ml-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                title="Fetch latest conflict telemetry now"
              >
                Sync ↺
              </button>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="flex items-center gap-2">
                <div className="text-lg sm:text-xl font-black text-rose-600 tracking-tight">
                  {currentDate.display}
                </div>
                {currentDate.isToday && (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-emerald-500 text-white animate-pulse">
                    LIVE
                  </span>
                )}
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                {visibleEvents.length} recorded
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-medium">
              Active Wars, Strikes &amp; Regional Dispatches • Previous 5 Days
            </div>

            {/* Previous 5 Days Day Selector Buttons */}
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                <span>Select Day (Past 5 Days)</span>
                <span className="text-slate-500 font-mono text-[9px]">{currentDate.timeDisplay}</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {timelineWindow.days.map((d) => {
                  const isSelected = selectedDateFilter === d.date;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => jumpToDay(d.date)}
                      className={`py-1.5 px-0.5 rounded-lg text-center transition flex flex-col items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-rose-600 text-white shadow-xs font-extrabold'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                      title={d.full}
                    >
                      <span className="text-[10px] font-bold leading-tight">{d.label}</span>
                      <span
                        className={`text-[8px] font-mono leading-none mt-0.5 ${
                          isSelected ? 'text-rose-100' : d.isLive ? 'text-emerald-600 font-extrabold' : 'text-slate-400'
                        }`}
                      >
                        {d.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Range Presets */}
            <div className="grid grid-cols-3 gap-1 mt-1.5">
              <button
                type="button"
                onClick={() => jumpToDay(timelineWindow.todayIso)}
                className={`py-1 rounded text-[9px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                  selectedDateFilter === timelineWindow.todayIso
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/60'
                }`}
              >
                <span>🔴 Today (24h)</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToDay(timelineWindow.yesterdayIso)}
                className={`py-1 rounded text-[9px] font-bold transition flex items-center justify-center cursor-pointer ${
                  selectedDateFilter === timelineWindow.yesterdayIso
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/60'
                }`}
              >
                <span>Yesterday</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedDateFilter('all')}
                className={`py-1 rounded text-[9px] font-bold transition flex items-center justify-center cursor-pointer ${
                  selectedDateFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/60'
                }`}
              >
                <span>All 5 Days</span>
              </button>
            </div>

            {/* Timeline Slider Track Across 5 Days */}
            <div className="mt-2.5 px-1">
              <input
                type="range"
                min="0"
                max="1000"
                value={sliderVal}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSliderVal(val);
                  const time = timelineWindow.startTime + (val / 1000) * timelineWindow.totalDurationMs;
                  const iso = new Date(time).toISOString().slice(0, 10);
                  setSelectedDateFilter(iso);
                  if (isPlaying) setIsPlaying(false);
                }}
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-600 focus:outline-hidden"
              />
              <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-0.5">
                <span>{timelineWindow.days[0].label} 00:00</span>
                <span>{timelineWindow.days[2].label}</span>
                <span className="text-rose-600 font-bold">{timelineWindow.days[4].label} Live</span>
              </div>
            </div>

            {/* Play Button & Speed Controls */}
            <div className="flex items-center gap-1.5 mt-2.5">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="flex-1 py-1.5 px-3 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98]"
              >
                <span>{isPlaying ? '⏸ Pause Timeline' : '▶ Play 5-Day Loop'}</span>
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

          {/* Middle: Category Filter Buttons with Crisp SVG Icons */}
          <div className="my-2 py-2 border-t border-b border-slate-100 space-y-1">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Crisis Categories (Past 5 Days)
            </div>
            <div className="grid grid-cols-2 gap-1 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`p-1.5 rounded-lg text-left transition flex items-center gap-1.5 cursor-pointer ${
                  activeCategory === 'all'
                    ? 'bg-slate-900 text-white shadow-xs font-black'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/60'
                }`}
              >
                <span>🌐 All Events</span>
              </button>
              {(['ship', 'plane', 'war', 'strike', 'disaster', 'accident', 'treaty'] as const).map((cat) => {
                const meta = CATEGORY_META[cat];
                const isActive = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`p-1.5 rounded-lg text-left transition flex items-center gap-1.5 cursor-pointer ${
                      isActive
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/60'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${
                        isActive ? 'text-white' : 'text-slate-600'
                      }`}
                      dangerouslySetInnerHTML={{ __html: meta.svg }}
                    />
                    <span className="truncate">{meta.name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom: Quick Cartography Style Switcher */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-700">
            <span className="text-[10px] font-bold text-slate-400 uppercase">Map Cartography</span>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
              {(['positron', 'liberty', 'bright'] as const).map((sty) => (
                <button
                  key={sty}
                  type="button"
                  onClick={() => setMapStyle(sty)}
                  className={`px-1.5 py-0.5 rounded capitalize transition ${
                    mapStyle === sty ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {sty === 'positron' ? 'Tactical' : sty === 'liberty' ? 'Street' : 'Topo'}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* MAP CARD: FULL VIEWPORT ON MOBILE, EXPANDED FULL-HEIGHT ON DESKTOP */}
        <div
          className={`${
            sidebarOpen ? 'col-span-12 md:col-span-8 lg:col-span-9' : 'col-span-12'
          } bg-white md:rounded-xl md:border md:border-slate-200/90 relative overflow-hidden md:shadow-xs flex flex-col h-full min-h-0 transition-all duration-300`}
        >
          {/* AUTOMATED LIVE INCIDENT RADAR SPOTLIGHT: Automatically reveals and cycles without requiring user clicks */}
          {currentSpotlightEvent && (
            <div
              className={`absolute ${
                mobileDockState === 'standard' ? 'bottom-20 md:bottom-3' : 'bottom-12 md:bottom-3'
              } left-1/2 -translate-x-1/2 z-20 w-[94%] max-w-xl bg-slate-950/92 hover:bg-slate-950 backdrop-blur-md text-white rounded-xl border border-slate-700/80 p-2 sm:px-3 sm:py-2.5 shadow-2xl transition-all select-none`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="text-[9px] font-mono font-extrabold uppercase tracking-wider text-emerald-400">
                    AUTOMATIC LIVE RADAR
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase text-white shadow-xs"
                    style={{ backgroundColor: CATEGORY_META[currentSpotlightEvent.category]?.color || '#dc2626' }}
                  >
                    {currentSpotlightEvent.category === 'ship' ? '🚢 SHIP CRASH / CARGO' : currentSpotlightEvent.category === 'plane' ? '✈️ PLANE EMERGENCY' : currentSpotlightEvent.category.toUpperCase()}
                  </span>
                  <span className="text-[10px] font-mono text-slate-300">
                    {currentSpotlightEvent.formattedDate}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="truncate min-w-0">
                  <div className="text-xs font-black text-white truncate flex items-center gap-1">
                    <span>{currentSpotlightEvent.title}</span>
                  </div>
                  <div className="text-[10px] text-slate-300 truncate font-medium flex items-center gap-1.5 mt-0.5">
                    {currentSpotlightEvent.fromCountry && (
                      <span className="font-extrabold text-emerald-400">
                        {currentSpotlightEvent.fromCountry} ➔ {currentSpotlightEvent.toCountry}
                      </span>
                    )}
                    {currentSpotlightEvent.casualties ? (
                      <span className="text-rose-300 font-bold truncate">
                        • 💀 {currentSpotlightEvent.casualties}
                      </span>
                    ) : (
                      <span>• 📍 {currentSpotlightEvent.location}</span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedEventId(currentSpotlightEvent.id);
                    const currentZ = mapRef.current?.getZoom() ?? 1.5;
                    const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
                    mapRef.current?.flyTo({
                      center: currentSpotlightEvent.coordinates,
                      zoom: targetZoom,
                      speed: 0.8,
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] shrink-0 transition active:scale-95 cursor-pointer shadow-xs"
                >
                  Inspect Incident
                </button>
              </div>

              {/* Automated 4.5s cycle progress bar */}
              <div className="w-full h-0.5 bg-slate-800 rounded-full mt-1.5 overflow-hidden">
                <div
                  key={autoSpotlightIndex}
                  className="h-full bg-emerald-400 rounded-full"
                  style={{
                    animation: 'autoCycleFill 4.5s linear forwards',
                  }}
                />
              </div>
            </div>
          )}

          {/* Map Floating Action Controls Bar */}
          <div className="absolute top-2 left-2 z-20 flex items-center gap-1.5 bg-white/95 backdrop-blur-md border border-slate-200 p-1 rounded-xl shadow-xs overflow-x-auto max-w-[90%] sm:max-w-none no-scrollbar">
            {/* Show Controls Sidebar (when collapsed) */}
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 bg-slate-900 text-white shadow-xs hover:bg-slate-800 cursor-pointer shrink-0"
                title="Show sidebar controls"
              >
                <span>▶ Show Controls</span>
                <span className="hidden sm:inline font-mono text-[10px] text-slate-300">
                  ({currentDate.display})
                </span>
              </button>
            )}

            {/* Missile & Drone Flight Paths Toggle */}
            <button
              type="button"
              onClick={() => setShowTrajectories(!showTrajectories)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 shrink-0 cursor-pointer ${
                showTrajectories
                  ? 'bg-rose-600 text-white shadow-2xs font-extrabold'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
              title="Toggle animated missile & drone flight paths and detonations"
            >
              <span>🚀</span>
              <span className="hidden xs:inline">Missiles: {showTrajectories ? 'ON' : 'OFF'}</span>
            </button>

            {/* Events Feed Drawer Toggle */}
            <button
              type="button"
              onClick={() => {
                setShowEventsFeed(!showEventsFeed);
                if (!showEventsFeed) setSelectedEventId(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 shrink-0 cursor-pointer ${
                showEventsFeed
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <span>📋</span>
              <span className="hidden xs:inline">Events ({visibleEvents.length})</span>
            </button>

            {/* Google-Style Instant Map Search Bar */}
            <div className="relative flex items-center shrink-0">
              <div className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200/90 px-2 py-1 rounded-lg border border-slate-200/80 transition">
                <span className="text-slate-400 text-xs">🔍</span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  placeholder="Search conflict, city, country..."
                  className="bg-transparent border-none outline-none text-[11px] font-bold text-slate-800 placeholder:text-slate-400 w-[130px] sm:w-[180px]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }}
                    className="text-slate-400 hover:text-slate-700 text-xs font-bold px-0.5 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Instant Search Results Dropdown */}
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute top-[calc(100%+6px)] left-0 w-[270px] sm:w-[320px] bg-white/95 backdrop-blur-md rounded-xl border border-slate-200 shadow-2xl overflow-hidden z-50 p-1 space-y-0.5 animate-in fade-in duration-100">
                  <div className="px-2 py-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-100 flex items-center justify-between">
                    <span>Direct Matches ({searchResults.length})</span>
                    <span className="text-[9px] text-emerald-600 font-bold">● Click to Fly</span>
                  </div>
                  {searchResults.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setSearchOpen(false);
                        setSearchQuery('');
                        const currentZ = mapRef.current?.getZoom() ?? 1.5;
                        const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
                        mapRef.current?.flyTo({
                          center: ev.coordinates,
                          zoom: targetZoom,
                          speed: 0.8,
                        });
                      }}
                      className="p-1.5 rounded-lg hover:bg-rose-50 transition cursor-pointer flex flex-col gap-0.5 text-left border border-transparent hover:border-rose-100"
                    >
                      <div className="font-bold text-slate-900 text-[11px] truncate flex items-center gap-1.5">
                        <span className="text-xs">
                          {ev.category === 'ship' ? '🚢' : ev.category === 'plane' ? '✈️' : ev.category === 'strike' ? '💥' : '⚔️'}
                        </span>
                        <span className="truncate">{ev.title}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate flex items-center justify-between">
                        <span>📍 {ev.location}, {ev.country}</span>
                        {ev.fromCountry && <span className="font-bold text-emerald-600">{ev.fromCountry} ➔ {ev.toCountry}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* MapLibre WebGL Canvas Container */}
          <div
            ref={mapContainerRef}
            className="w-full h-full relative overflow-hidden select-none"
            style={{ minHeight: '100%', background: '#e2e8f0' }}
          />

          {/* COMPACT & MINIMALIST INCIDENT CARD */}
          {activeEvent && (
            <div className="absolute top-2.5 right-2.5 z-30 w-[260px] sm:w-[285px] max-w-[calc(100%-20px)] max-h-[310px] flex flex-col bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-xl overflow-hidden animate-in fade-in slide-in-from-right duration-150 text-xs">
              {/* Header: Category Badge & Close Button */}
              <div className="px-2.5 py-1.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/80">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase text-white shadow-2xs"
                    style={{ backgroundColor: CATEGORY_META[activeEvent.category]?.color || '#dc2626' }}
                  >
                    {activeEvent.category === 'ship'
                      ? '🚢 SHIP'
                      : activeEvent.category === 'plane'
                      ? '✈️ PLANE'
                      : activeEvent.category.toUpperCase()}
                  </span>
                  <span className="text-[9.5px] font-mono font-bold text-slate-500 truncate">
                    {activeEvent.formattedDate}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEventId(null)}
                  className="w-5 h-5 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-200 transition cursor-pointer text-xs font-bold"
                  title="Close details"
                >
                  ✕
                </button>
              </div>

              {/* Scrollable Tactical Details */}
              <div className="p-2.5 overflow-y-auto space-y-1.5 custom-scrollbar text-[11px] leading-relaxed">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-[11.5px] leading-snug">
                    {activeEvent.title}
                  </h3>
                  <div className="text-[9.5px] text-slate-500 font-medium mt-0.5 flex items-center gap-1">
                    <span>📍</span>
                    <span className="truncate">
                      {activeEvent.location}, {activeEvent.country}
                    </span>
                  </div>
                </div>

                {/* From Country ➔ To Country Corridor */}
                {(activeEvent.fromCountry || activeEvent.toCountry) && (
                  <div className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200/80 text-[10px] font-bold text-slate-800 flex items-center justify-between">
                    <span className="text-slate-500 font-semibold text-[9px]">Corridor:</span>
                    <div className="flex items-center gap-1 font-bold">
                      <span>{activeEvent.fromCountry || activeEvent.country}</span>
                      <span className="text-rose-600 font-black">➔</span>
                      <span>{activeEvent.toCountry || activeEvent.country}</span>
                    </div>
                  </div>
                )}

                {/* Who Fired & Target Struck */}
                {(activeEvent.whoFired || activeEvent.target) && (
                  <div className="text-[10px] bg-slate-50 p-1.5 rounded border border-slate-100 space-y-0.5">
                    {activeEvent.whoFired && (
                      <div className="flex items-start gap-1">
                        <span className="font-bold text-slate-600 shrink-0">Initiator:</span>
                        <span className="text-slate-900 font-semibold truncate">{activeEvent.whoFired}</span>
                      </div>
                    )}
                    {activeEvent.target && (
                      <div className="flex items-start gap-1">
                        <span className="font-bold text-slate-600 shrink-0">Target:</span>
                        <span className="text-slate-900 font-semibold truncate">{activeEvent.target}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Casualties / Losses */}
                {(activeEvent.casualties || activeEvent.casualtiesOrDamage) && (
                  <div className="p-1.5 rounded bg-rose-50 border border-rose-200/80 text-[10px] text-rose-900 font-medium">
                    <span className="font-black text-rose-950 uppercase tracking-wider text-[9px] mr-1">💀 Casualties:</span>
                    <span>{activeEvent.casualties || activeEvent.casualtiesOrDamage}</span>
                  </div>
                )}

                {/* Summary */}
                <div className="text-slate-700 text-[10.5px] leading-snug">
                  {activeEvent.description}
                </div>

                {/* Weapons / Assets Used */}
                {activeEvent.weaponsOrMagnitude && (
                  <div className="text-[9.5px] text-slate-600 font-mono bg-slate-50 p-1 rounded border border-slate-100 truncate">
                    <span className="font-bold text-slate-800">Assets: </span>
                    {activeEvent.weaponsOrMagnitude}
                  </div>
                )}

                {/* Verification & Editorial Status */}
                <div className="text-[9px] font-mono text-slate-600 flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-1 min-w-0 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <span className="font-bold truncate text-slate-700">Dispatch: Verified Situation Report</span>
                  </div>
                  <span className="text-[9px] font-semibold text-emerald-700 shrink-0">
                    ✓ Cross-Verified
                  </span>
                </div>
              </div>

              {/* Compact Footer Action */}
              <div className="p-1.5 border-t border-slate-100 bg-slate-50/60 flex items-center gap-1 shrink-0">
                {(() => {
                  const traj = STRIKE_TRAJECTORIES.find(
                    (t) =>
                      t.associatedEventId === activeEvent.id ||
                      (Math.abs(t.targetCoords[0] - activeEvent.coordinates[0]) < 0.25 &&
                        Math.abs(t.targetCoords[1] - activeEvent.coordinates[1]) < 0.25)
                  );
                  if (traj) {
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTrajectories(true);
                          const minLng = Math.min(traj.originCoords[0], traj.targetCoords[0]);
                          const maxLng = Math.max(traj.originCoords[0], traj.targetCoords[0]);
                          const minLat = Math.min(traj.originCoords[1], traj.targetCoords[1]);
                          const maxLat = Math.max(traj.originCoords[1], traj.targetCoords[1]);
                          mapRef.current?.fitBounds(
                            [
                              [minLng, minLat],
                              [maxLng, maxLat],
                            ],
                            { padding: 50, maxZoom: 3.5, speed: 0.8 }
                          );
                        }}
                        className="flex-1 py-1 px-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[9.5px] font-bold transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <span>🚀 Replay</span>
                      </button>
                    );
                  }
                  return null;
                })()}

                <button
                  type="button"
                  onClick={() => {
                    const currentZ = mapRef.current?.getZoom() ?? 1.5;
                    const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
                    mapRef.current?.flyTo({
                      center: activeEvent.coordinates,
                      zoom: targetZoom,
                      speed: 0.8,
                    });
                  }}
                  className="flex-1 py-1 px-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-white text-[9.5px] font-bold transition flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>🎯 Center</span>
                </button>
              </div>
            </div>
          )}

          {/* SLIDE-OVER EVENTS LIST (When user clicks Events Feed button) */}
          {showEventsFeed && !activeEvent && (
            <div className="absolute top-2.5 right-2.5 bottom-2.5 w-[330px] sm:w-[380px] max-w-[calc(100%-20px)] z-30 flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-right duration-200">
              <div className="p-3 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono uppercase font-bold text-slate-600">
                    CHRONOLOGICAL EVENTS FEED
                  </span>
                  <span className="text-[10px] font-bold text-rose-600 font-mono px-1.5 py-0.2 rounded bg-rose-50">
                    {visibleEvents.length} shown
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEventsFeed(false)}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 transition cursor-pointer text-sm font-bold"
                  title="Close events feed"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1.5 custom-scrollbar text-xs">
                {visibleEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        setShowEventsFeed(false);
                        const currentZ = mapRef.current?.getZoom() ?? 1.5;
                        const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
                        mapRef.current?.flyTo({
                          center: ev.coordinates,
                          zoom: targetZoom,
                          speed: 0.8,
                        });
                      }}
                      className="p-2 rounded-xl transition cursor-pointer bg-slate-50/80 hover:bg-rose-50/80 border border-slate-100 hover:border-rose-200 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${
                            ev.category === 'war'
                              ? 'bg-rose-100 text-rose-800'
                              : ev.category === 'strike'
                              ? 'bg-red-100 text-red-800'
                              : ev.category === 'disaster'
                              ? 'bg-orange-100 text-orange-800'
                              : ev.category === 'accident'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {ev.category}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{ev.formattedDate}</span>
                      </div>
                      <div className="font-bold text-slate-800 text-[11.5px] leading-snug truncate">
                        {ev.title}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        📍 {ev.location}, {ev.country}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* MOBILE FIXED POSITION HUD (Thumb-friendly, retractable with Hide/Show) */}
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
              <span>▲ Show Map Controls ({currentDate.display})</span>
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
                  {visibleEvents.length} events
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileDockState('expanded')}
                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold flex items-center gap-1 transition active:scale-95 cursor-pointer"
                >
                  <span>▲ Theaters &amp; Dossier</span>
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
                    const val = Number(e.target.value);
                    setSliderVal(val);
                    const time = timelineWindow.startTime + (val / 1000) * timelineWindow.totalDurationMs;
                    const iso = new Date(time).toISOString().slice(0, 10);
                    setSelectedDateFilter(iso);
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

        {/* 3. EXPANDED BOTTOM DRAWER */}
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
                    📰 Incident Dossier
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
              {/* TAB 1: TIMELINE & CAMERAS */}
              {mobileActiveTab === 'timeline' && (
                <div className="space-y-3">
                  {/* Camera Jump Presets */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Quick Camera FlyTo
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {THEATER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            flyToTheater(preset);
                            setMobileDockState('standard');
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold border transition flex items-center gap-1.5 ${
                            activeTheaterPreset === preset.id
                              ? 'bg-rose-50 border-rose-300 text-rose-700'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <span>{preset.flag}</span>
                          <span className="truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Previous 5 Days Jump Buttons */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex justify-between">
                      <span>Timeline: Previous 5 Days</span>
                      <span className="text-slate-500 font-mono">{currentDate.timeDisplay}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {timelineWindow.days.map((d) => {
                        const isSelected = selectedDateFilter === d.date;
                        return (
                          <button
                            key={d.date}
                            type="button"
                            onClick={() => {
                              jumpToDay(d.date);
                              setMobileDockState('standard');
                            }}
                            className={`py-1.5 px-0.5 rounded-lg text-xs font-bold font-mono transition text-center flex flex-col items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'bg-rose-600 text-white shadow-xs font-extrabold'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                          >
                            <span>{d.label}</span>
                            <span
                              className={`text-[8px] ${
                                isSelected ? 'text-rose-100' : d.isLive ? 'text-emerald-600 font-bold' : 'text-slate-400'
                              }`}
                            >
                              {d.badge}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Filter Chips */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                      Category Filter
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: 'all', label: '🌐 All' },
                        { id: 'ship', label: '🚢 Ships & Cargo' },
                        { id: 'plane', label: '✈️ Planes & Air' },
                        { id: 'war', label: '⚔️ Wars' },
                        { id: 'strike', label: '💥 Strikes' },
                        { id: 'disaster', label: '🌪️ Disasters' },
                        { id: 'accident', label: '⚠️ Accidents' },
                        { id: 'treaty', label: '🕊️ Treaties' },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.id as any)}
                          className={`py-1 rounded text-[10px] font-bold transition ${
                            activeCategory === cat.id
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: INCIDENT DOSSIER */}
              {mobileActiveTab === 'dossier' && (
                activeEvent ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 uppercase">
                        {activeEvent.category} • {activeEvent.severity}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-500">
                        {activeEvent.formattedDate}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">
                      {activeEvent.title}
                    </h3>
                    <div className="text-[11px] text-slate-500 font-medium">
                      📍 {activeEvent.location}, {activeEvent.country}
                    </div>

                    {/* Corridor */}
                    {(activeEvent.fromCountry || activeEvent.toCountry) && (
                      <div className="px-2 py-1 rounded bg-slate-100 text-[11px] font-bold text-slate-800 flex items-center justify-between">
                        <span className="text-slate-500 text-[10px]">Corridor:</span>
                        <span>{activeEvent.fromCountry || activeEvent.country} ➔ {activeEvent.toCountry || activeEvent.country}</span>
                      </div>
                    )}

                    {/* Who Fired & Target */}
                    {(activeEvent.whoFired || activeEvent.target) && (
                      <div className="p-2 rounded bg-slate-50 border border-slate-100 text-[11px] space-y-0.5">
                        {activeEvent.whoFired && <div><span className="font-extrabold text-slate-700">Initiator:</span> {activeEvent.whoFired}</div>}
                        {activeEvent.target && <div><span className="font-extrabold text-slate-700">Target:</span> {activeEvent.target}</div>}
                      </div>
                    )}

                    {/* Casualties */}
                    {(activeEvent.casualties || activeEvent.casualtiesOrDamage) && (
                      <div className="text-xs text-rose-800 font-bold bg-rose-50 p-2 rounded border border-rose-200">
                        💀 {activeEvent.casualties || activeEvent.casualtiesOrDamage}
                      </div>
                    )}

                    <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      {activeEvent.description}
                    </p>
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Tap any conflict, strike, or disaster marker on the map to view its detailed intelligence dossier.
                  </div>
                )
              )}

              {/* TAB 3: EVENTS LIST */}
              {mobileActiveTab === 'events' && (
                <div className="space-y-1">
                  {visibleEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        const currentZ = mapRef.current?.getZoom() ?? 1.5;
                        const targetZoom = currentZ < 2.0 ? 2.3 : Math.min(currentZ, 2.8);
                        mapRef.current?.flyTo({
                          center: ev.coordinates,
                          zoom: targetZoom,
                          speed: 0.8,
                        });
                        setMobileDockState('standard');
                      }}
                      className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-between cursor-pointer transition"
                    >
                      <div className="truncate pr-2">
                        <div className="font-bold text-slate-900 text-xs truncate">
                          {ev.title}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          📍 {ev.location} • {ev.country}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {ev.date}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
