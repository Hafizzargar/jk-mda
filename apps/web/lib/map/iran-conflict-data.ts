// Comprehensive geographic coordinates and timeline dataset for Iran–US–Israel Conflict (April 2024 – November 2026)

export interface IranConflictEvent {
  id: string;
  date: string; // YYYY-MM-DD
  formattedDate: string;
  title: string;
  location: string;
  lat: number;
  lng: number;
  type: 'us_israeli_strike' | 'iranian_allied_attack' | 'other_disputed';
  description: string;
  strategicSignificance: string;
  weaponsUsed?: string;
  verifiedSource?: string;
}

// Map bounds for Middle East / Persian Gulf projection
// Longitude: 31.0 to 65.0 (West to East)
// Latitude: 22.0 to 41.0 (South to North)
export const IRAN_MAP_BOUNDS = {
  minLng: 31.0,
  maxLng: 64.5,
  minLat: 22.0,
  maxLat: 41.0,
  svgWidth: 900,
  svgHeight: 520,
};

export function iranGeoToSvgCoords(lng: number, lat: number): { x: number; y: number } {
  const { minLng, maxLng, minLat, maxLat, svgWidth, svgHeight } = IRAN_MAP_BOUNDS;
  const x = ((lng - minLng) / (maxLng - minLng)) * svgWidth;
  const y = ((maxLat - lat) / (maxLat - minLat)) * svgHeight;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export interface IranMapCity {
  name: string;
  lat: number;
  lng: number;
  country: string;
  isCapital?: boolean;
}

export const IRAN_MAP_CITIES: IranMapCity[] = [
  { name: 'Tehran', lat: 35.6892, lng: 51.3890, country: 'Iran', isCapital: true },
  { name: 'Isfahan', lat: 32.6546, lng: 51.6660, country: 'Iran' },
  { name: 'Tabriz', lat: 38.0800, lng: 46.2919, country: 'Iran' },
  { name: 'Bushehr', lat: 28.9234, lng: 50.8385, country: 'Iran' },
  { name: 'Bandar Abbas', lat: 27.1832, lng: 56.2750, country: 'Iran' },
  { name: 'Tel Aviv', lat: 32.0853, lng: 34.7818, country: 'Israel' },
  { name: 'Beirut', lat: 33.8938, lng: 35.5018, country: 'Lebanon', isCapital: true },
  { name: 'Baghdad', lat: 33.3152, lng: 44.3661, country: 'Iraq', isCapital: true },
  { name: 'Kuwait City', lat: 29.3759, lng: 47.9774, country: 'Kuwait', isCapital: true },
  { name: 'Doha', lat: 25.2854, lng: 51.5310, country: 'Qatar', isCapital: true },
  { name: 'Riyadh', lat: 24.7136, lng: 46.6753, country: 'Saudi Arabia', isCapital: true },
  { name: 'Damascus', lat: 33.5138, lng: 36.2765, country: 'Syria', isCapital: true },
];

export const IRAN_CONFLICT_EVENTS: IranConflictEvent[] = [
  {
    id: 'ir-1',
    date: '2024-04-01',
    formattedDate: '01 Apr 2024',
    title: 'Damascus Iranian Consulate Struck',
    location: 'Damascus, Syria',
    lat: 33.5138,
    lng: 36.2765,
    type: 'us_israeli_strike',
    description: 'An airstrike attributed to Israel destroyed the consular annex building of the Iranian embassy in Damascus, killing Brig. Gen. Mohammad Reza Zahedi and senior IRGC commanders.',
    strategicSignificance: 'Directly sparked the first direct state-to-state confrontation between Iran and Israel, breaking decades of shadow warfare.',
    weaponsUsed: 'F-35I Adir precision glide munitions',
    verifiedSource: 'Syrian SANA Agency / IRGC Communique',
  },
  {
    id: 'ir-2',
    date: '2024-04-13',
    formattedDate: '13 Apr 2024',
    title: 'Operation True Promise I',
    location: 'Nevatim / Ramon Airbases, Israel',
    lat: 31.2000,
    lng: 34.9000,
    type: 'iranian_allied_attack',
    description: 'Iran launched its first-ever direct attack on Israel, firing over 170 Shahed drones, 30 cruise missiles, and 120 medium-range ballistic missiles across Iraq and Jordan.',
    strategicSignificance: 'Demonstrated Iran’s ability to coordinate mass long-range salvos; vast majority intercepted by Israel Arrow-3, David’s Sling, US, UK, and French air defense assets.',
    weaponsUsed: 'Emad, Ghadr-110, Kheibar Shekan ballistic missiles, Paveh cruise missiles, Shahed-136',
    verifiedSource: 'IDF Spokesperson / IRGC Aerospace Force',
  },
  {
    id: 'ir-3',
    date: '2024-04-19',
    formattedDate: '19 Apr 2024',
    title: 'Isfahan Air Defense Radar Strike',
    location: '8th Tactical Airbase, Isfahan, Iran',
    lat: 32.6546,
    lng: 51.6660,
    type: 'us_israeli_strike',
    description: 'An Israeli standoff aerial strike targeted the engagement radar of a Russian-supplied S-300PMU2 air-defense battery protecting the Natanz uranium enrichment facility.',
    strategicSignificance: 'A calibrated demonstration of Israel’s ability to penetrate deep Iranian airspace without triggering an all-out regional escalation.',
    weaponsUsed: 'Air-launched standoff ballistic missile (Rampage / Rocks)',
    verifiedSource: 'US Defense Officials / Satellite Imagery Analysis',
  },
  {
    id: 'ir-4',
    date: '2024-07-31',
    formattedDate: '31 Jul 2024',
    title: 'Assassination of Ismail Haniyeh in Tehran',
    location: 'Saadabad Complex, Northern Tehran, Iran',
    lat: 35.8150,
    lng: 51.4250,
    type: 'us_israeli_strike',
    description: 'Hamas political leader Ismail Haniyeh was assassinated in an IRGC-guarded guesthouse in northern Tehran hours after attending the inauguration of President Masoud Pezeshkian.',
    strategicSignificance: 'Exposed major counterintelligence vulnerabilities in the heart of Tehran and prompted vows of harsh revenge from Supreme Leader Ali Khamenei.',
    weaponsUsed: 'Remotely detonated covert explosive device',
    verifiedSource: 'New York Times / Iranian Fars News Agency',
  },
  {
    id: 'ir-5',
    date: '2024-09-27',
    formattedDate: '27 Sep 2024',
    title: 'Nasrallah & Nilforoushan Assassinated',
    location: 'Dahieh, Southern Beirut, Lebanon',
    lat: 33.8500,
    lng: 35.5000,
    type: 'us_israeli_strike',
    description: 'Israeli Air Force F-15I jets dropped dozens of bunker-buster bombs onto Hezbollah’s underground central headquarters, killing Hassan Nasrallah and IRGC Gen. Abbas Nilforoushan.',
    strategicSignificance: 'Decapitated the senior leadership of the Axis of Resistance, fundamentally altering the Middle Eastern strategic balance.',
    weaponsUsed: 'BLU-109 / GBU-31 JDAM bunker-busting bombs',
    verifiedSource: 'IDF Central Command / Hezbollah Official Obituary',
  },
  {
    id: 'ir-6',
    date: '2024-10-01',
    formattedDate: '01 Oct 2024',
    title: 'Operation True Promise II',
    location: 'Tel Aviv, Nevatim, & Tel Nof Airbases, Israel',
    lat: 32.0853,
    lng: 34.7818,
    type: 'iranian_allied_attack',
    description: 'Iran fired approximately 181 advanced ballistic missiles, including Fattah hypersonic and Kheibar Shekan systems, directly at Israeli military headquarters and fighter wings.',
    strategicSignificance: 'Several warheads penetrated air defenses, causing localized craters at Nevatim Airbase and shaking civilian centers across central Israel.',
    weaponsUsed: 'Fattah-1 hypersonic glide missiles, Kheibar Shekan, Emad',
    verifiedSource: 'Pentagon Briefing / IRGC Command Statement',
  },
  {
    id: 'ir-7',
    date: '2024-10-26',
    formattedDate: '26 Oct 2024',
    title: 'Operation Days of Repentance',
    location: 'Tehran, Khuzestan, & Ilam, Iran',
    lat: 35.6892,
    lng: 51.3890,
    type: 'us_israeli_strike',
    description: 'Over 100 Israeli aircraft conducted a 4-hour multi-wave operation hitting Iranian S-300 air defense sites, planetary mixers for solid-fuel ballistic missiles, and drone factories.',
    strategicSignificance: 'Severely degraded Iranian air defense networks and delayed solid-propellant missile production capabilities for at least a year.',
    weaponsUsed: 'F-35I Adir, Golden Horizon / Rocks standoff missiles',
    verifiedSource: 'IDF Spokesman Rear Adm. Daniel Hagari / Iranian Air Defense HQ',
  },
  {
    id: 'ir-8',
    date: '2025-01-20',
    formattedDate: '20 Jan 2025',
    title: 'US CENTCOM Strikes on Border Launch Sites',
    location: 'Al-Qaim / Al-Bukamal, Iraq–Syria Border',
    lat: 34.3600,
    lng: 40.9800,
    type: 'us_israeli_strike',
    description: 'US Central Command conducted targeted airstrikes against weapons depots and rocket launch sites operated by Iranian-backed militias in western Iraq.',
    strategicSignificance: 'Maintained containment against rocket barrages directed at US garrison at Al-Asad and Al-Tanf bases.',
    weaponsUsed: 'MQ-9 Reaper Hellfire missiles, F-15E Strike Eagle precision munitions',
    verifiedSource: 'US CENTCOM Press Release',
  },
  {
    id: 'ir-9',
    date: '2025-06-12',
    formattedDate: '12 Jun 2025',
    title: 'Strait of Hormuz Tanker Interception',
    location: 'Strait of Hormuz, Persian Gulf',
    lat: 26.5667,
    lng: 56.4000,
    type: 'other_disputed',
    description: 'IRGC Navy fast-attack craft and maritime drones seized an internationally flagged commercial product tanker transiting the Strait of Hormuz.',
    strategicSignificance: 'Pushed global crude oil futures higher and heightened risks of commercial sea denial across the chokepoint handling 20% of world petroleum.',
    weaponsUsed: 'Fast attack craft, naval commandos, loitering sea drones',
    verifiedSource: 'UKMTO Maritime Trade Operations Advisory',
  },
  {
    id: 'ir-10',
    date: '2025-09-29',
    formattedDate: '29 Sep 2025',
    title: 'Red Sea & Gulf of Aden Naval Drone Battle',
    location: 'Bab el-Mandeb / Southern Red Sea',
    lat: 22.5000,
    lng: 38.0000,
    type: 'iranian_allied_attack',
    description: 'Allied resistance forces launched a coordinated barrage of anti-ship ballistic missiles and unmanned surface vessels targeting commercial container vessels.',
    strategicSignificance: 'Compelled major shipping alliances to permanently reroute maritime freight around the Cape of Good Hope.',
    weaponsUsed: 'Quds cruise missiles, anti-ship ballistic missiles (ASBM), USV drones',
    verifiedSource: 'US Naval Forces Central Command',
  },
  {
    id: 'ir-11',
    date: '2026-02-28',
    formattedDate: '28 Feb 2026',
    title: 'US-Israeli strikes begin; Supreme Leader Khamenei is killed',
    location: 'Parchin, Isfahan, & Bushehr Perimeters',
    lat: 32.6546,
    lng: 51.6660,
    type: 'us_israeli_strike',
    description: 'Coordinated precision standoff strikes hit hardened centrifuge assembly workshops and missile test benches in central and southern Iran amid heightened nuclear tensions.',
    strategicSignificance: 'Brought the confrontation to the highest alert level of the decade, prompting regional emergency summits across the Gulf.',
    weaponsUsed: 'Stealth standoff cruise missiles, electronic warfare jammers',
    verifiedSource: 'Reuters World Wire / International Dispatches',
  },
  {
    id: 'ir-12',
    date: '2026-04-07',
    formattedDate: '07 Apr 2026',
    title: 'A Pakistan-brokered ceasefire between the US and Iran',
    location: 'Doha, Qatar / Islamabad, Pakistan',
    lat: 25.2854,
    lng: 51.5310,
    type: 'other_disputed',
    description: 'International mediators brokered an interim de-escalation framework to pause direct missile salvos and establish emergency hotline communication channels.',
    strategicSignificance: 'Prevented immediate escalation into full-scale regional infrastructure warfare, though underlying nuclear enrichment disputes persisted.',
    weaponsUsed: 'Multilateral diplomatic talks, Qatari and Pakistani back-channel mediation',
    verifiedSource: 'Qatari Foreign Ministry Communique',
  },
  {
    id: 'ir-13',
    date: '2026-06-09',
    formattedDate: '09 Jun 2026',
    title: 'US retaliates in Hormozgan',
    location: 'Hormozgan Province, Southern Iran',
    lat: 27.1832,
    lng: 56.2750,
    type: 'us_israeli_strike',
    description: 'US naval aviation and guided-missile cruisers neutralized armed drone launch platforms along the southern Iranian coast following harassment of regional commercial shipping.',
    strategicSignificance: 'Reinforced the international freedom of navigation mandate through the critical Strait of Hormuz chokepoint.',
    weaponsUsed: 'BGM-109 Tomahawk cruise missiles, F/A-18E Super Hornet strikes',
    verifiedSource: 'US Department of Defense Press Release',
  },
  {
    id: 'ir-14',
    date: '2026-07-16',
    formattedDate: '16 Jul 2026',
    title: 'Iran hits Kuwait and Jordan',
    location: 'Kuwait City / Jordan Border Sector',
    lat: 29.3759,
    lng: 47.9774,
    type: 'iranian_allied_attack',
    description: 'Allied militia networks launched drone incursions toward regional radar facilities, with air defense batteries in Kuwait and Jordan intercepting multiple incoming tracks.',
    strategicSignificance: 'Tested allied air defense integration and prompted heightened readiness across Gulf Cooperation Council airspace.',
    weaponsUsed: 'Shahed-136 derivative suicide drones, 122mm rocket salvos',
    verifiedSource: 'GCC Joint Air Defense Monitoring',
  },
  {
    id: 'ir-15',
    date: '2026-11-02',
    formattedDate: '02 Nov 2026',
    title: 'US strikes Qeshm Island',
    location: 'Qeshm Island, Strait of Hormuz',
    lat: 26.8500,
    lng: 55.8200,
    type: 'us_israeli_strike',
    description: 'Standoff precision munitions struck an IRGC naval drone assembly hangar and fuel bunker on Qeshm Island controlling traffic into the Strait of Hormuz.',
    strategicSignificance: 'Signaled willingness to neutralize maritime denial capabilities situated directly on strategic chokepoint islands.',
    weaponsUsed: 'Precision-guided standoff cruise missiles',
    verifiedSource: 'International Defense Telemetry Reports',
  },
  {
    id: 'ir-16',
    date: '2026-11-18',
    formattedDate: '18 Nov 2026',
    title: 'US hits IRGC on Qeshm',
    location: 'Qeshm Island, Hormozgan',
    lat: 26.9000,
    lng: 56.1000,
    type: 'us_israeli_strike',
    description: 'Targeted missile strike destroyed an underground bunker housing uncrewed explosive boats and radar guidance suites near the Qeshm eastern coastline.',
    strategicSignificance: 'Temporarily disabled offensive autonomous fast-boat swarm capabilities in the southern maritime theater.',
    weaponsUsed: 'Standoff naval strike missiles',
    verifiedSource: 'Middle East Eye / Regional Dispatches',
  },
  {
    id: 'ir-17',
    date: '2026-11-23',
    formattedDate: '23 Nov 2026',
    title: 'Current Diplomatic Standoff & Deterrence Posture',
    location: 'Tehran / Tel Aviv / Washington / Doha',
    lat: 35.6892,
    lng: 51.3890,
    type: 'other_disputed',
    description: 'Back-channel nuclear consultations continue in Doha while Washington weighs renewed strikes following US midterm elections. The USS Theodore Roosevelt carrier strike group remains deployed in the northern Arabian Sea.',
    strategicSignificance: 'Reflects a state of high-friction deterrence where military assets are pre-positioned while regional mediators seek to avert full kinetic resumption.',
    weaponsUsed: 'Diplomatic mediation, Carrier Strike Group deployment, radar surveillance',
    verifiedSource: 'KJCPL World Bureau / New York Times Intelligence Analysis',
  },
];

export const IRAN_TIMELINE_MILESTONES = [
  { label: 'Apr 2024 Damascus', date: '2024-04-01' },
  { label: 'Apr 2024 True Promise I', date: '2024-04-13' },
  { label: 'Jul 2024 Haniyeh', date: '2024-07-31' },
  { label: 'Sep 2024 Nasrallah', date: '2024-09-27' },
  { label: 'Oct 2024 True Promise II', date: '2024-10-01' },
  { label: 'Oct 2024 Days of Repentance', date: '2024-10-26' },
  { label: 'Feb 2026 Kinetic Crisis', date: '2026-02-28' },
  { label: 'Nov 2026 Qeshm & Today', date: '2026-11-23' },
];
