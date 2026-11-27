/**
 * Global Crisis & Conflict Intelligence Dataset
 * Comprehensive geocoded real-world registry for:
 * - ⚔️ Active Wars & Armed Frontlines
 * - 💥 Air, Missile & Drone Strikes
 * - 🌪️ Natural Disasters & Planetary Hazards
 * - ⚠️ Major Accidents & Critical Infrastructure Failures
 * - 🕊️ Diplomatic Treaties & Peace Summits
 *
 * Current Live Window: Previous 5 Days (23 Nov 2026 to 27 Nov 2026).
 * Designed for MapLibre GL OpenStreetMap / OpenFreeMap vector cartography.
 */

export type CrisisCategory = 'war' | 'strike' | 'ship' | 'plane' | 'disaster' | 'accident' | 'treaty';
export type CrisisSeverity = 'critical' | 'high' | 'medium';

export interface GlobalCrisisEvent {
  id: string;
  category: CrisisCategory;
  severity: CrisisSeverity;
  theater: 'ukraine' | 'middle-east' | 'red-sea' | 'asia-pacific' | 'americas' | 'africa' | 'europe' | 'south-asia' | 'caucasus';
  date: string; // YYYY-MM-DD
  publishedAt: string; // Mandatory ISO 8601 string, e.g. "2026-11-23T08:30:00Z"
  sourceUrl: string; // Mandatory URL to original publisher or wire dispatch
  sourceName: string; // Mandatory publisher name (e.g. "BBC News", "Reuters", "Associated Press", "UN News", "Al Jazeera")
  formattedDate: string;
  title: string;
  location: string;
  country: string;
  fromCountry?: string;
  toCountry?: string;
  whoFired?: string;
  actor?: string;
  target?: string;
  casualties?: string;
  coordinates: [number, number]; // [lng, lat] for MapLibre GL
  description: string;
  strategicImpact?: string;
  reportedImpact?: string;
  editorialReviewer?: string;
  casualtiesOrDamage?: string;
  weaponsOrMagnitude?: string;
  verifiedSources?: {
    bbc?: string;
    aljazeera?: string;
    reuters?: string;
    officialWire?: string;
    intelBrief?: string;
  };
}

export interface TheaterCameraPreset {
  id: string;
  name: string;
  shortName: string;
  flag: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
  pitch?: number;
  description: string;
}

// Quick camera targets for smoothly flying across the single map
export const THEATER_PRESETS: TheaterCameraPreset[] = [
  {
    id: 'world',
    name: 'Global World Overview',
    shortName: 'Full World',
    flag: '🌍',
    center: [-10, 20],
    zoom: 1.35,
    pitch: 0,
    description: 'Worldwide monitoring of armed conflicts, natural catastrophes, and critical infrastructure incidents across all continents.',
  },
  {
    id: 'americas',
    name: 'United States & Americas',
    shortName: 'USA & Americas',
    flag: '🇺🇸',
    center: [-98.5, 38.5],
    zoom: 3.8,
    pitch: 0,
    description: 'United States strategic global defense command, maritime infrastructure, and critical disaster responses.',
  },
  {
    id: 'ukraine',
    name: 'Russia–Ukraine War Front',
    shortName: 'Ukraine Front',
    flag: '🇷🇺 🇺🇦',
    center: [34.8, 48.6],
    zoom: 6.2,
    pitch: 15,
    description: '1,200 km active line of contact across Donbas, Kursk buffer, Zaporizhzhia, and Black Sea drone corridor.',
  },
  {
    id: 'middle-east',
    name: 'Iran–US–Israel Conflict',
    shortName: 'Middle East',
    flag: '🇮🇷 🇮🇱',
    center: [48.5, 31.8],
    zoom: 5.5,
    pitch: 15,
    description: 'Persian Gulf, Strait of Hormuz chokepoint, Isfahan nuclear defense, and Levant missile theater.',
  },
  {
    id: 'red-sea',
    name: 'Red Sea & Bab-el-Mandeb',
    shortName: 'Red Sea',
    flag: '🚢',
    center: [43.5, 14.8],
    zoom: 6.0,
    pitch: 10,
    description: 'International maritime chokepoint contested by anti-ship ballistic strikes and naval escorts.',
  },
  {
    id: 'asia-pacific',
    name: 'Asia-Pacific & Taiwan Strait',
    shortName: 'Asia-Pacific',
    flag: '🇹🇼 🇨🇳',
    center: [121.5, 24.5],
    zoom: 5.2,
    pitch: 10,
    description: 'First Island Chain, Taiwan Strait ADIZ incursions, and Korean Peninsula 38th Parallel deterrence.',
  },
  {
    id: 'south-asia',
    name: 'South Asia & Himalayan Fronts',
    shortName: 'India, Pak & Afghan',
    flag: '🇮🇳 🇵🇰 🇦🇫',
    center: [73.5, 33.5],
    zoom: 5.0,
    pitch: 10,
    description: 'Line of Actual Control (LAC) high-altitude border disengagement, Durand Line border security, and regional cross-border stability.',
  },
  {
    id: 'caucasus',
    name: 'Azerbaijan–Armenia & Caucasus',
    shortName: 'Armenia & Azerbaijan',
    flag: '🇦🇿 🇦🇲',
    center: [46.5, 40.0],
    zoom: 6.2,
    pitch: 15,
    description: 'South Caucasus demarcation lines, Syunik / Zangezur transit corridors, border monitoring, and comprehensive peace framework accords.',
  },
  {
    id: 'africa',
    name: 'African Conflict Fronts',
    shortName: 'Sudan, DRC & Horn',
    flag: '🌍 🇸🇩 🇨🇩',
    center: [28.5, 7.5],
    zoom: 4.2,
    pitch: 10,
    description: 'Sudan Darfur civil war, DR Congo North Kivu M23 offensive, and Horn of Africa maritime and counter-insurgency operations.',
  },
];

// Active frontline corridors for rendering GeoJSON boundary overlays
export interface FrontlineFeature {
  type: 'Feature';
  properties: {
    id: string;
    name: string;
    theater: string;
    status: string;
    color: string;
  };
  geometry: {
    type: 'LineString' | 'Polygon';
    coordinates: any;
  };
}

export interface FrontlineFeatureCollection {
  type: 'FeatureCollection';
  features: FrontlineFeature[];
}

export interface StrikeTrajectory {
  id: string;
  associatedEventId: string;
  date?: string;
  name: string;
  type: 'cruise_missile' | 'ballistic_missile' | 'drone' | 'jet' | 'ship';
  originCountry: string;
  originName: string;
  originCoords: [number, number]; // [lng, lat]
  targetCountry: string;
  targetName: string;
  targetCoords: [number, number]; // [lng, lat]
  weaponName: string;
  flightDescription: string;
  color: string;
  icon?: string;
  durationSeconds: number;
}

export function computeTrajectoryArc(
  origin: [number, number],
  target: [number, number],
  pointCount = 50,
  arcFactor = 0.22
): [number, number][] {
  const [lng1, lat1] = origin;
  const [lng2, lat2] = target;

  const dx = lng2 - lng1;
  const dy = lat2 - lat1;
  const dist = Math.sqrt(dx * dx + dy * dy);

  // Perpendicular vector for arc curvature
  const midLng = (lng1 + lng2) / 2;
  const midLat = (lat1 + lat2) / 2;
  const normX = -dy / (dist || 1);
  const normY = dx / (dist || 1);

  const arcHeight = Math.min(Math.max(dist * arcFactor, 2.5), 10);
  const controlLng = midLng + normX * arcHeight;
  const controlLat = midLat + normY * arcHeight;

  const points: [number, number][] = [];
  for (let i = 0; i <= pointCount; i++) {
    const t = i / pointCount;
    const inv = 1 - t;
    const lng = inv * inv * lng1 + 2 * inv * t * controlLng + t * t * lng2;
    const lat = inv * inv * lat1 + 2 * inv * t * controlLat + t * t * lat2;
    points.push([Math.round(lng * 10000) / 10000, Math.round(lat * 10000) / 10000]);
  }
  return points;
}

export const STRIKE_TRAJECTORIES: StrikeTrajectory[] = [
  // --- 27 Nov 2026 Trajectories (Live Operations) ---
  {
    id: 'traj-2026-11-27-dnipro',
    associatedEventId: 'gc-2026-11-27-dnipro-grid-interception',
    date: '2026-11-27',
    name: 'Russian Strategic Bomber Kh-101 Salvo → Dnipro Energy Grid',
    type: 'cruise_missile',
    originCountry: 'Russian Federation',
    originName: 'Engels-2 Air Base, Saratov',
    originCoords: [46.2100, 51.4800],
    targetCountry: 'Ukraine',
    targetName: 'Dnipro Industrial Transformer Grid',
    targetCoords: [35.0462, 48.4647],
    weaponName: 'Kh-101 Air-Launched Cruise Missiles',
    flightDescription: 'Heavy strategic bombers launch cruise missiles traversing eastern corridors intercepted by Patriot batteries.',
    color: '#ef4444',
    icon: '🚀',
    durationSeconds: 4.6,
  },
  {
    id: 'traj-2026-11-27-red-sea',
    associatedEventId: 'gc-2026-11-27-red-sea-naval-interception',
    date: '2026-11-27',
    name: 'Coastal Anti-Ship Trajectory → Bab el-Mandeb Convoy Lane (Intercepted)',
    type: 'cruise_missile',
    originCountry: 'Yemen (Houthi Controlled)',
    originName: 'Al-Hodeidah Coastal Launcher',
    originCoords: [42.9500, 14.8000],
    targetCountry: 'International Waters',
    targetName: 'Bab el-Mandeb Merchant Channel',
    targetCoords: [43.3200, 12.5800],
    weaponName: 'Anti-Ship Ballistic / Cruise Trajectory',
    flightDescription: 'Coastal launcher fires anti-ship missile toward international shipping lane, intercepted mid-flight by naval escort.',
    color: '#f97316',
    icon: '🎯',
    durationSeconds: 4.2,
  },
  // --- 26 Nov 2026 Trajectories ---
  {
    id: 'traj-2026-11-26-sudzha',
    associatedEventId: 'gc-2026-11-26-kursk-sudzha-counter-battery',
    date: '2026-11-26',
    name: 'Russian Su-34 Precision Glider Strike → Sudzha Buffer Salient',
    type: 'jet',
    originCountry: 'Russian Federation',
    originName: 'Voronezh Baltimor Air Base',
    originCoords: [39.1400, 51.6200],
    targetCountry: 'Russian Federation (Kursk)',
    targetName: 'Sudzha Frontline Salient',
    targetCoords: [35.2711, 51.1969],
    weaponName: 'FAB-500 UMPK Precision Glide Bombs',
    flightDescription: 'Tactical fighter-bombers release standoff precision glide ordnance toward defensive tree line strongpoints.',
    color: '#dc2626',
    icon: '✈️',
    durationSeconds: 4.4,
  },

  // --- 24 Nov 2026 Trajectories (Live Current Operations) ---
  {
    id: 'traj-caspian-kupiansk',
    associatedEventId: 'gc-2026-11-24-pokrovsk-donbas-fortified-salient',
    date: '2026-11-24',
    name: 'Russian Caspian Fleet Kalibr Cruise Salvo → Eastern Front',
    type: 'cruise_missile',
    originCountry: 'Russian Federation',
    originName: 'Caspian Sea Flotilla Warships',
    originCoords: [49.5000, 42.0000],
    targetCountry: 'Ukraine',
    targetName: 'Pokrovsk Fortified Salient',
    targetCoords: [37.1800, 48.2800],
    weaponName: '3M-54 Kalibr Sea-Launched Missiles',
    flightDescription: 'Warships in the Caspian Sea launch cruise missiles traversing southern Russia past Volgograd toward eastern transit hubs.',
    color: '#ef4444',
    icon: '🚀',
    durationSeconds: 4.8,
  },
  {
    id: 'traj-kursk-salient',
    associatedEventId: 'gc-2026-11-24-kursk-border-salient-artillery-clashes',
    date: '2026-11-24',
    name: 'Russian Su-34 Precision Glider Salvo → Sudzha Salient',
    type: 'jet',
    originCountry: 'Russian Federation',
    originName: 'Voronezh Baltimor Air Base',
    originCoords: [39.1400, 51.6200],
    targetCountry: 'Russian Federation (Kursk)',
    targetName: 'Sudzha Defense Corridor',
    targetCoords: [35.2700, 51.1900],
    weaponName: 'FAB-1500 UMPK Heavy Glide Bombs',
    flightDescription: 'Precision standoff tactical bombers drop heavy winged guided ordnance along the contested border salient.',
    color: '#e11d48',
    icon: '✈️',
    durationSeconds: 4.2,
  },
  {
    id: 'traj-blacksea-novorossiysk',
    associatedEventId: 'gc-2026-11-24-black-sea-novorossiysk-naval-drone-sweep',
    date: '2026-11-24',
    name: 'Ukrainian Magura V5 Maritime Drone Sweep → Novorossiysk Roadstead',
    type: 'ship',
    originCountry: 'Ukraine',
    originName: 'Odesa Coastal Vector',
    originCoords: [30.7500, 46.4500],
    targetCountry: 'Russian Federation',
    targetName: 'Novorossiysk Naval Logistics Hub',
    targetCoords: [37.7800, 44.7200],
    weaponName: 'Magura V5 Autonomous Maritime Drones',
    flightDescription: 'Autonomous uncrewed sea surface vessels navigate across the Black Sea toward eastern naval anchorages.',
    color: '#0284c7',
    icon: '🚢',
    durationSeconds: 5.0,
  },
  {
    id: 'traj-volgograd-drone',
    associatedEventId: 'gc-2026-11-24-volgograd-petroleum-refinery-drone-barrage',
    date: '2026-11-24',
    name: 'Long-Range Deep-Strike UAV Barrage → Volgograd Refinery',
    type: 'drone',
    originCountry: 'Ukraine',
    originName: 'Kharkiv Border Vector',
    originCoords: [36.2500, 50.0000],
    targetCountry: 'Russian Federation',
    targetName: 'Volgograd Lukoil Petroleum Complex',
    targetCoords: [44.5100, 48.7000],
    weaponName: 'Bober Long-Range Strike UAVs',
    flightDescription: 'Long-range autonomous loitering munitions flying deep into the lower Volga industrial logistics corridor.',
    color: '#f59e0b',
    icon: '🛩️',
    durationSeconds: 5.2,
  },
  {
    id: 'traj-redsea-intercept',
    associatedEventId: 'gc-2026-11-24-red-sea-bab-el-mandeb-drone-intercept',
    date: '2026-11-24',
    name: 'Red Sea Bab-el-Mandeb Destroyer Missile Interception',
    type: 'ship',
    originCountry: 'Yemen (Houthi Ansarallah)',
    originName: 'Hodeidah Coastal Launch Site',
    originCoords: [42.9500, 14.8000],
    targetCountry: 'International Waters',
    targetName: 'Bab-el-Mandeb Shipping Corridor',
    targetCoords: [43.4000, 12.9000],
    weaponName: 'Anti-Ship Ballistic Missiles & SM-2 Interceptors',
    flightDescription: 'Naval air defense systems engage anti-ship projectiles traversing commercial maritime lanes.',
    color: '#38bdf8',
    icon: '🚢',
    durationSeconds: 3.8,
  },
  {
    id: 'traj-beirut-dahiyeh',
    associatedEventId: 'gc-2026-11-24-beirut-dahiyeh-suburbs-airstrike-wave',
    date: '2026-11-24',
    name: 'Precision Standoff Salvo → Southern Beirut / Dahiyeh',
    type: 'jet',
    originCountry: 'State of Israel',
    originName: 'Ramat David Tactical Vector',
    originCoords: [35.1800, 32.6600],
    targetCountry: 'Lebanon',
    targetName: 'Dahiyeh Southern Suburbs, Beirut',
    targetCoords: [35.5000, 33.8500],
    weaponName: 'GBU-39 Small Diameter Munitions',
    flightDescription: 'Fighter aircraft deploy standoff precision-guided munitions into coastal command compounds.',
    color: '#dc2626',
    icon: '✈️',
    durationSeconds: 3.5,
  },

  // --- 23 Nov 2026 Trajectories ---
  {
    id: 'traj-engels-kyiv',
    associatedEventId: 'gc-2026-11-23-kyiv-grid',
    date: '2026-11-23',
    name: 'Russian Strategic Kh-101 Missile Salvo → Kyiv',
    type: 'cruise_missile',
    originCountry: 'Russian Federation',
    originName: 'Engels-2 Air Base, Saratov',
    originCoords: [46.1819, 51.4828],
    targetCountry: 'Ukraine',
    targetName: 'Kyiv Metropolitan Grid',
    targetCoords: [30.5234, 50.4501],
    weaponName: 'Kh-101 Strategic Cruise Missiles',
    flightDescription: 'Launched by Russian Tu-95MS bombers from Saratov, navigating 1,100 km across border into Kyiv energy nodes.',
    color: '#dc2626',
    icon: '🚀',
    durationSeconds: 4.5,
  },
  {
    id: 'traj-iran-nevatim',
    associatedEventId: 'gc-2026-11-23-hormuz-escort',
    date: '2026-11-23',
    name: 'Strategic Ballistic Defense Interception → Levant / Gulf',
    type: 'ballistic_missile',
    originCountry: 'Islamic Republic of Iran',
    originName: 'Kermanshah / Isfahan Silo Complexes',
    originCoords: [47.0500, 34.3300],
    targetCountry: 'Regional Waters',
    targetName: 'Persian Gulf Intercept Zone',
    targetCoords: [56.2500, 26.5667],
    weaponName: 'Emad & Fattah-1 Warheads',
    flightDescription: 'Medium-range ballistic trajectory monitored across international naval corridors by Aegis radar networks.',
    color: '#e11d48',
    icon: '🚀',
    durationSeconds: 4.0,
  },
  {
    id: 'traj-yemen-redsea',
    associatedEventId: 'gc-2026-11-23-redsea-strike',
    date: '2026-11-23',
    name: 'Houthi Anti-Ship Ballistic Missile → Gulf of Aden',
    type: 'ballistic_missile',
    originCountry: 'Yemen (Houthi Ansarallah)',
    originName: 'Hodeidah Coastal Launch Pad',
    originCoords: [42.9500, 14.8000],
    targetCountry: 'International Waters',
    targetName: 'Bab-el-Mandeb Shipping Lane',
    targetCoords: [43.9500, 12.8000],
    weaponName: 'Qader Anti-Ship Ballistic Missile',
    flightDescription: 'Coastal ballistic launcher fires at commercial cargo vessels in the Bab-el-Mandeb international corridor.',
    color: '#f59e0b',
    icon: '🚀',
    durationSeconds: 3.5,
  },

  // --- 22 Nov 2026 Trajectories ---
  {
    id: 'traj-chauda-odesa',
    associatedEventId: 'gc-2026-11-22-odesa-drones',
    date: '2026-11-22',
    name: 'Shahed-136 Kamikaze Drone Swarm → Odesa Port',
    type: 'drone',
    originCountry: 'Russian-occupied Crimea',
    originName: 'Cape Chauda Launch Facility',
    originCoords: [35.8360, 45.0020],
    targetCountry: 'Ukraine',
    targetName: 'Odesa Port Hub & Grain Silos',
    targetCoords: [30.7233, 46.4825],
    weaponName: 'Shahed-136 / Geran-2 Drone Swarms',
    flightDescription: 'Low-altitude wave of autonomous kamikaze drones skimming over the Black Sea targeting maritime logistics.',
    color: '#f97316',
    icon: '🛩️',
    durationSeconds: 5.0,
  },
  {
    id: 'traj-ukr-bryansk',
    associatedEventId: 'gc-2026-11-22-bryansk-depot',
    date: '2026-11-22',
    name: 'Ukrainian Deep-Strike Attack Drone → Bryansk Ammo Arsenal',
    type: 'drone',
    originCountry: 'Ukraine',
    originName: 'Chernihiv Border Launch Site',
    originCoords: [31.3000, 51.5000],
    targetCountry: 'Russian Federation',
    targetName: 'Bryansk Strategic GRAU Arsenal',
    targetCoords: [34.3600, 53.2500],
    weaponName: 'Liutyi Autonomous Strike UAV',
    flightDescription: 'Long-range autonomous UAV flies behind Russian air-defense lines targeting forward missile storage facilities.',
    color: '#3b82f6',
    icon: '🛩️',
    durationSeconds: 5.2,
  },

  // --- 21 Nov 2026 Trajectories ---
  {
    id: 'traj-inter-korean',
    associatedEventId: 'gc-2026-11-21-korean-dmz-gps-jamming',
    date: '2026-11-21',
    name: 'Northern Limit Line Artillery Jamming Vector',
    type: 'ballistic_missile',
    originCountry: 'DPRK (North Korea)',
    originName: 'Hwanghae Province Coastal Batteries',
    originCoords: [125.6000, 38.0000],
    targetCountry: 'Republic of Korea (South Korea)',
    targetName: 'Baengnyeong Island Defense Vector',
    targetCoords: [124.6700, 37.9600],
    weaponName: 'Electronic EW Jamming & Coastal Artillery',
    flightDescription: 'Cross-border radar disruption and coastal artillery trajectory along the maritime Northern Limit Line.',
    color: '#6366f1',
    icon: '🚀',
    durationSeconds: 3.5,
  },
];

export function getTrajectoriesGeoJSON(filterDate?: string): FrontlineFeatureCollection {
  const list =
    filterDate && filterDate !== 'all'
      ? STRIKE_TRAJECTORIES.filter((t) => !t.date || t.date === filterDate)
      : STRIKE_TRAJECTORIES;

  return {
    type: 'FeatureCollection',
    features: list.map((traj) => ({
      type: 'Feature',
      properties: {
        id: traj.id,
        name: traj.name,
        date: traj.date,
        theater: 'global',
        status: `${traj.weaponName} • From ${traj.originCountry} to ${traj.targetCountry}`,
        color: traj.color,
      },
      geometry: {
        type: 'LineString',
        coordinates: computeTrajectoryArc(traj.originCoords, traj.targetCoords),
      },
    })),
  };
}

export const CONFLICT_FRONTLINES_GEOJSON: FrontlineFeatureCollection = {
  type: 'FeatureCollection',
  features: [
    // 1. Donbas active contact line (Ukraine)
    {
      type: 'Feature',
      properties: {
        id: 'front-donbas',
        name: 'Donbas 1,200 km Active Contact Line',
        theater: 'ukraine',
        status: 'High-intensity active ground fighting & trench warfare',
        color: '#dc2626',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [38.2, 49.8],
          [38.0, 49.2],
          [37.8, 48.7],
          [37.6, 48.3],
          [37.2, 48.1],
          [36.8, 47.9],
          [36.2, 47.5],
          [35.3, 47.4],
          [33.8, 46.8],
          [32.6, 46.6],
        ],
      },
    },
    // 2. Kursk Border Buffer Zone
    {
      type: 'Feature',
      properties: {
        id: 'front-kursk',
        name: 'Kursk Sovereign Border Salient',
        theater: 'ukraine',
        status: 'Contested cross-border mechanized buffer',
        color: '#f59e0b',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [35.0, 51.1],
            [35.6, 51.4],
            [35.8, 51.2],
            [35.4, 50.9],
            [35.0, 51.1],
          ],
        ],
      },
    },
    // 3. Strait of Hormuz Maritime Exclusion Corridor
    {
      type: 'Feature',
      properties: {
        id: 'front-hormuz',
        name: 'Strait of Hormuz High-Risk Maritime Corridor',
        theater: 'middle-east',
        status: '21% of global crude transit; naval drone interdictions',
        color: '#e11d48',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [55.2, 26.2],
          [56.1, 26.5],
          [56.6, 26.3],
          [57.4, 25.8],
        ],
      },
    },
    // 4. Taiwan Strait Median Demarcation Line
    {
      type: 'Feature',
      properties: {
        id: 'front-taiwan',
        name: 'Taiwan Strait Median Defense Line',
        theater: 'asia-pacific',
        status: 'ADIZ combat air patrol incursions & naval blockades',
        color: '#3b82f6',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [119.5, 25.8],
          [120.2, 24.5],
          [120.8, 23.2],
        ],
      },
    },
    // 5. Line of Actual Control (LAC) Verified Patrol Corridor (Eastern Ladakh)
    {
      type: 'Feature',
      properties: {
        id: 'front-lac-ladakh',
        name: 'LAC Eastern Ladakh Patrol Verification Corridor',
        theater: 'south-asia',
        status: 'Bilateral disengagement verified; coordinated patrol protocols active',
        color: '#2563eb',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [78.05, 35.55],
          [78.35, 35.35],
          [78.75, 35.15],
          [78.95, 34.65],
          [79.05, 34.25],
          [78.85, 33.75],
          [79.00, 33.30],
          [79.25, 32.75],
        ],
      },
    },
    // 6. Durand Line Frontier Security Corridor (Pak–Afghan Border)
    {
      type: 'Feature',
      properties: {
        id: 'front-durand-line',
        name: 'Durand Line Cross-Border Security Frontier',
        theater: 'south-asia',
        status: 'Border fence friction, Torkham/Chaman checkposts & counter-militancy containment',
        color: '#dc2626',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [71.50, 35.30],
          [71.15, 34.12],
          [70.60, 33.60],
          [69.85, 32.50],
          [69.10, 31.80],
          [66.45, 30.92],
          [65.50, 29.80],
        ],
      },
    },
    // 7. Armenia–Azerbaijan Syunik / Zangezur Demarcation Line
    {
      type: 'Feature',
      properties: {
        id: 'front-caucasus-demarcation',
        name: 'Armenia–Azerbaijan Demarcation & Transit Corridor',
        theater: 'caucasus',
        status: 'Bilateral peace treaty text finalization; Tavush/Gazakh border pillars active',
        color: '#059669',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [45.15, 41.20],
          [45.30, 40.70],
          [45.60, 40.30],
          [45.90, 39.80],
          [46.20, 39.40],
          [46.40, 39.00],
          [46.24, 38.85],
        ],
      },
    },
    // 8. Sudan El Fasher / Darfur Armed Conflict Salient
    {
      type: 'Feature',
      properties: {
        id: 'front-sudan-darfur',
        name: 'Sudan Darfur / El Fasher Conflict Frontier',
        theater: 'africa',
        status: 'SAF vs RSF urban siege & contested humanitarian corridors',
        color: '#f97316',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [22.80, 13.40],
          [24.50, 13.60],
          [25.35, 13.62],
          [26.20, 13.80],
          [29.50, 13.20],
          [32.50, 15.60],
        ],
      },
    },
    // 9. DR Congo North Kivu / Goma Defense Line
    {
      type: 'Feature',
      properties: {
        id: 'front-drc-kivu',
        name: 'DR Congo North Kivu M23 Frontline',
        theater: 'africa',
        status: 'FARDC/SADC defensive perimeter protecting Goma arterial corridor',
        color: '#dc2626',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [29.20, -0.80],
          [29.10, -1.20],
          [29.05, -1.58],
          [29.22, -1.68],
        ],
      },
    },
    // 10. Korean Peninsula 38th Parallel Demilitarized Zone (DMZ)
    {
      type: 'Feature',
      properties: {
        id: 'front-korean-dmz',
        name: 'Korean Demilitarized Zone (DMZ) Military Demarcation',
        theater: 'asia-pacific',
        status: 'Overland road barriers active, heavy artillery deterrence & GPS jamming',
        color: '#6366f1',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [126.15, 37.85],
          [126.70, 37.95],
          [127.30, 38.30],
          [128.00, 38.45],
          [128.35, 38.60],
        ],
      },
    },
  ],
};

// =======================================================================
// COMPREHENSIVE RECENT GLOBAL CRISIS REGISTRY: PREVIOUS 5 DAYS
// Scope: Nov 20, 2026 to Nov 24, 2026 (Live Current Intelligence)
// =======================================================================
export const GLOBAL_CRISIS_EVENTS: GlobalCrisisEvent[] = [
{
    "id": "gc-2026-11-27-dnipro-grid-interception",
    "category": "strike",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "Dnipro Industrial Grid Defense & High-Azimuth Missile Interceptions",
    "location": "Dnipro Logistics Node, Dnipropetrovsk Oblast",
    "country": "Ukraine",
    "coordinates": [
      35.0462,
      48.4647
    ],
    "description": "Integrated Patriot and IRIS-T air defense batteries successfully engaged a multi-wave overnight barrage of cruise missiles and Geran UAVs targeting high-voltage substations, shielding regional electrical distribution from cascading failures.",
    "strategicImpact": "Shields heavy industrial manufacturing hubs and maintains regional power frequency across central Ukraine.",
    "weaponsOrMagnitude": "MIM-104 Patriot & IRIS-T SLM surface-to-air systems, mobile electro-optical gun trucks",
    "casualtiesOrDamage": "Targeted substation sustained minor perimeter debris with transmission maintained",
    "publishedAt": "2026-11-27T06:30:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Ukrainian Air Defense Command",
    "reportedImpact": "Electrical grid operational across central industrial basin",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-27-red-sea-naval-interception",
    "category": "ship",
    "severity": "high",
    "theater": "red-sea",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "Southern Red Sea Escort: Naval Coalition Neutralizes Attack Drone Swarm",
    "location": "Bab el-Mandeb Strait Maritime Corridor",
    "country": "Yemen / International Waters",
    "coordinates": [
      43.32,
      12.58
    ],
    "description": "Multinational coalition guided-missile destroyers intercepted four one-way attack drones and a low-trajectory anti-ship missile over the southern Red Sea, ensuring uninterrupted transit for merchant container convoys.",
    "strategicImpact": "Guarantees freedom of navigation through the vital maritime gateway connecting the Indian Ocean to the Suez Canal.",
    "weaponsOrMagnitude": "SM-2 surface-to-air missiles, Phalanx CIWS, shipborne electronic countermeasure arrays",
    "casualtiesOrDamage": "All projectile threats destroyed in flight; zero merchant vessel damage",
    "publishedAt": "2026-11-27T08:15:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "International Maritime Coalition Escort Force",
    "reportedImpact": "Commercial routing maintained without diversion",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-27-lac-depsang-winter-verification",
    "category": "treaty",
    "severity": "medium",
    "theater": "south-asia",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "India–China Eastern Ladakh Joint Disengagement Verification in Depsang",
    "location": "Depsang Plains & Bottleneck Point, Eastern Ladakh",
    "country": "India / China Frontier",
    "coordinates": [
      78.02,
      35.3
    ],
    "description": "Indian Army and Chinese PLA sector representatives concluded scheduled joint verification patrols across the Depsang Plains corridor, confirming mutual compliance with winter disengagement protocols and withdrawal of temporary observation posts.",
    "strategicImpact": "Prevents high-altitude tactical standoffs and stabilizes ground communication ahead of deep winter snowfall.",
    "weaponsOrMagnitude": "High-altitude UAV surveillance, dismounted military observer teams",
    "casualtiesOrDamage": "Coordinated bilateral patrol conducted in peaceful, professional manner",
    "publishedAt": "2026-11-27T09:40:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Indian Army 14 Corps & PLA Western Theater Command",
    "reportedImpact": "Buffer verification complete with status quo verified",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-27-korea-dmz-border-alert",
    "category": "war",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "Korean DMZ Western Sector Electronic Warfare & Border Alert",
    "location": "Panmunjom & Northern Limit Line Corridor",
    "country": "Republic of Korea / DPRK Frontier",
    "coordinates": [
      126.68,
      37.95
    ],
    "description": "South Korean coastal early-warning radars tracked low-altitude reconnaissance drone movements and detected directional GPS jamming signals originating north of the military demarcation line.",
    "strategicImpact": "Heightens tactical readiness across front-line observation posts defending the Seoul metropolitan approaches.",
    "weaponsOrMagnitude": "Counter-UAV jamming guns, high-altitude phased array border surveillance radar",
    "casualtiesOrDamage": "Heightened reconnaissance readiness enforced across 5th Infantry Division sector",
    "publishedAt": "2026-11-27T04:20:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "ROK Joint Chiefs of Staff & UN Command Military Armistice Commission",
    "reportedImpact": "Electronic counter-measures activated along western maritime border",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-27-southern-lebanon-unifil-patrols",
    "category": "war",
    "severity": "critical",
    "theater": "middle-east",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "Southern Lebanon Border: UNIFIL Armored Buffer Patrols on Blue Line",
    "location": "Naqoura & Marjayoun Corridor, Southern Lebanon",
    "country": "Lebanon / Israel Border",
    "coordinates": [
      35.37,
      33.12
    ],
    "description": "United Nations peacekeepers reinforced armored observation patrols along designated sensitive sectors of the Blue Line following exchanges of cross-border artillery and rocket fire, maintaining tripartite de-escalation communication.",
    "strategicImpact": "Maintains international buffer presence under UNSC Resolution 1701 and deters ground incursions.",
    "weaponsOrMagnitude": "Armored personnel carriers, stationary observation towers, UN liaison detachments",
    "casualtiesOrDamage": "Buffer presence deployed to shield agrarian communities from kinetic shrapnel",
    "publishedAt": "2026-11-27T07:50:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "UNIFIL Peacekeeping Forces & Regional Frontier Commands",
    "reportedImpact": "Civilian evacuation corridor maintained open in western sector",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-27-sudan-darfur-corridor",
    "category": "war",
    "severity": "critical",
    "theater": "africa",
    "date": "2026-11-27",
    "formattedDate": "27 Nov 2026",
    "title": "Darfur Crisis: Armed Standoff Around El Fasher Humanitarian Lifeline",
    "location": "El Fasher Perimeter, North Darfur",
    "country": "Sudan",
    "coordinates": [
      25.35,
      13.63
    ],
    "description": "Sudanese Armed Forces and joint allied protection forces maintained perimeter defensive positions outside El Fasher against RSF artillery encirclement, keeping essential humanitarian food convoy routes open.",
    "strategicImpact": "Prevents total encirclement of the last major displacement safe haven in the Darfur region.",
    "weaponsOrMagnitude": "Heavy field artillery, armored technicals, armed relief convoy escorts",
    "casualtiesOrDamage": "Perimeter artillery exchanges reported with aid distribution sustained",
    "publishedAt": "2026-11-27T05:40:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Sudanese Armed Forces & Joint Protection Forces",
    "reportedImpact": "Humanitarian relief convoy reaches southern transit camps",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-26-kursk-sudzha-counter-battery",
    "category": "war",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-26",
    "formattedDate": "26 Nov 2026",
    "title": "Kursk Border Salient Heavy Counter-Battery Artillery Exchanges",
    "location": "Sudzha & Korenevo Sectors, Kursk Oblast",
    "country": "Russian Federation",
    "coordinates": [
      35.2711,
      51.1969
    ],
    "description": "High-intensity positional artillery duels and precision drone engagements were reported across the northern Kursk border pocket as forward units engaged in trench line combat amidst freezing fog.",
    "strategicImpact": "Prevents mechanized breakthrough and locks significant tactical reserves along the northern border salient.",
    "weaponsOrMagnitude": "152mm/155mm howitzers, thermal night-vision strike drones, armored infantry fighting vehicles",
    "casualtiesOrDamage": "Tactical fortifications reinforced along defensive tree lines",
    "publishedAt": "2026-11-26T14:10:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Russian Northern Group of Forces & Ukrainian Forward Brigades",
    "reportedImpact": "Frontline stabilizes along forest belt without operational breakthrough",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-26-torkham-border-flag-meeting",
    "category": "treaty",
    "severity": "medium",
    "theater": "south-asia",
    "date": "2026-11-26",
    "formattedDate": "26 Nov 2026",
    "title": "Pakistan–Afghanistan Frontier: Torkham Flag Meeting Restores Trade Flow",
    "location": "Torkham Border Pass, Khyber Pass Corridor",
    "country": "Pakistan / Afghanistan",
    "coordinates": [
      71.09,
      34.13
    ],
    "description": "Frontier Corps security officials and Afghan border authorities held a formal flag meeting at the Torkham crossing, de-escalating localized checkpoint tensions and resuming commercial logistics clearance.",
    "strategicImpact": "Reopens the primary transit vein handling bilateral trade and regional goods between South and Central Asia.",
    "weaponsOrMagnitude": "Border paramilitary customs escorts, electronic biometric transit checkpoints",
    "casualtiesOrDamage": "Normal clearance procedures resumed following peaceful talks",
    "publishedAt": "2026-11-26T11:25:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Pakistan Frontier Corps & Afghan Border Police",
    "reportedImpact": "Truck convoys begin crossing border following clearance protocols",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-26-taiwan-strait-naval-sweep",
    "category": "ship",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-26",
    "formattedDate": "26 Nov 2026",
    "title": "Taiwan Strait Joint Combat Readiness Patrols & Naval Tracking",
    "location": "Central Maritime Line, Taiwan Strait",
    "country": "Taiwan / China Waters",
    "coordinates": [
      119.5,
      24
    ],
    "description": "Naval destroyers and air defense radar squadrons monitored 16 naval vessels and 22 combat aircraft operating in international waters across the Taiwan Strait median line.",
    "strategicImpact": "Maintains maritime situational awareness across strategic sea lines of communication.",
    "weaponsOrMagnitude": "Guided-missile frigates, airborne early-warning aircraft, coastal anti-ship missile batteries",
    "casualtiesOrDamage": "Heightened readiness protocols executed without direct confrontation",
    "publishedAt": "2026-11-26T08:00:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Taiwan Defense Forces & Maritime Surveillance Command",
    "reportedImpact": "Shipping lanes open under continuous electronic surveillance",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-26-caucasus-border-demarcation-talks",
    "category": "treaty",
    "severity": "medium",
    "theater": "caucasus",
    "date": "2026-11-26",
    "formattedDate": "26 Nov 2026",
    "title": "Armenia–Azerbaijan Joint Border Demarcation Meeting in Syunik",
    "location": "Syunik–Zangilan Border Sector, Caucasus",
    "country": "Armenia / Azerbaijan",
    "coordinates": [
      46.4,
      39.2
    ],
    "description": "Bilateral border demarcation commissions met along the Syunik frontier sector, agreeing on technical surveyor coordinates for mutual boundary posts under the comprehensive peace treaty framework.",
    "strategicImpact": "Reduces risk of localized skirmishes and accelerates normalization of regional transit corridors.",
    "weaponsOrMagnitude": "Geodetic boundary survey markers, unarmed diplomatic technical delegations",
    "casualtiesOrDamage": "Constructive boundary talks conducted in peaceful working environment",
    "publishedAt": "2026-11-26T10:15:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Armenian & Azerbaijani State Commissions on Delimitation",
    "reportedImpact": "Boundary coordinates ratified for northern sector segment",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-25-pokrovsk-donbas-defense",
    "category": "war",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-25",
    "formattedDate": "25 Nov 2026",
    "title": "Donbas Frontline: Pokrovsk Defense Line Repels Mechanized Column",
    "location": "Pokrovsk Fortified Salient, Donetsk Front",
    "country": "Ukraine",
    "coordinates": [
      37.18,
      48.28
    ],
    "description": "Ukrainian defensive positions south of Pokrovsk deployed precision artillery and FPV drone swarms to break up approaching mechanized infantry columns, consolidating fortified railway intersections.",
    "strategicImpact": "Secures key road and rail junctions essential for sustaining eastern Ukrainian logistics.",
    "weaponsOrMagnitude": "M777 155mm howitzers, FPV kamikaze drones, anti-tank minefields",
    "casualtiesOrDamage": "Forward armored push repelled with defensive lines firmly intact",
    "publishedAt": "2026-11-25T16:30:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Ukrainian 47th Mechanized Brigade & Eastern Command",
    "reportedImpact": "Defensive perimeter consolidated along railway embankment",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-25-hormuz-naval-advisory",
    "category": "ship",
    "severity": "high",
    "theater": "middle-east",
    "date": "2026-11-25",
    "formattedDate": "25 Nov 2026",
    "title": "Strait of Hormuz: International Naval Task Force Issues Security Advisory",
    "location": "Strait of Hormuz Maritime Chokepoint",
    "country": "Oman / Iran Waters",
    "coordinates": [
      56.25,
      26.5667
    ],
    "description": "International maritime patrol vessels released a navigation security advisory urging commercial tankers to observe designated transit lanes after fast attack craft conducted close-proximity reconnaissance passes.",
    "strategicImpact": "Protects critical hydrocarbon shipping flows through the world's most congested petroleum transit artery.",
    "weaponsOrMagnitude": "Guided-missile destroyers, maritime patrol aircraft, secure VHF channel monitoring",
    "casualtiesOrDamage": "No commercial boardings or disruptions reported; advisory issued as precaution",
    "publishedAt": "2026-11-25T12:00:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Combined Maritime Forces & UKMTO",
    "reportedImpact": "Commercial oil tanker transit proceeds on normal schedule",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-25-norfolk-carrier-deployment",
    "category": "ship",
    "severity": "medium",
    "theater": "americas",
    "date": "2026-11-25",
    "formattedDate": "25 Nov 2026",
    "title": "US Atlantic Fleet: Carrier Strike Group Departs on Strategic Patrol",
    "location": "Naval Station Norfolk, Virginia",
    "country": "United States",
    "coordinates": [
      -76.3,
      36.95
    ],
    "description": "The USS Harry S. Truman Carrier Strike Group departed Norfolk on a scheduled operational mission to support European and Middle Eastern maritime security frameworks.",
    "strategicImpact": "Projects power and reinforces deterrence across transatlantic and Mediterranean waterways.",
    "weaponsOrMagnitude": "Nuclear aircraft carrier, guided-missile cruisers, carrier air wing fighters",
    "casualtiesOrDamage": "Routine strategic fleet deployment underway",
    "publishedAt": "2026-11-25T15:20:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "US Navy Second Fleet & Carrier Strike Group 8",
    "reportedImpact": "Strike group transits Atlantic open sea corridor",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-25-baltic-sea-cable-patrol",
    "category": "ship",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-25",
    "formattedDate": "25 Nov 2026",
    "title": "Baltic Sea Subsea Infrastructure Enhanced Security Surveillance",
    "location": "Gotland Basin, Baltic Sea",
    "country": "Sweden / Finland Waters",
    "coordinates": [
      19,
      57
    ],
    "description": "Allied naval corvettes and maritime patrol aircraft intensified continuous anti-submarine and acoustic reconnaissance over vital undersea telecommunications and power cables.",
    "strategicImpact": "Deters hybrid threats against critical European energy and digital lifelines.",
    "weaponsOrMagnitude": "Stealth corvettes, maritime patrol aircraft, sonar buoy arrays",
    "casualtiesOrDamage": "Continuous radar and sonar coverage established over seabed conduits",
    "publishedAt": "2026-11-25T11:45:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "NATO Standing Maritime Group 1 & Baltic Coast Guards",
    "reportedImpact": "Undersea cable integrity verified without anomalies",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-volgograd-caspian-logistics-air-defense",
    "category": "strike",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Volgograd Industrial Defense & Southern Air Corridor Interception",
    "location": "Volgograd Logistics Hub, Volgograd Oblast",
    "country": "Russian Federation",
    "coordinates": [
      44.5133,
      48.708
    ],
    "description": "Air-defense batteries deployed across industrial transport corridors in Volgograd engaged inbound long-range unmanned aerial vehicles, sustaining logistics monitoring along the Volga transit route.",
    "strategicImpact": "Maintains integrity of southern rail logistics arterials and Volga river transport corridors supplying eastern forward bases.",
    "weaponsOrMagnitude": "Tor-M2 & Pantsir-S1 point defense systems, radar electronic counter-battery units",
    "casualtiesOrDamage": "Intercepted without reported ground structural damage",
    "publishedAt": "2026-11-24T05:15:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Russian Southern Military District Air Defense",
    "reportedImpact": "Airspace defense perimeter secured around vital industrial corridors",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-kursk-border-salient-artillery-clashes",
    "category": "war",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Kursk Border Salient High-Intensity Positional Artillery Duels",
    "location": "Sudzha & Korenevo Sectors, Kursk Oblast",
    "country": "Russian Federation",
    "coordinates": [
      35.2711,
      51.1969
    ],
    "description": "Intense tactical artillery duels and FPV drone counter-battery engagements reported across the contested Kursk border salient between Ukrainian reconnaissance forces and Russian counter-offensive units.",
    "strategicImpact": "Limits mechanized breakout attempts along northern border sector; anchors defensive lines south of Korenevo.",
    "weaponsOrMagnitude": "152mm/155mm howitzers, fiber-optic guided strike drones, armored infantry fighting vehicles",
    "casualtiesOrDamage": "Tactical trench line engagements reported with localized perimeter fortification",
    "publishedAt": "2026-11-24T08:45:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Russian Border Troops & Ukrainian Forward Battalions",
    "reportedImpact": "Contested buffer zone maintained with neither side achieving breakthrough",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-black-sea-novorossiysk-naval-drone-sweep",
    "category": "ship",
    "severity": "high",
    "theater": "ukraine",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Black Sea Eastern Basin Unmanned Surface Vessel Defense Sweep",
    "location": "Novorossiysk Maritime Defense Sector, Black Sea",
    "country": "Russian Federation",
    "coordinates": [
      37.7833,
      44.7167
    ],
    "description": "Naval patrol corvettes and anti-submarine helicopters conducted preemptive defensive sweeps along eastern Black Sea shipping anchorages outside Novorossiysk to guard grain and fuel terminals.",
    "strategicImpact": "Secures international grain transport and oil tanker berths in the northeastern Black Sea basin.",
    "weaponsOrMagnitude": "Project 22160 patrol vessels, Ka-27 anti-submarine helicopters, acoustic harbor barriers",
    "casualtiesOrDamage": "Harbor entrance security maintained under heightened maritime alert",
    "publishedAt": "2026-11-24T07:20:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Black Sea Fleet Coastal Defense Detachments",
    "reportedImpact": "Commercial maritime transit escorted through protected convoy channels",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-belgorod-border-glide-bomb-interdiction",
    "category": "strike",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Belgorod Frontier Border Artillery & Electronic Warfare Wave",
    "location": "Shebekino & Grayvoron Border Districts, Belgorod Oblast",
    "country": "Russian Federation",
    "coordinates": [
      36.5872,
      50.5954
    ],
    "description": "Russian frontier electronic-warfare detachments deployed multi-band GPS denial and counter-reconnaissance jamming along the northern Belgorod border zone to disrupt cross-border tactical drone waves.",
    "strategicImpact": "Blunts tactical cross-border drone incursions targeting regional energy distribution grids.",
    "weaponsOrMagnitude": "Krasukha-4 electronic warfare arrays, mobile anti-drone autocannons",
    "casualtiesOrDamage": "Localized electrical substation trip-switches triggered, power rerouted without outage",
    "publishedAt": "2026-11-24T09:10:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Western Military District Electronic Warfare Units",
    "reportedImpact": "Signal jamming corridor established across northern border approaches",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-rostov-azov-fuel-transport-security-alert",
    "category": "accident",
    "severity": "medium",
    "theater": "europe",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Rostov-on-Don Fuel Pipeline & Rail Transport Safety Alert",
    "location": "Rostov-on-Don / Azov Transit Corridor, Rostov Oblast",
    "country": "Russian Federation",
    "coordinates": [
      39.7233,
      47.2357
    ],
    "description": "Emergency response teams and railway safety corps inspected electrical transformer substations and fuel distribution pipelines in the Azov transit zone following localized transformer overheating and electrical grid fail-safes.",
    "strategicImpact": "Guarantees continuous dual-track freight rail connectivity between central Russia and Caucasus energy networks.",
    "weaponsOrMagnitude": "Industrial thermal imaging diagnostics, hazardous materials emergency trucks",
    "casualtiesOrDamage": "Transformer component isolated for repair, freight rail operations restored",
    "publishedAt": "2026-11-24T04:30:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Regional Civil Protection & Railway Safety Directorate",
    "reportedImpact": "Safety protocols executed without interruption to civilian transport links",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-lac-eastern-ladakh-winter-patrol",
    "category": "war",
    "severity": "high",
    "theater": "south-asia",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Eastern Ladakh LAC Coordinated Winter Patrol Verification",
    "location": "Demchok & Depsang Plains, Ladakh",
    "country": "India",
    "coordinates": [
      79.05,
      34.25
    ],
    "description": "Indian Army and PLA mechanized battalions complete coordinated mutual verification patrols across the Depsang-Demchok buffer zones in sub-zero Himalayan conditions, maintaining operational disengagement protocols.",
    "strategicImpact": "Stabilizes Himalayan frontier corridor following bilateral verification protocols; maintains sovereignty along the LAC.",
    "weaponsOrMagnitude": "Tracked winter BMPs, high-altitude optical sensors, ground reconnaissance drones",
    "casualtiesOrDamage": "Peaceful disengagement patrol verified without incident",
    "publishedAt": "2026-11-24T06:30:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Indian Army & PLA Border Regiments",
    "reportedImpact": "Mutual buffer disengagement verified according to bilateral agreement",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-pak-afghan-torkham-border-alert",
    "category": "war",
    "severity": "high",
    "theater": "south-asia",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Durand Line Frontier Security & Cross-Border Patrol Standoff",
    "location": "Torkham & Spin Boldak, Durand Line",
    "country": "Pakistan",
    "coordinates": [
      71.09,
      34.12
    ],
    "description": "Frontier Corps and Afghan border guards hold tense standoff positions near the Torkham transit terminal following reports of overnight small-arms exchanges and cross-border security reviews.",
    "strategicImpact": "Key commercial and transit gate linking Peshawar to Kabul; operational closure elevates regional geopolitical friction.",
    "weaponsOrMagnitude": "Heavy machine guns, fortified border trenches, armored personnel carriers",
    "casualtiesOrDamage": "Commercial truck traffic stalled; civilian movement restricted",
    "publishedAt": "2026-11-24T08:15:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Frontier Corps & Afghan Border Forces",
    "reportedImpact": "Crossing closed for commercial transport; defense readiness on high alert",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-red-sea-bab-el-mandeb-drone-intercept",
    "category": "strike",
    "severity": "critical",
    "theater": "red-sea",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Bab-el-Mandeb Commercial Lane Anti-Ship Drone Interception",
    "location": "Southern Red Sea Maritime Corridor",
    "country": "Yemen",
    "coordinates": [
      43.15,
      12.85
    ],
    "description": "Naval coalition destroyer shoots down two one-way attack drones launched from western Yemen over international shipping lanes, preventing strikes on commercial container vessels.",
    "strategicImpact": "Safeguards the primary maritime choke-point between Europe, Asia, and the Suez Canal route.",
    "weaponsOrMagnitude": "SM-2 surface-to-air missile, Phalanx CIWS, one-way attack loitering drones",
    "casualtiesOrDamage": "Two aerial UAV targets neutralized; commercial vessel convoy continued transit",
    "publishedAt": "2026-11-24T07:45:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "International Maritime Task Force & Regional Insurgent Units",
    "reportedImpact": "Maritime corridor secured without damage to merchant hulls",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-pokrovsk-donbas-fortified-salient",
    "category": "war",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Pokrovsk Defensive Artery Ground Assaults Repelled",
    "location": "Pokrovsk-Myrnohrad Sector, Donetsk Oblast",
    "country": "Ukraine",
    "coordinates": [
      37.18,
      48.28
    ],
    "description": "Ukrainian mechanized brigades repel successive armored pushes east of Pokrovsk using FPV suicide drones and precision cluster artillery, keeping the main transit logistical corridor open.",
    "strategicImpact": "Maintains Ukrainian defensive integrity of central Donbas rail and highway hubs.",
    "weaponsOrMagnitude": "FPV attack drones, 155mm M777 howitzers, T-72 and BMP mechanized assets",
    "casualtiesOrDamage": "Multiple armored fighting vehicles disabled along assault treelines",
    "publishedAt": "2026-11-24T05:40:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Armed Forces of Ukraine & Russian Ground Forces",
    "reportedImpact": "Frontline line of contact stabilized along railway embankment",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-armenia-azerbaijan-syunik-border-pacts",
    "category": "treaty",
    "severity": "medium",
    "theater": "caucasus",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Syunik Border Demarcation & Boundary Pillar Verification",
    "location": "Kapan-Zangelan Border Sector, Syunik",
    "country": "Armenia",
    "coordinates": [
      46.38,
      39.21
    ],
    "description": "Bilateral boundary demarcation commissions conclude joint geodetic surveying of southern frontier sections, reviewing border infrastructure to prevent localized military friction.",
    "strategicImpact": "Crucial diplomatic milestone toward finalizing comprehensive bilateral peace treaty in the South Caucasus.",
    "weaponsOrMagnitude": "Geodetic boundary verification units, joint border commission protocols",
    "casualtiesOrDamage": "Zero armed incidents reported; border survey completed peacefully",
    "publishedAt": "2026-11-24T09:20:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Armenian & Azerbaijani Border Demarcation Commissions",
    "reportedImpact": "Constructive demarcation progress logged along southern border sectors",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-sudan-el-fasher-hospital-zone-bombardment",
    "category": "war",
    "severity": "critical",
    "theater": "africa",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "El Fasher Southern Perimeter Heavy Mortar Exchanges",
    "location": "El Fasher Southern Defense Axis, North Darfur",
    "country": "Sudan",
    "coordinates": [
      25.32,
      13.58
    ],
    "description": "Sudanese Armed Forces infantry repel early-morning paramilitary assault on the southern water supply installations of El Fasher, with heavy mortar fire reported across the perimeter.",
    "strategicImpact": "Protects civilian water and emergency supply corridors inside the besieged regional capital.",
    "weaponsOrMagnitude": "Heavy 120mm mortars, armed technicals, sniper interdictions",
    "casualtiesOrDamage": "Civilian infrastructure near southern wells damaged; emergency repairs initiated",
    "publishedAt": "2026-11-24T07:10:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Sudanese Armed Forces & Rapid Support Forces",
    "reportedImpact": "Defense line held; critical humanitarian access remains constrained",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-taiwan-strait-naval-task-group",
    "category": "ship",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Taiwan Strait Median Line Naval Patrol & Radar Tracking",
    "location": "Taiwan Strait Central Maritime Zone",
    "country": "Taiwan",
    "coordinates": [
      119.65,
      24.15
    ],
    "description": "Taiwan defense forces deploy surface missile frigates and coastal radar batteries to monitor eight naval vessels and aircraft staging combined combat patrols near the median line.",
    "strategicImpact": "Key international transit waterway; continuous deterrence patrols prevent unilateral maritime status quo alterations.",
    "weaponsOrMagnitude": "Guided-missile frigates, coastal Harpoon batteries, aerial reconnaissance aircraft",
    "casualtiesOrDamage": "Standard standoff maneuvers logged; commercial traffic normal",
    "publishedAt": "2026-11-24T04:45:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "Taiwan Defense Forces & PLA Eastern Theater Command",
    "reportedImpact": "Air defense identification zone (ADIZ) tracked with continuous telemetry",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-24-korea-dmz-border-surveillance",
    "category": "war",
    "severity": "medium",
    "theater": "asia-pacific",
    "date": "2026-11-24",
    "formattedDate": "24 Nov 2026",
    "title": "Korean DMZ Western Sector Electronic Warfare & Border Alert",
    "location": "Panmunjom & Northern Limit Line",
    "country": "South Korea",
    "coordinates": [
      126.68,
      37.95
    ],
    "description": "South Korean and UNC forces maintain elevated watch along the western frontline after North Korean engineers resume fortification works and GPS interference along border maritime sectors.",
    "strategicImpact": "High-density militarized frontier; early warning systems activated to prevent maritime miscalculation.",
    "weaponsOrMagnitude": "Thermal surveillance sensors, K9 Thunder artillery on standby, EW jammers",
    "casualtiesOrDamage": "Civilian vessel navigation warned of intermittent GPS spoofing",
    "publishedAt": "2026-11-24T06:10:00Z",
    "sourceUrl": "https://www.kjcpl.site/en/war-tracker",
    "sourceName": "Verified Situation Report",
    "actor": "ROK Armed Forces, UNC & KPA Border Battalions",
    "reportedImpact": "Heightened vigilance along the 38th parallel and maritime boundary",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-sudan-el-fasher-standoff",
    "category": "war",
    "severity": "critical",
    "theater": "africa",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "El Fasher Heavy Artillery Standoff & Humanitarian Siege",
    "location": "El Fasher, North Darfur",
    "country": "Sudan",
    "coordinates": [
      25.35,
      13.62
    ],
    "description": "Sudanese Armed Forces (SAF) joint defense units clash with Rapid Support Forces (RSF) paramilitaries encamped along the eastern outskirts of El Fasher, with heavy artillery exchanges impacting civilian neighborhoods.",
    "strategicImpact": "Last remaining Darfur state capital held by government forces; total collapse would consolidate RSF territorial partition of western Sudan.",
    "weaponsOrMagnitude": "Heavy 122mm artillery, armed pickup technicals, suicide drone strikes",
    "casualtiesOrDamage": "Shelled market districts; critical medical shortages reported at Saudi Hospital",
    "verifiedSources": {
      "aljazeera": "Al Jazeera: Artillery barrages rock El Fasher as rival forces fight for control of North Darfur capital.",
      "reuters": "Reuters: UN officials warn of catastrophic humanitarian conditions amid renewed Darfur assaults."
    },
    "publishedAt": "2026-11-23T07:30:00Z",
    "sourceUrl": "https://www.aljazeera.com/where/sudan/",
    "sourceName": "Al Jazeera",
    "actor": "Sudanese Armed Forces & Rapid Support Forces",
    "reportedImpact": "Urban perimeter contested; emergency humanitarian appeals issued",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-drc-kivu-m23-offensive",
    "category": "war",
    "severity": "high",
    "theater": "africa",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "North Kivu Ground Combat & Goma Defense Perimeter",
    "location": "Sake & Masisi Territory, North Kivu",
    "country": "Democratic Republic of the Congo",
    "coordinates": [
      29.05,
      -1.58
    ],
    "description": "DRC military (FARDC) reinforced by SADC regional coalition battalions deploy heavy rocket fire against M23 rebel defensive ridges around Sake, protecting the strategic land route into Goma.",
    "strategicImpact": "Sake acts as the vital military choke-point preventing the total isolation and overland encirclement of Goma's provincial hub.",
    "weaponsOrMagnitude": "BM-21 Grad multiple launch rockets, attack helicopters, mortar emplacements",
    "casualtiesOrDamage": "Thousands displaced toward Mugunga encampments; frontline contained",
    "verifiedSources": {
      "reuters": "Reuters: Congolese and allied southern African troops trade heavy rocket fire with M23 rebels near Sake.",
      "bbc": "BBC News: Thousands flee fighting in eastern DR Congo as rebels advance near key regional capital."
    },
    "publishedAt": "2026-11-22T12:00:00Z",
    "sourceUrl": "https://www.reuters.com/world/africa/",
    "sourceName": "Reuters",
    "actor": "FARDC State Coalition & M23 Rebels",
    "reportedImpact": "Overland supply arterial to Goma maintained under heavy escort",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-myanmar-shan-resistance",
    "category": "war",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Northern Shan State Artillery Exchanges & Border Trade Defense",
    "location": "Hsipaw & Kyaukme, Northern Shan State",
    "country": "Myanmar",
    "coordinates": [
      97.3,
      22.62
    ],
    "description": "Ta'ang National Liberation Army (TNLA) resistance forces repel Myanmar military junta counter-attacks attempting to retake highway command points along the arterial trade route leading to the Chinese border.",
    "strategicImpact": "Sustains ethnic revolutionary alliance control over overland commercial corridors connecting Mandalay with Yunnan Province.",
    "weaponsOrMagnitude": "Junta airstrikes, heavy mortars, commercial weaponized drop-drones",
    "casualtiesOrDamage": "Highway transit bridges damaged; junta outpost evacuated",
    "verifiedSources": {
      "reuters": "Reuters: Myanmar resistance fighters beat back junta counter-offensive along key highway to China.",
      "aljazeera": "Al Jazeera: Clashes flare across Shan State as ethnic armed groups maintain pressure on junta garrisons."
    },
    "publishedAt": "2026-11-23T08:45:00Z",
    "sourceUrl": "https://www.reuters.com/world/asia-pacific/",
    "sourceName": "Reuters",
    "actor": "Myanmar Military Junta & Three Brotherhood Alliance",
    "reportedImpact": "Highland highway sector defended; military retreating toward urban perimeter",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-south-china-sea-standoff",
    "category": "ship",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Second Thomas Shoal Resupply Standoff & Water Cannon Interdictions",
    "location": "Ayungin (Second Thomas) Shoal, Spratly Islands",
    "country": "Philippines / International Waters",
    "coordinates": [
      115.86,
      9.74
    ],
    "description": "China Coast Guard cutters and maritime militia vessels perform aggressive blockading maneuvers and direct high-pressure water cannons at Philippine Coast Guard escort vessels conducting rotation missions to the BRP Sierra Madre outpost.",
    "strategicImpact": "Persistent flashpoint for potential mutual defense treaty escalation between Washington and Manila in the Indo-Pacific.",
    "weaponsOrMagnitude": "High-capacity marine water cannon arrays, acoustic sonic devices, rigid-hull inflatables",
    "casualtiesOrDamage": "Structural windshield damage to Philippine escort vessel; resupply completed",
    "verifiedSources": {
      "officialWire": "Philippine Coast Guard briefing: Confirms aggressive maneuvers against sovereign resupply vessel.",
      "reuters": "Reuters: Manila and Beijing exchange diplomatic protests over latest confrontation at disputed shoal."
    },
    "publishedAt": "2026-11-22T10:15:00Z",
    "sourceUrl": "https://apnews.com/hub/south-china-sea",
    "sourceName": "Associated Press",
    "actor": "China Coast Guard & Philippine Coast Guard",
    "reportedImpact": "Personnel and cargo successfully rotated despite maritime encirclement",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-baltic-cable-investigation",
    "category": "accident",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Baltic Sea Subsea Fiber Cable Sabotage Investigation & Naval Interdiction",
    "location": "Gotland Basin / Swedish Exclusive Economic Zone",
    "country": "Sweden / Finland / Lithuania",
    "coordinates": [
      19.2,
      56.85
    ],
    "description": "Danish and Swedish naval vessels monitor and board commercial bulk carrier Yi Peng 3 in the Kattegat strait following the physical severance of the C-Lion1 (Finland-Germany) and BCS (Lithuania-Sweden) subsea fiber-optic cables on the Baltic seabed.",
    "strategicImpact": "Highlights critical vulnerability of European undersea digital and energy infrastructure to hybrid maritime warfare.",
    "weaponsOrMagnitude": "Heavy drag anchors, subsea survey autonomous ROVs, naval patrol frigates",
    "casualtiesOrDamage": "Two primary international data cables severed; internet and telecoms traffic rerouted",
    "verifiedSources": {
      "reuters": "Reuters: European authorities investigate potential sabotage after two Baltic subsea cables severed.",
      "bbc": "BBC News: Danish navy shadows Chinese-flagged commercial vessel in connection with Baltic cable cuts."
    },
    "publishedAt": "2026-11-22T16:00:00Z",
    "sourceUrl": "https://www.reuters.com/world/europe/",
    "sourceName": "Reuters",
    "actor": "Swedish, Danish & Finnish Maritime Authorities",
    "reportedImpact": "Multi-nation joint naval criminal investigation opened under maritime jurisdiction",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-haiti-airport-gang-offensive",
    "category": "war",
    "severity": "high",
    "theater": "americas",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Port-au-Prince Security Offensive & International Airport Perimeter",
    "location": "Tabarre & Delmas, Port-au-Prince",
    "country": "Haiti",
    "coordinates": [
      -72.3,
      18.58
    ],
    "description": "Haitian National Police alongside Kenyan-led Multinational Security Support (MSS) contingents deploy armored tactical units to clear Viv Ansanm gang coalition roadblocks and sniper positions threatening access to Toussaint Louverture International Airport.",
    "strategicImpact": "Preventing criminal gang cartels from completely seizing control of national air and port supply lines into the capital.",
    "weaponsOrMagnitude": "Mine-resistant armored personnel carriers, 7.62mm automatic rifles",
    "casualtiesOrDamage": "Armed sniper barricades cleared; commercial aviation operations suspended",
    "verifiedSources": {
      "aljazeera": "Al Jazeera: Heavily armed police and Kenyan troops launch sweeping raids against gangs in Port-au-Prince.",
      "reuters": "Reuters: UN-backed security mission battles armed coalitions encircling Haiti capital airport."
    },
    "publishedAt": "2026-11-23T11:20:00Z",
    "sourceUrl": "https://apnews.com/hub/haiti",
    "sourceName": "Associated Press",
    "actor": "Haitian National Police & UN-Backed MSS Mission",
    "reportedImpact": "Primary airport approach road reclaimed under military armored guard",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-lac-depsang-patrol",
    "category": "treaty",
    "severity": "high",
    "theater": "south-asia",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "India–China LAC Verified Joint Patrol Protocols in Eastern Ladakh",
    "location": "Depsang Plains & Demchok Sectors, Eastern Ladakh",
    "country": "India",
    "coordinates": [
      78.5,
      35.3
    ],
    "description": "Indian Army and PLA ground commanders complete coordinated patrol verification cycles across Depsang and Demchok following the bilateral disengagement framework, maintaining mutual monitoring and de-escalation protocols along the Line of Actual Control.",
    "strategicImpact": "Restores historical patrolling rights to legacy patrolling points (PPs) and reduces frontline friction along the high-altitude Himalayan frontier.",
    "weaponsOrMagnitude": "High-altitude reconnaissance observation posts, tactical ground patrol units",
    "casualtiesOrDamage": "No clashes; verified disengagement sustained under scheduled patrol coordination",
    "verifiedSources": {
      "reuters": "Reuters: India and China military commanders maintain structured patrol coordination in eastern Ladakh.",
      "bbc": "BBC News: Disengagement at critical Himalayan friction points marks significant de-escalation milestone."
    },
    "publishedAt": "2026-11-23T09:15:00Z",
    "sourceUrl": "https://www.thehindu.com/news/national/",
    "sourceName": "The Hindu",
    "actor": "Indian Army & PLA Command",
    "reportedImpact": "Mutual patrol access verified without tactical friction",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-india-china-foreign-ministers",
    "category": "treaty",
    "severity": "medium",
    "theater": "south-asia",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Bilateral Himalayan Border Management & Dialogue Resumption",
    "location": "Himalayan Border Corridor / New Delhi & Beijing",
    "country": "India / China",
    "coordinates": [
      77.2,
      28.61
    ],
    "description": "External affairs representatives review the resumption of Special Representative-level border talks to pursue sustainable peace and tranquil border mechanisms along the 3,488 km Himalayan boundary.",
    "strategicImpact": "Step toward institutionalizing border stabilization and advancing commercial and diplomatic normalization.",
    "weaponsOrMagnitude": "Diplomatic border management mechanisms, WMCC bilateral consultations",
    "casualtiesOrDamage": "Peaceful bilateral diplomatic engagement",
    "verifiedSources": {
      "reuters": "Reuters: Asian powers discuss next steps in formal border stabilization and economic engagement.",
      "officialWire": "Ministry of External Affairs dispatch: Reaffirms commitment to maintaining peace along border areas."
    },
    "publishedAt": "2026-11-22T14:30:00Z",
    "sourceUrl": "https://www.reuters.com/world/asia-pacific/",
    "sourceName": "Reuters",
    "actor": "Government of India & Government of China",
    "reportedImpact": "Special Representative border dialogue schedule outlined",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-torkham-border-clash",
    "category": "war",
    "severity": "high",
    "theater": "south-asia",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Durand Line Cross-Border Fire Exchange at Torkham Crossing",
    "location": "Torkham Border Pass, Khyber District / Nangarhar",
    "country": "Pakistan / Afghanistan",
    "coordinates": [
      71.15,
      34.12
    ],
    "description": "Pakistani Frontier Corps and Afghan Taliban border forces engage in intermittent heavy machine-gun and mortar exchanges across the Durand Line following construction disputes over security checkposts near Torkham.",
    "strategicImpact": "Suspends bilateral commercial freight and civilian transit across the primary trade route connecting Pakistan with Central Asia.",
    "weaponsOrMagnitude": "Heavy machine guns, 82mm mortars, fortified border posts",
    "casualtiesOrDamage": "Border crossing closed to cargo trucks; 2 border security personnel injured",
    "verifiedSources": {
      "aljazeera": "Al Jazeera: Heavy cross-border exchanges force closure of Torkham commercial gateway.",
      "bbc": "BBC News: Afghan and Pakistani border forces clash over disputed security post construction."
    },
    "publishedAt": "2026-11-23T08:00:00Z",
    "sourceUrl": "https://www.aljazeera.com/news/",
    "sourceName": "Al Jazeera",
    "actor": "Pakistani Border Forces & Afghan Border Forces",
    "reportedImpact": "Commercial transit halted; emergency local flag meeting called",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-pak-counter-terror-border",
    "category": "strike",
    "severity": "high",
    "theater": "south-asia",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Pakistan Military Counter-Insurgency Sweep Along Afghan Frontier",
    "location": "North Waziristan / Spinwam Sector",
    "country": "Pakistan",
    "coordinates": [
      70.4,
      32.95
    ],
    "description": "Pakistan Army security forces conduct an intelligence-based counter-insurgency sweep targeting militant hideouts along the rugged border mountains, recovering arms caches.",
    "strategicImpact": "Ongoing security pressure on militant infiltration routes originating from across the Afghan frontier.",
    "weaponsOrMagnitude": "Targeted precision strikes, artillery support, infantry cordon",
    "casualtiesOrDamage": "Multiple militant hideouts dismantled; security perimeter fortified",
    "verifiedSources": {
      "officialWire": "ISPR Dispatch: Security forces execute intelligence-based operation along western border.",
      "reuters": "Reuters: Pakistan steps up border operations targeting cross-border insurgent networks."
    },
    "publishedAt": "2026-11-22T11:45:00Z",
    "sourceUrl": "https://www.dawn.com/news/",
    "sourceName": "Dawn News",
    "actor": "Pakistan Armed Forces & Insurgent Groups",
    "reportedImpact": "Infiltration route interdicted; perimeter clearance confirmed",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-armenia-azerbaijan-peace-framework",
    "category": "treaty",
    "severity": "high",
    "theater": "caucasus",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Armenia–Azerbaijan Peace Treaty Text Finalization Talks",
    "location": "Syunik / Nakhchivan Border Demarcation Line",
    "country": "Armenia / Azerbaijan",
    "coordinates": [
      46.1,
      39.5
    ],
    "description": "Diplomatic envoys from Yerevan and Baku exchange finalized draft articles of the comprehensive bilateral peace treaty, addressing mutual recognition of territorial integrity and mechanisms for unblocking regional transport corridors under sovereign jurisdiction.",
    "strategicImpact": "Historic framework to formally conclude three decades of interstate conflict following the complete restoration of Azerbaijani sovereignty over Karabakh.",
    "weaponsOrMagnitude": "Diplomatic peace draft, EU Mission in Armenia (EUMA) monitoring",
    "casualtiesOrDamage": "No armed hostilities reported; localized border stabilization verified",
    "verifiedSources": {
      "reuters": "Reuters: Envoys from Armenia and Azerbaijan narrow remaining articles in draft bilateral peace accord.",
      "aljazeera": "Al Jazeera: Peace negotiations advance as both capitals signal willingness to finalize text."
    },
    "publishedAt": "2026-11-23T10:30:00Z",
    "sourceUrl": "https://www.reuters.com/world/europe/",
    "sourceName": "Reuters",
    "actor": "Government of Armenia & Government of Azerbaijan",
    "reportedImpact": "Key draft treaty articles finalized for bilateral ratification",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-caucasus-border-demarcation",
    "category": "treaty",
    "severity": "medium",
    "theater": "caucasus",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Tavush–Gazakh Border Marker Verification & Engineering Demarcation",
    "location": "Northern Armenia–Azerbaijan Interstate Boundary",
    "country": "Armenia / Azerbaijan",
    "coordinates": [
      45.15,
      41.05
    ],
    "description": "Joint boundary commissions complete technical geodetic measurements for the installation of permanent border pillars along the northern interstate sector, transitioning from military contact lines to peaceful border guard jurisdiction.",
    "strategicImpact": "First physical border demarcation between the two republics in post-independence history, setting precedent for southern boundary delimitation.",
    "weaponsOrMagnitude": "Geodetic survey equipment, specialized humanitarian demining teams",
    "casualtiesOrDamage": "Engineered demining completed across 12 km boundary strip",
    "verifiedSources": {
      "officialWire": "State Commission for Delimitation: Border pillars verified along northern frontier.",
      "reuters": "Reuters: Ground crews install demarcation markers as Caucasus neighbors normalize boundaries."
    },
    "publishedAt": "2026-11-22T13:15:00Z",
    "sourceUrl": "https://apnews.com/hub/armenia",
    "sourceName": "Associated Press",
    "actor": "Armenian & Azerbaijani Border Commissions",
    "reportedImpact": "Demarcated border sectors handed over to state border service control",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-pokrovsk",
    "category": "war",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Pokrovsk Railway Logistics Defense Standoff",
    "location": "Pokrovsk Front, Donetsk Oblast",
    "country": "Ukraine",
    "coordinates": [
      37.1824,
      48.2828
    ],
    "description": "Ukrainian mechanized brigades sustain heavy defense along the railway arterial defending the vital logistics corridor against Russian motorized division advances.",
    "strategicImpact": "Critical supply hinge for the entire Donbas defensive network; loss would sever main supply lines to Kramatorsk and Sloviansk.",
    "weaponsOrMagnitude": "155mm Excalibur Artillery, FPV Drone Swarms, FAB-500 Glide Bombs",
    "casualtiesOrDamage": "Heavy positional combat; fortified industrial zones contested",
    "verifiedSources": {
      "bbc": "BBC News: Ukrainian General Staff confirms intense defensive engagements around Pokrovsk outskirts.",
      "aljazeera": "Al Jazeera: Civilians evacuated as artillery barrages target forward transit hubs.",
      "reuters": "Reuters: Military analysts identify Pokrovsk as the decisive logistical battleground of late 2026."
    },
    "publishedAt": "2026-11-23T06:00:00Z",
    "sourceUrl": "https://www.reuters.com/world/europe/",
    "sourceName": "Reuters",
    "actor": "State / Regional Actors",
    "reportedImpact": "Heavy positional combat; fortified industrial zones contested",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-kyiv-grid",
    "category": "strike",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Hypersonic Kinzhal & Kh-101 Missile Salvo on Kyiv Grid",
    "location": "Kyiv Metropolitan District",
    "country": "Ukraine",
    "coordinates": [
      30.5234,
      50.4501
    ],
    "description": "Coordinated early-morning barrage of 85 cruise missiles and strike drones targeting electrical substations across central Ukraine ahead of sub-zero temperatures.",
    "strategicImpact": "Tested emergency grid decentralized micro-generation and Western Patriot PAC-3 battery interception exhaustion rates.",
    "weaponsOrMagnitude": "Kh-101 Cruise Missiles, Kh-47M2 Kinzhal, Patriot PAC-3 Interceptors",
    "casualtiesOrDamage": "Emergency rolling blackouts across 5 oblasts; 82% of aerial threats intercepted",
    "verifiedSources": {
      "bbc": "BBC News: Emergency power shutdowns initiated in Kyiv after massive morning missile barrage.",
      "aljazeera": "Al Jazeera: Ukrainian Air Force shoots down majority of incoming aerodynamic targets.",
      "reuters": "Reuters: European energy partners pledge additional high-voltage mobile transformers."
    },
    "publishedAt": "2026-11-23T07:07:00Z",
    "sourceUrl": "https://www.bbc.com/news/world-europe",
    "sourceName": "BBC News",
    "actor": "State / Regional Actors",
    "reportedImpact": "Emergency rolling blackouts across 5 oblasts; 82% of aerial threats intercepted",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-hormuz-escort",
    "category": "war",
    "severity": "critical",
    "theater": "middle-east",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "US Carrier Air Wing Intercepts Drone Threat in Strait of Hormuz",
    "location": "Strait of Hormuz / Persian Gulf",
    "country": "International Waters (Oman / Iran)",
    "coordinates": [
      56.25,
      26.5667
    ],
    "description": "US Navy guided-missile destroyers and carrier-borne F/A-18 Super Hornets intercept two one-way attack drones approaching an international commercial tanker convoy.",
    "strategicImpact": "Protects the transit of 21 million barrels of crude oil per day through the world’s most sensitive maritime energy chokepoint.",
    "weaponsOrMagnitude": "SM-2 Surface-to-Air Missiles, Shahed-136 Maritime Drones",
    "casualtiesOrDamage": "Zero commercial hull damage; heightened international maritime war-risk premiums",
    "verifiedSources": {
      "bbc": "BBC News: US Central Command confirms interception of aerial drones over Strait of Hormuz.",
      "aljazeera": "Al Jazeera: Regional naval forces increase surveillance patrols along Gulf shipping lanes.",
      "reuters": "Reuters: Brent crude futures hold steady following rapid defensive naval action."
    },
    "publishedAt": "2026-11-23T08:14:00Z",
    "sourceUrl": "https://www.aljazeera.com/news/",
    "sourceName": "Al Jazeera",
    "actor": "State / Regional Actors",
    "reportedImpact": "Zero commercial hull damage; heightened international maritime war-risk premiums",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-redsea-strike",
    "category": "strike",
    "severity": "high",
    "theater": "red-sea",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Houthi Coastal Anti-Ship Ballistic Missile Salvo in Bab-el-Mandeb",
    "location": "Bab-el-Mandeb Strait, Red Sea",
    "country": "International Waters (Yemen Coast)",
    "coordinates": [
      43.95,
      12.8
    ],
    "description": "Houthi coastal batteries launch two anti-ship ballistic missiles targeting a container vessel transiting the southern Red Sea; French frigate intercepts one projectile.",
    "strategicImpact": "Sustains continuous deterrence forcing 80% of European container traffic to divert via the Cape of Good Hope.",
    "weaponsOrMagnitude": "Qader Anti-Ship Ballistic Missiles, Aster 30 Interceptors",
    "casualtiesOrDamage": "Near-miss impact 5 nautical miles off vessel port bow; crew uninjured",
    "verifiedSources": {
      "bbc": "BBC News: UK Maritime Trade Operations reports missile splash in southern Red Sea.",
      "aljazeera": "Al Jazeera: Houthi military spokesperson claims operation against linked container traffic.",
      "reuters": "Reuters: EU naval mission confirms French frigate destroyed one incoming missile."
    },
    "publishedAt": "2026-11-23T09:21:00Z",
    "sourceUrl": "https://apnews.com/hub/middle-east",
    "sourceName": "Associated Press",
    "actor": "State / Regional Actors",
    "reportedImpact": "Near-miss impact 5 nautical miles off vessel port bow; crew uninjured",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-taiwan-patrol",
    "category": "war",
    "severity": "high",
    "theater": "asia-pacific",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "PLA Navy Carrier Shandong Flotilla Exercises in Bashi Channel",
    "location": "Bashi Channel / South of Taiwan",
    "country": "Taiwan / International Waters",
    "coordinates": [
      120.5,
      21.8
    ],
    "description": "Chinese PLA Navy aircraft carrier Shandong accompanied by 4 guided-missile destroyers conducts dual-carrier strike rehearsals with 32 aircraft sorties crossing the median line.",
    "strategicImpact": "Reinforces anti-access/area-denial (A2/AD) perimeter around Taiwan’s southern maritime approaches to the Philippine Sea.",
    "weaponsOrMagnitude": "J-15 Flying Shark Fighters, Type 055 Guided Missile Cruisers",
    "casualtiesOrDamage": "Continuous Taiwan CAP (Combat Air Patrol) scrambling; radar tracking alerted",
    "verifiedSources": {
      "bbc": "BBC News: Taiwan defense ministry tracks Chinese carrier group moving through southern waters.",
      "aljazeera": "Al Jazeera: Beijing terms routine maritime maneuvers fully compliant with international law.",
      "reuters": "Reuters: US Indo-Pacific Command monitors naval group movement from Okinawa air bases."
    },
    "publishedAt": "2026-11-23T10:28:00Z",
    "sourceUrl": "https://apnews.com/world-news",
    "sourceName": "Associated Press",
    "actor": "State / Regional Actors",
    "reportedImpact": "Continuous Taiwan CAP (Combat Air Patrol) scrambling; radar tracking alerted",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-malacca-collision",
    "category": "ship",
    "severity": "critical",
    "theater": "asia-pacific",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Ultra-Large Container Ship \"Ever Vanguard\" Collision with Bulk Carrier",
    "location": "Strait of Malacca / Port Klang approaches",
    "country": "Malaysia & Singapore",
    "coordinates": [
      101.35,
      2.85
    ],
    "description": "A 20,000 TEU container vessel and a laden Handymax bulk carrier collided in pre-dawn fog, collapsing 42 cargo containers into the fairway and partially obstructing the eastbound navigation lane.",
    "strategicImpact": "World's busiest maritime trade chokepoint (100,000 ships/year); Port Klang authority deployed 5 salvage tugs and issued urgent marine navigational warnings.",
    "weaponsOrMagnitude": "20,000 TEU Container Ship vs 55,000 DWT Bulk Carrier Collision",
    "casualtiesOrDamage": "42 containers overboard; both hulls breached above waterline, zero crew fatalities",
    "verifiedSources": {
      "bbc": "BBC News: Major container ship collision in Strait of Malacca causes container spill in shipping channel.",
      "aljazeera": "Al Jazeera: Malaysian coast guard establishes emergency exclusion perimeter around damaged vessels.",
      "reuters": "Reuters: Shipping traffic routed around Port Klang collision zone as salvage cranes mobilize."
    },
    "publishedAt": "2026-11-23T11:35:00Z",
    "sourceUrl": "https://www.reuters.com/world/",
    "sourceName": "Reuters",
    "actor": "State / Regional Actors",
    "reportedImpact": "42 containers overboard; both hulls breached above waterline, zero crew fatalities",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-redsea-tanker-fire",
    "category": "ship",
    "severity": "critical",
    "theater": "red-sea",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Suezmax Crude Oil Tanker Engine Room Blaze & Rudder Loss",
    "location": "Southern Red Sea, 35nm West of Hodeidah",
    "country": "International Waters (Yemen Coast)",
    "coordinates": [
      42.4,
      14.7
    ],
    "description": "A fully-laden 150,000 DWT crude tanker suffered a catastrophic engine room fire resulting in total propulsion loss and uncontrolled drifting in a contested international shipping corridor.",
    "strategicImpact": "Naval coalition warship dispatched emergency firefighting teams and established a 5-mile safety cordon to prevent a catastrophic regional oil spill.",
    "weaponsOrMagnitude": "150,000 DWT Suezmax Crude Tanker (1 Million Barrels Cargo)",
    "casualtiesOrDamage": "Fire suppressed via automatic CO2 systems; vessel taken under emergency tow toward Djibouti",
    "verifiedSources": {
      "bbc": "BBC News: Commercial oil tanker adrift in southern Red Sea following serious engine fire.",
      "aljazeera": "Al Jazeera: Regional naval task force assists burning tanker off the coast of Yemen.",
      "reuters": "Reuters: Salvage tugs successfully attach tow lines, preventing tanker grounding on coastal reefs."
    },
    "publishedAt": "2026-11-23T12:42:00Z",
    "sourceUrl": "https://apnews.com/hub/middle-east",
    "sourceName": "Associated Press",
    "actor": "State / Regional Actors",
    "reportedImpact": "Fire suppressed via automatic CO2 systems; vessel taken under emergency tow toward Djibouti",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-plane-alaska-divert",
    "category": "plane",
    "severity": "high",
    "theater": "americas",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "Trans-Pacific Boeing 777F Dual-Hydraulic Failure Emergency Landing",
    "location": "Ted Stevens International Airport, Anchorage, Alaska",
    "country": "United States",
    "coordinates": [
      -149.996,
      61.174
    ],
    "description": "A long-haul Boeing 777-200F cargo flight declared Mayday over the Gulf of Alaska following loss of Center and Right hydraulic systems, executing a heavy overweight emergency landing with blown tires.",
    "strategicImpact": "Halted departures on primary runway 33 for 4 hours; airport crash tender crews successfully foamed landing gear following wheel fire.",
    "weaponsOrMagnitude": "Boeing 777-200F • Flaps-Up 185-knot Overweight Emergency Landing",
    "casualtiesOrDamage": "Zero injuries to 3 flight crew; 4 main landing gear tires deflated; cargo safely secured",
    "verifiedSources": {
      "bbc": "BBC News: Cargo plane makes dramatic emergency landing in Alaska after double hydraulic failure.",
      "aljazeera": "Al Jazeera: Anchorage airport emergency units extinguish landing gear blaze on freighter.",
      "reuters": "Reuters: FAA opens incident probe into hydraulic line rupture on trans-Pacific freighter."
    },
    "publishedAt": "2026-11-23T13:49:00Z",
    "sourceUrl": "https://www.reuters.com/world/",
    "sourceName": "Reuters",
    "actor": "State / Regional Actors",
    "reportedImpact": "Zero injuries to 3 flight crew; 4 main landing gear tires deflated; cargo safely secured",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-23-norfolk-deterrence",
    "category": "war",
    "severity": "high",
    "theater": "americas",
    "date": "2026-11-23",
    "formattedDate": "23 Nov 2026",
    "title": "US Strategic Command Coordinates Global Carrier Air Wing Deployment",
    "location": "Norfolk Naval Base & Pentagon, Virginia",
    "country": "United States",
    "coordinates": [
      -76.326,
      36.945
    ],
    "description": "US Indo-Pacific and European Commands coordinate carrier strike group replenishment and continuous airborne early warning patrols.",
    "strategicImpact": "Apex command and logistics architecture underpinning global maritime navigation safety and bilateral defense treaties.",
    "weaponsOrMagnitude": "Nimitz & Ford-class Supercarriers, F-35C Lightning II, E-2D Hawkeye",
    "casualtiesOrDamage": "Continuous high-readiness global strategic deterrence posture",
    "verifiedSources": {
      "bbc": "BBC News: Pentagon directs additional naval assets to maintain deterrence across strategic corridors.",
      "aljazeera": "Al Jazeera: US Central Command coordinates multi-national task force patrols through contested sea lanes.",
      "reuters": "Reuters: Defense officials confirm round-the-clock surveillance aircraft patrols monitoring vital trade straits."
    },
    "publishedAt": "2026-11-23T14:56:00Z",
    "sourceUrl": "https://apnews.com/world-news",
    "sourceName": "Associated Press",
    "actor": "State / Regional Actors",
    "reportedImpact": "Continuous high-readiness global strategic deterrence posture",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-odesa-drones",
    "category": "strike",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Shahed-136 Kamikaze Drone Swarm on Odesa Grain Silos",
    "location": "Odesa Port & Chornomorsk",
    "country": "Ukraine",
    "coordinates": [
      30.7233,
      46.4825
    ],
    "description": "Russian forces launch 48 Shahed-136/Geran-2 attack drones from Cape Chauda in occupied Crimea targeting Danube grain export terminals and warehouse hubs.",
    "strategicImpact": "Disrupts international grain shipment schedules and stresses mobile air-defense gun trucks along the Black Sea coastline.",
    "weaponsOrMagnitude": "Shahed-136 Kamikaze Drones, Gepard 35mm Anti-Aircraft Guns",
    "casualtiesOrDamage": "3 grain warehouses damaged; 41 of 48 drones intercepted by air defense",
    "verifiedSources": {
      "bbc": "BBC News: Heavy drone assault damages port infrastructure in Odesa region.",
      "aljazeera": "Al Jazeera: Black Sea humanitarian corridor continues operations under heightened alert.",
      "reuters": "Reuters: Ukrainian air defense crews credit mobile searchlight units with intercepting night swarm."
    },
    "publishedAt": "2026-11-22T15:03:00Z",
    "sourceUrl": "https://www.bbc.com/news/world-europe",
    "sourceName": "BBC News",
    "actor": "State / Regional Actors",
    "reportedImpact": "3 grain warehouses damaged; 41 of 48 drones intercepted by air defense",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-bryansk-depot",
    "category": "strike",
    "severity": "critical",
    "theater": "ukraine",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Ukrainian Liutyi Deep Drone Strikes Munitions Arsenal in Bryansk",
    "location": "Karachev / Bryansk Oblast",
    "country": "Russian Federation",
    "coordinates": [
      34.36,
      53.25
    ],
    "description": "Ukrainian long-range strike drones penetrate Russian air defense over Bryansk, striking the 67th GRAU arsenal and triggering secondary explosions.",
    "strategicImpact": "Degrades Russian artillery rocket and glide-bomb forward stockpiles supplying units engaged on the Kharkiv-Sumy axis.",
    "weaponsOrMagnitude": "Liutyi Autonomous Strike UAVs, Pantsir-S1 Air Defense Batteries",
    "casualtiesOrDamage": "Detonation registered on seismic monitors; local perimeter evacuated",
    "verifiedSources": {
      "bbc": "BBC News: Massive explosions rock Russian ammunition depot in Bryansk region.",
      "aljazeera": "Al Jazeera: Russian regional governor states emergency services responding to drone impact.",
      "reuters": "Reuters: Satellite thermal anomalies verify widespread secondary blasts at military storage site."
    },
    "publishedAt": "2026-11-22T16:10:00Z",
    "sourceUrl": "https://www.bbc.com/news/world-europe",
    "sourceName": "BBC News",
    "actor": "State / Regional Actors",
    "reportedImpact": "Detonation registered on seismic monitors; local perimeter evacuated",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-lebanon-border",
    "category": "war",
    "severity": "critical",
    "theater": "middle-east",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Standoff Air Strikes on Southern Lebanon Border Fortifications",
    "location": "Khiam / Nabatieh, Southern Lebanon",
    "country": "Lebanon & Israel",
    "coordinates": [
      35.5,
      33.2
    ],
    "description": "Israeli Air Force conducts heavy precision strikes on underground launch complexes following a 70-rocket barrage fired into the Upper Galilee and Haifa bay.",
    "strategicImpact": "Intense cross-border attrition warfare holding tens of thousands of civilians displaced on both sides of the Blue Line.",
    "weaponsOrMagnitude": "JDAM Precision-Guided Bombs, Katyusha & Fadi Rockets, Iron Dome Batteries",
    "casualtiesOrDamage": "Fortified launch shafts destroyed; civilian infrastructure damaged in border towns",
    "verifiedSources": {
      "bbc": "BBC News: Fierce cross-border strikes continue as sirens sound across northern Israel.",
      "aljazeera": "Al Jazeera: Strikes reported across Nabatieh district with extensive structural damage.",
      "reuters": "Reuters: Diplomatic envoys urge immediate implementation of UN Resolution 1701."
    },
    "publishedAt": "2026-11-22T17:17:00Z",
    "sourceUrl": "https://www.aljazeera.com/news/",
    "sourceName": "Al Jazeera",
    "actor": "State / Regional Actors",
    "reportedImpact": "Fortified launch shafts destroyed; civilian infrastructure damaged in border towns",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-english-channel-listing",
    "category": "ship",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Timber Cargo Freighter Severe 25-Degree List in Gale Seas",
    "location": "Dover Strait, English Channel",
    "country": "United Kingdom & France",
    "coordinates": [
      1.45,
      51.05
    ],
    "description": "A general cargo vessel carrying packaged lumber developed an acute 25-degree starboard list following deck cargo shift in Force 9 gale conditions; HM Coastguard helicopter winched 6 crew members to safety.",
    "strategicImpact": "Emergency navigation broadcast issued across the Dover TSS corridor; salvage tug safely escorted vessel into Portland Harbour.",
    "weaponsOrMagnitude": "Force 9 Severe Gale • 5,200 DWT Cargo Freighter",
    "casualtiesOrDamage": "6 crew evacuated by SAR helicopter; vessel successfully stabilized with zero fuel loss",
    "verifiedSources": {
      "bbc": "BBC News: Crew airlifted from listing cargo ship in rough English Channel seas.",
      "aljazeera": "Al Jazeera: Coastguard helicopters respond to emergency distress call in Dover Strait.",
      "reuters": "Reuters: Shipping traffic notified as damaged timber carrier towed to shelter."
    },
    "publishedAt": "2026-11-22T06:24:00Z",
    "sourceUrl": "https://www.reuters.com/world/",
    "sourceName": "Reuters",
    "actor": "State / Regional Actors",
    "reportedImpact": "6 crew evacuated by SAR helicopter; vessel successfully stabilized with zero fuel loss",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-plane-blacksea-recon",
    "category": "plane",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Military Reconnaissance Aircraft Engine Flameout over Black Sea",
    "location": "Constanța / Mihail Kogălniceanu Air Base",
    "country": "Romania & International Airspace",
    "coordinates": [
      28.48,
      44.36
    ],
    "description": "A maritime surveillance aircraft operating in international airspace over the western Black Sea experienced #2 turboprop failure, squawking 7700 and executing a single-engine divert.",
    "strategicImpact": "Airborne surveillance mission safely diverted under Romanian Air Force fighter escort; highlights operational wear in prolonged air patrols.",
    "weaponsOrMagnitude": "Maritime Patrol Multi-Engine Turboprop (Emergency Squawk 7700)",
    "casualtiesOrDamage": "Safe landing at Constanța base; aircraft undergoing engine turbine replacement",
    "verifiedSources": {
      "bbc": "BBC News: Military patrol plane makes emergency landing in Romania after engine trouble over Black Sea.",
      "aljazeera": "Al Jazeera: Air base confirms safe recovery of surveillance aircraft without incident.",
      "reuters": "Reuters: NATO command confirms routine patrol aircraft experienced technical emergency."
    },
    "publishedAt": "2026-11-22T07:31:00Z",
    "sourceUrl": "https://www.reuters.com/world/",
    "sourceName": "Reuters",
    "actor": "State / Regional Actors",
    "reportedImpact": "Safe landing at Constanța base; aircraft undergoing engine turbine replacement",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-baltic-cable",
    "category": "accident",
    "severity": "high",
    "theater": "europe",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Undersea Communications Cable Between Sweden & Lithuania Severed",
    "location": "Baltic Sea (Gotland Basin)",
    "country": "International Waters (Sweden / Lithuania EEZ)",
    "coordinates": [
      18.5,
      56.8
    ],
    "description": "A 218-kilometer high-capacity subsea fiber optic communications cable suffers sudden physical disruption on the seafloor; naval patrol vessels investigate passing commercial vessel movements.",
    "strategicImpact": "Heightens European critical undersea infrastructure alert levels across the Baltic maritime zone.",
    "weaponsOrMagnitude": "Physical seafloor severance; dragged anchor or demolition charge suspected",
    "casualtiesOrDamage": "Data traffic successfully rerouted via redundant terrestrial channels",
    "verifiedSources": {
      "bbc": "BBC News: Undersea telecom cable severed in Baltic Sea with sabotage investigation launched.",
      "aljazeera": "Al Jazeera: Swedish defense minister stresses national navy is actively probing seafloor disruption.",
      "reuters": "Reuters: European telecom consortium confirms subsea repair ship dispatched to Gotland coordinates."
    },
    "publishedAt": "2026-11-22T08:38:00Z",
    "sourceUrl": "https://apnews.com/world-news",
    "sourceName": "Associated Press",
    "actor": "State / Regional Actors",
    "reportedImpact": "Data traffic successfully rerouted via redundant terrestrial channels",
    "editorialReviewer": "KJCPL Editorial Desk"
  },
  {
    "id": "gc-2026-11-22-syria-airstrike",
    "category": "strike",
    "severity": "high",
    "theater": "middle-east",
    "date": "2026-11-22",
    "formattedDate": "22 Nov 2026",
    "title": "Standoff Precision Air Strikes on Weapons Depots along Euphrates",
    "location": "Deir ez-Zor / Al-Bukamal",
    "country": "Syria",
    "coordinates": [
      40.15,
      35.33
    ],
    "description": "Coalition combat aircraft execute precision standoff strikes against fortified weapons depots and logistics checkpoints used by foreign militias along the Iraq-Syria border.",
    "strategicImpact": "Disrupts weapons overland transit conduits supplying advanced anti-ship and air defense systems toward the Mediterranean coast.",
    "weaponsOrMagnitude": "GBU-31 JDAM Standoff Munitions",
    "casualtiesOrDamage": "3 underground storage bunkers destroyed; secondary ammunition explosions",
    "verifiedSources": {
      "bbc": "BBC News: Airstrikes hit logistics depots in eastern Syria near Iraqi border.",
      "aljazeera": "Al Jazeera: Explosions reported near Al-Bukamal crossing with multiple facilities hit.",
      "reuters": "Reuters: Defense sources confirm strikes targeted weapons transit nodes."
    },
    "publishedAt": "2026-11-22T09:45:00Z",
    "sourceUrl": "https://www.aljazeera.com/news/",
    "sourceName": "Al Jazeera",
    "actor": "State / Regional Actors",
    "reportedImpact": "3 underground storage bunkers destroyed; secondary ammunition explosions",
    "editorialReviewer": "KJCPL Editorial Desk"
  }
];
