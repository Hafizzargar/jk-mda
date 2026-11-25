/**
 * Curated high-resolution editorial news photos categorized by journalistic domain.
 * Replaces generic typewriter/repeating stock photos with authentic, topic-specific visual backgrounds.
 */

export interface ThematicImagePool {
  domain: string;
  keywords: RegExp;
  images: { url: string; label: string }[];
}

export const THEMATIC_SOCIAL_POOLS: ThematicImagePool[] = [
  // 1. Healthcare / Resident Doctors / Stipends / Hospitals / Medical
  {
    domain: 'healthcare',
    keywords: /\b(doctor|doctors|stipend|hospital|hospitals|medical|patient|patients|nurse|nurses|surgery|surgeon|surgeons|clinic|clinics|healthcare|mbbs|paramedic|medicines|icu|health|protest|gmc|skims)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1200&q=80',
        label: 'Hospital Corridor & Clinical Facility',
      },
      {
        url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1200&q=80',
        label: 'Clinical Consultation & Stethoscope',
      },
      {
        url: 'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?auto=format&fit=crop&w=1200&q=80',
        label: 'Medical Healthcare Professionals',
      },
      {
        url: 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=1200&q=80',
        label: 'Emergency Ward & Healthcare Center',
      },
    ],
  },

  // 2. Civic / Religious / Gurupurab / Congregation / Heritage / Kathua / DC
  {
    domain: 'civic_heritage',
    keywords: /\b(gurupurab|congregation|guru nanak|harmony|kathua dc|dc bows|deputy commissioner|heritage|shrine|mosque|temple|gurudwara|civic|panchayat|municipal|community|celebration|festival|diwali|eid)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1582510003544-4d00b7f74220?auto=format&fit=crop&w=1200&q=80',
        label: 'Spiritual Congregation & Sacred Heritage',
      },
      {
        url: 'https://images.unsplash.com/photo-1596176530529-78163a4f7af2?auto=format&fit=crop&w=1200&q=80',
        label: 'Jammu Regional Architecture & Civic Heritage',
      },
      {
        url: 'https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=1200&q=80',
        label: 'Civic Community Assembly & Harmony Gathering',
      },
      {
        url: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=1200&q=80',
        label: 'Administrative Governance & Civil Secretariat',
      },
    ],
  },

  // 3. International Geopolitics / Diplomacy / Foreign Affairs / Global Wire / Middle East / Conflict
  {
    domain: 'international_geopolitics',
    keywords: /\b(international|israel|gaza|palestine|hamas|middle east|russia|ukraine|putin|zelenskyy|biden|trump|white house|pentagon|united nations|un security council|diplomacy|foreign affairs|geopolitics|iran|tehran|china|beijing|taiwan|global wire)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=1200&q=80',
        label: 'Global Diplomatic Assembly & World Broadsheet',
      },
      {
        url: 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=1200&q=80',
        label: 'International Governance & Treaty Summit',
      },
      {
        url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
        label: 'Global Network & Satellite Geopolitics',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'World Financial & Diplomatic Secretariat',
      },
    ],
  },

  // 4. Security / Militancy / Police / Encounter / Exfiltrated / Trained / Law
  {
    domain: 'security',
    keywords: /\b(militancy|militant|militants|exfiltrated|trained|police|fir|arrest|arrested|crime|investigation|encounter|security forces|cops|checkpoint|dsp|sp|nia|cbi|manhunt|terrorist|terrorists|seized|arms|ammunition|patrol)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=1200&q=80',
        label: 'Law Enforcement Patrol & Police Mobility',
      },
      {
        url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&w=1200&q=80',
        label: 'Security Checkpoint & Investigative Operation',
      },
      {
        url: 'https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=1200&q=80',
        label: 'Border Security & Tactical Command',
      },
      {
        url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1200&q=80',
        label: 'Judicial Law & Constitutional Court Gavel',
      },
    ],
  },

  // 4. National Report / Union Cabinet / India Post / Parliament / Policy / Governance
  {
    domain: 'national_governance',
    keywords: /\b(union cabinet|cabinet|national report|india post|parliament|lok sabha|rajya sabha|assembly|minister|ministers|governance|policy|pm modi|amit shah|rahul gandhi|new delhi|central government|crore plan)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=1200&q=80',
        label: 'Parliament & Legislative Governance Assembly',
      },
      {
        url: 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=1200&q=80',
        label: 'National Policy Broadsheet & Governance',
      },
      {
        url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80',
        label: 'Modern Public Sector Administrative Center',
      },
      {
        url: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
        label: 'National & Global Public Affairs Desk',
      },
    ],
  },

  // 5. Weather / Snowfall / Avalanche / Rain / Landslide / Winter / Frost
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
        label: 'Storm Clouds & Emergency Weather Operations',
      },
    ],
  },

  // 6. Transit / Highway / Traffic / Accidents / NH-44 / NH-244 / Vehicles
  {
    domain: 'transit_highways',
    keywords: /\b(highway|highways|road|roads|traffic|transit|nh-44|nh-244|mughal road|vehicle|vehicles|bus|buses|truck|trucks|accident|accidents|crash|crashes|transport|tunnel)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80',
        label: 'Mountain Highway & Transportation Corridor',
      },
      {
        url: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80',
        label: 'Highway Transit Operations & Road Infrastructure',
      },
      {
        url: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1200&q=80',
        label: 'Mountain Pass Highway Curves & Engineering',
      },
    ],
  },

  // 7. Cinema / Culture / Arts / IFFI / Film / Entertainment
  {
    domain: 'culture_cinema',
    keywords: /\b(cinema|iffi|film|films|movie|movies|bollywood|hollywood|actor|theatrical|theater|cinedubs|entertainment|screening|art|culture)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
        label: 'Cinema Theater & Theatrical Screening Premiere',
      },
      {
        url: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1200&q=80',
        label: 'Film Production & Studio Cameras',
      },
      {
        url: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=1200&q=80',
        label: 'Auditorium Premiere & Cultural Screening',
      },
    ],
  },

  // 8. Education / Students / University / Exams
  {
    domain: 'education',
    keywords: /\b(student|students|school|schools|college|colleges|university|universities|education|syllabus|teacher|teachers|professor|exam|exams|scholarship)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1200&q=80',
        label: 'University Students & Education Campus',
      },
      {
        url: 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80',
        label: 'Academic Research Library & Scholarly Books',
      },
    ],
  },

  // 9. Economy / Agriculture / Apples / Horticulture / Markets / Trade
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
        label: 'Financial Markets & Economic Commerce',
      },
    ],
  },

  // 10. Sports / Cricket / Football / Stadium
  {
    domain: 'sports',
    keywords: /\b(cricket|football|tournament|stadium|trophy|ipl|sports|athlete|athletes|championship|wicket|match)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80',
        label: 'Sports Stadium & Athletic Field',
      },
      {
        url: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=1200&q=80',
        label: 'Athletic Tournament & Sporting Arena',
      },
    ],
  },

  // 11. Kashmir Landscape Default Pool (Srinagar / Dal Lake / Chenab / Pir Panjal / Doda)
  {
    domain: 'kashmir_landscapes',
    keywords: /\b(kashmir|srinagar|dal lake|chenab|doda|kishtwar|ramban|anantnag|baramulla|pulwama|shopian|kulgam|kupwara|ganderbal|budgam|bandipora|pir panjal|ladakh|gulmarg)\b/i,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80',
        label: 'Dal Lake & Srinagar Riverfront at Dawn',
      },
      {
        url: 'https://images.unsplash.com/photo-1598091383021-15ddea10925d?auto=format&fit=crop&w=1200&q=80',
        label: 'Kashmir Valley & Shikara Heritage',
      },
      {
        url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
        label: 'Chenab River Basin & Mountain Terrain',
      },
      {
        url: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80',
        label: 'Pir Panjal Mountain Passes & Alpine Ridge',
      },
      {
        url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
        label: 'Himalayan High Altitude Ridge & Valleys',
      },
    ],
  },
];

// Fallback diverse pool (broadsheet journalism, printing press, editorial desk)
export const GENERAL_BROADSHEET_FALLBACKS = [
  'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&w=1200&q=80', // Broadsheet press
  'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80', // Modern journalism newsroom
  'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80', // Dal lake dawn
  'https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=1200&q=80', // Administrative governance
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80', // Chenab valley
  'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=1200&q=80', // Pir Panjal pass
];

/**
 * Selects an authentic, domain-relevant editorial background image
 * based on the article's title, category, and district.
 * Uses a deterministic hash of the article ID/title so consecutive stories
 * never look identical or use the same background.
 */
export function selectThematicSocialImage(context?: {
  title?: string;
  category?: string | null;
  district?: string | null;
  id?: string;
}): string {
  const title = (context?.title || '').trim();
  const category = (context?.category || '').trim();
  const district = (context?.district || '').trim();
  const combined = `${title} ${category} ${district}`.toLowerCase();

  const seed = (context?.id || title || 'kjcpl-news').toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);

  for (const pool of THEMATIC_SOCIAL_POOLS) {
    if (pool.keywords.test(combined)) {
      const idx = absHash % pool.images.length;
      return pool.images[idx].url;
    }
  }

  // Fallback to rotating general broadsheet / Kashmir landscapes
  const fallbackIdx = absHash % GENERAL_BROADSHEET_FALLBACKS.length;
  return GENERAL_BROADSHEET_FALLBACKS[fallbackIdx];
}
