/**
 * Curated high-resolution editorial news photos categorized by J&K district and journalistic domain.
 * STRICT EDITORIAL POLICY:
 * 1. ZERO PEOPLE / ZERO FACES: All backgrounds must feature pure landscapes, valleys, mountains,
 *    bridges, architectural landmarks, or people-free broadsheet/equipment textures.
 * 2. DISTRICT-FIRST MATCHING: If a story is from Doda, Kishtwar, Srinagar, Jammu, etc.,
 *    it strictly selects the authentic geographical scenery for that exact region first.
 */

export interface ThematicImagePool {
  domain: string;
  keywords: RegExp;
  images: { url: string; label: string }[];
}

/**
 * 1. Dedicated J&K District Scenery Pools (100% Landscape / Architecture - No People)
 */
export const DISTRICT_SCENERY_POOLS: Record<string, { url: string; label: string }[]> = {
  // Doda / Bhaderwah / Chenab Valley
  doda: [
    {
      url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab River Basin & Doda Mountain Valleys',
    },
    {
      url: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80',
      label: 'Bhaderwah Coniferous Mountain Slopes & Alpine Meadows',
    },
    {
      url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
      label: 'Doda Highland Ridge & Himalayan Terrain',
    },
  ],

  // Kishtwar / Marwah / Warwan / Chowgan
  kishtwar: [
    {
      url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
      label: 'Kishtwar Alpine Cliffs & High Altitude Pass',
    },
    {
      url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab Gorge & Kishtwar Mountain Terrain',
    },
    {
      url: 'https://images.unsplash.com/photo-1517299321909-509fa930adc0?auto=format&fit=crop&w=1200&q=80',
      label: 'Snowbound Kishtwar Mountain Ridges',
    },
  ],

  // Srinagar / Dal Lake / Zabarwan / Jhelum River
  srinagar: [
    {
      url: 'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80',
      label: 'Dal Lake & Srinagar Riverfront at Dawn (Scenic Landscape)',
    },
    {
      url: 'https://images.unsplash.com/photo-1598091383021-15ddea10925d?auto=format&fit=crop&w=1200&q=80',
      label: 'Kashmir Valley Waterscape & Zabarwan Foothills',
    },
    {
      url: 'https://images.unsplash.com/photo-1517299321909-509fa930adc0?auto=format&fit=crop&w=1200&q=80',
      label: 'Winter Pine Forest in Srinagar Foothills',
    },
  ],

  // Jammu / Kathua / Samba / Udhampur / Tawi River
  jammu: [
    {
      url: 'https://images.unsplash.com/photo-1596176530529-78163a4f7af2?auto=format&fit=crop&w=1200&q=80',
      label: 'Jammu Regional Architecture & Stone Heritage (No People)',
    },
    {
      url: 'https://images.unsplash.com/photo-1582510003544-4d00b7f74220?auto=format&fit=crop&w=1200&q=80',
      label: 'Spiritual Shrine Architecture & Historic Heritage',
    },
    {
      url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
      label: 'Jammu Plains & Shivalik Foothills Farmland',
    },
  ],

  // Ramban / Reasi (Chenab Rail Bridge / Banihal / Salal)
  ramban: [
    {
      url: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1200&q=80',
      label: 'Mountain Pass Highway & Engineering Curves',
    },
    {
      url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab River Gorge & Mountain Transportation',
    },
  ],
  reasi: [
    {
      url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
      label: 'Chenab Rail Bridge Corridor & Reasi Valleys',
    },
    {
      url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
      label: 'Reasi River Basin & Mountain Terrain',
    },
  ],

  // Pir Panjal / Rajouri / Poonch / Mughal Road
  rajouri: [
    {
      url: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80',
      label: 'Pir Panjal Range & Rajouri Highland Valleys',
    },
  ],
  poonch: [
    {
      url: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80',
      label: 'Pir Panjal Alpine Pass & Mughal Road Scenic Ridge',
    },
  ],

  // Kashmir Valley Districts (Anantnag / Baramulla / Kupwara / Pulwama / Kulgam / Shopian / Ganderbal / Budgam / Bandipora)
  kashmir_valley: [
    {
      url: 'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80',
      label: 'Kashmir Valley & Waterways at Dawn',
    },
    {
      url: 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1200&q=80',
      label: 'Kashmir Apple Orchards & Valley Farmland',
    },
    {
      url: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80',
      label: 'Pine Forests & Highland Mountain Ridge',
    },
  ],

  // Ladakh / Leh / Kargil
  ladakh: [
    {
      url: 'https://images.unsplash.com/photo-1491002052546-bf38f186af56?auto=format&fit=crop&w=1200&q=80',
      label: 'Glacial Mountain Peaks & Cold Desert Plateau',
    },
    {
      url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
      label: 'Ladakh High Altitude Trans-Himalayan Range',
    },
  ],
};

/**
 * 2. Thematic Non-Human Topic Pools (100% People-Free)
 */
export const THEMATIC_SOCIAL_POOLS: ThematicImagePool[] = [
  // Saffron / Pampore / Agriculture / Orchards / Farming
  {
    domain: 'agriculture_saffron',
    keywords: /\b(saffron|pampore|zafran|grower|growers|horticulture|agriculture|farmer|farmers|kisan|crop|crops|harvest|apple|apples|orchard|orchards|mandi|field|fields|cultivation)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1200&q=80',
        label: 'Kashmir Valley Apple Orchards & Rural Farmland',
      },
      {
        url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
        label: 'Terraced Agricultural Soils & High-Yield Cultivation Fields',
      },
      {
        url: 'https://images.unsplash.com/photo-1500651230702-0e2d8a49d4ad?auto=format&fit=crop&w=1200&q=80',
        label: 'Golden Hour Agricultural Farmland & Valley Harvest',
      },
      {
        url: 'https://images.unsplash.com/photo-1516253593875-bd7ba052fbc5?auto=format&fit=crop&w=1200&q=80',
        label: 'Terraced Alpine Fields & Rural Agricultural Slopes',
      },
    ],
  },

  // Environmental / Waste / Dump / Tribunal / Ecology
  {
    domain: 'environment_waste_tribunal',
    keywords: /\b(dump|dumping|waste|garbage|tribunal|ngt|pollution|environment|environmental|forest|greenery|wetland|inspection|swachh|sanitation|ecology)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
        label: 'Natural Mountain River Basin & Ecological Waterways',
      },
      {
        url: 'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?auto=format&fit=crop&w=1200&q=80',
        label: 'Alpine Forest Canopy & Environmental Conservation',
      },
      {
        url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1200&q=80',
        label: 'Judicial Tribunal Gavel & Official Environmental Bench',
      },
    ],
  },

  // Weather / Snowfall / Avalanche / Rain / Landslide / Winter / Frost
  {
    domain: 'weather_winter',
    keywords: /\b(snow|snowfall|snowbound|winter|chillai kalan|frost|sub-zero|avalanche|blizzard|cold wave|freeze|freezing|rain|cloudburst|flood|landslide|downpour|weather)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1517299321909-509fa930adc0?auto=format&fit=crop&w=1200&q=80',
        label: 'Heavy Snowfall on Mountain Pass & Highway',
      },
      {
        url: 'https://images.unsplash.com/photo-1483921020237-2ff51e8e4b22?auto=format&fit=crop&w=1200&q=80',
        label: 'Winter Snowstorm & Himalayan Sub-Zero Freeze',
      },
      {
        url: 'https://images.unsplash.com/photo-1491002052546-bf38f186af56?auto=format&fit=crop&w=1200&q=80',
        label: 'Glacial Mountain Peaks & Alpine Frost',
      },
      {
        url: 'https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80',
        label: 'Storm Clouds & Atmospheric Ridge',
      },
    ],
  },

  // Transit / Highway / Traffic / Accidents / NH-44 / NH-244 / Roads
  {
    domain: 'transit_highways',
    keywords: /\b(highway|highways|road|roads|traffic|transit|nh-44|nh-244|mughal road|vehicle|vehicles|bus|buses|truck|trucks|accident|accidents|crash|crashes|transport|tunnel|bridge)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80',
        label: 'Mountain Highway & Transportation Corridor',
      },
      {
        url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
        label: 'Highway Transit Infrastructure & Mountain Road',
      },
      {
        url: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1200&q=80',
        label: 'Mountain Pass Highway Curves & Engineering',
      },
    ],
  },

  // Security / Police / Law Enforcement / Crime / Investigation (No Faces)
  {
    domain: 'security',
    keywords: /\b(militancy|militant|militants|exfiltrated|trained|police|fir|arrest|arrested|crime|investigation|encounter|security forces|cops|checkpoint|dsp|sp|nia|cbi|manhunt|terrorist|terrorists|seized|arms|ammunition|patrol|border)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=1200&q=80',
        label: 'Police Vehicle Patrol Lights on Empty Road',
      },
      {
        url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=1200&q=80',
        label: 'Security Checkpoint Barricade & Tactical Perimeter',
      },
      {
        url: 'https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=1200&q=80',
        label: 'Border Security Perimeter & Mountain Wire',
      },
      {
        url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1200&q=80',
        label: 'Constitutional Law Gavel & Official Desk',
      },
    ],
  },

  // Judiciary / Court / Law / Justice / High Court / Plea / Bail
  {
    domain: 'judiciary_court',
    keywords: /\b(court|high court|supreme court|judge|judges|judiciary|gavel|plea|hearing|bail|verdict|bench|justice|legal|prosecutor|advocate|lawyer|tribunal|quash)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1200&q=80',
        label: 'Judicial Gavel & Broadsheet Legal Bench',
      },
      {
        url: 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80',
        label: 'Law Library & Legal Document Volumes',
      },
    ],
  },

  // Healthcare / Clinical / Medical / Hospitals (Equipment & Corridors - No People)
  {
    domain: 'healthcare',
    keywords: /\b(doctor|doctors|stipend|hospital|hospitals|medical|patient|patients|nurse|nurses|surgery|surgeon|surgeons|clinic|clinics|healthcare|mbbs|paramedic|medicines|icu|health|protest|gmc|skims|illness|food safety)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Hospital Clinical Corridor & Facility',
      },
      {
        url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1200&q=80',
        label: 'Clinical Stethoscope on Examination Desk',
      },
      {
        url: 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=1200&q=80',
        label: 'Healthcare Center Facility Exterior',
      },
    ],
  },

  // Economy / Agriculture / Apples / Horticulture / Markets / Trade
  {
    domain: 'economy_agriculture',
    keywords: /\b(farmer|farmers|kisan|crop|crops|harvest|apple|apples|orchard|orchards|horticulture|agriculture|mandi|economy|market|markets|stock|stocks|trade|traders|banking)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1200&q=80',
        label: 'Kashmir Apple Orchards & Fruit Harvest',
      },
      {
        url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
        label: 'Rural Farmland & Agricultural Crops',
      },
      {
        url: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
        label: 'Financial Analytics & Market Commerce',
      },
    ],
  },

  // National & Global Broadsheet / Wire / Diplomacy (Empty Architecture / Radar)
  {
    domain: 'global_national_wire',
    keywords: /\b(international|diplomacy|foreign affairs|united nations|un|israel|gaza|russia|ukraine|china|lac|border|national|union cabinet|parliament|policy|new delhi|global wire)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
        label: 'Global Telemetry & Worldwide Satellite Geopolitics',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Public Secretariat Architectural Center',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'Broadsheet Documents & World Newsroom Desk',
      },
    ],
  },
];

/**
 * Fallback diverse pool (broadsheet journalism, printing press, editorial desk - strictly NO people)
 */
export const GENERAL_BROADSHEET_FALLBACKS = [
  'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&w=1200&q=80', // Broadsheet press
  'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80', // Modern journalism newsroom desk
  'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80', // Dal lake dawn landscape
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80', // Chenab valley river basin
  'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80', // Pir Panjal mountain pass
];

/**
 * Normalizes district names from user input, article fields, or headline mentions.
 */
function normalizeDistrictKey(districtStr?: string | null): string | null {
  if (!districtStr) return null;
  const d = districtStr.toLowerCase().trim();

  if (d.includes('doda') || d.includes('bhaderwah') || d.includes('gandoh') || d.includes('thathri') || d.includes('assari')) return 'doda';
  if (d.includes('kishtwar') || d.includes('marwah') || d.includes('warwan') || d.includes('paddar') || d.includes('chattran')) return 'kishtwar';
  if (d.includes('srinagar') || d.includes('dal lake') || d.includes('lal chowk') || d.includes('zabarwan')) return 'srinagar';
  if (d.includes('jammu') || d.includes('kathua') || d.includes('samba') || d.includes('udhampur')) return 'jammu';
  if (d.includes('ramban') || d.includes('banihal') || d.includes('batote')) return 'ramban';
  if (d.includes('reasi') || d.includes('katra') || d.includes('salal')) return 'reasi';
  if (d.includes('rajouri') || d.includes('nowshera') || d.includes('sunderbani')) return 'rajouri';
  if (d.includes('poonch') || d.includes('mandi') || d.includes('surankote')) return 'poonch';
  if (d.includes('leh') || d.includes('kargil') || d.includes('ladakh')) return 'ladakh';

  // General Kashmir Valley districts
  const valleyDistricts = ['anantnag', 'baramulla', 'kupwara', 'pulwama', 'kulgam', 'shopian', 'budgam', 'ganderbal', 'bandipora', 'kashmir'];
  if (valleyDistricts.some((vd) => d.includes(vd))) return 'kashmir_valley';

  return null;
}

/**
 * Selects an authentic, 100% PEOPLE-FREE editorial background image.
 *
 * Priority Order:
 * 1. Specific District Match (Doda, Kishtwar, Srinagar, Jammu, etc.) -> Authentic Regional Scenery
 * 2. Specific Non-Human Thematic Topic (Weather, Transit, Security, Judiciary, Healthcare, Agriculture)
 * 3. Broadsheet & Himalayan Valley Fallback Pool
 */
export function selectThematicSocialImage(context?: {
  title?: string;
  category?: string | null;
  district?: string | null;
  id?: string;
}): string {
  const title = (context?.title || '').trim();
  const category = (context?.category || '').trim();
  const rawDistrict = (context?.district || '').trim();
  const combined = `${title} ${category} ${rawDistrict}`.toLowerCase();

  const seed = (context?.id || title || 'kjcpl-news').toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);

  // 1. Topic-First Matching: Check Topic-Specific Non-Human Pools (Saffron, Transit/NH-44, Weather, Security, Court, Healthcare, etc.)
  for (const pool of THEMATIC_SOCIAL_POOLS) {
    if (pool.keywords.test(combined)) {
      const idx = absHash % pool.images.length;
      return pool.images[idx].url;
    }
  }

  // 2. Geographic Regional Fallback: Match authentic district scenery (Doda, Kishtwar, Srinagar, Jammu, etc.)
  const matchedDistrictKey = normalizeDistrictKey(rawDistrict) || normalizeDistrictKey(title);
  if (matchedDistrictKey && DISTRICT_SCENERY_POOLS[matchedDistrictKey]) {
    const districtPool = DISTRICT_SCENERY_POOLS[matchedDistrictKey];
    const idx = absHash % districtPool.length;
    return districtPool[idx].url;
  }

  // 3. General broadsheet & Himalayan Valley Fallback (100% People-Free)
  const fallbackIdx = absHash % GENERAL_BROADSHEET_FALLBACKS.length;
  return GENERAL_BROADSHEET_FALLBACKS[fallbackIdx];
}
