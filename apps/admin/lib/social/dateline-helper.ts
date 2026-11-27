import {
  DEFAULT_LOCAL_HASHTAGS,
  DEFAULT_NATIONAL_HASHTAGS,
  DEFAULT_INTERNATIONAL_HASHTAGS,
  resolveScopeHashtags,
} from './constants';

export type EditorialScope = 'International' | 'National' | 'Local';

export interface EditorialScopeAndDateline {
  scope: EditorialScope;
  dateline: string;
  cardDistrict: string;
  cardTagline: string;
  hashtags: string;
}

/**
 * Regex to detect and strip leading datelines from legacy draft bodies
 * (e.g. "CHENAB VALLEY — ", "SRINAGAR — ", "📍 CHENAB VALLEY — ")
 */
export const LEADING_DATELINE_REGEX =
  /^["'“‘\s]*(?:📍\s*)?(?:SRINAGAR|JAMMU|KASHMIR|CHENAB VALLEY|DODA|KISHTWAR|BHADERWAH|RAMBAN|BANIHAL|POONCH|RAJOURI|NEW DELHI|GLOBAL DESK|WASHINGTON|LONDON|MOSCOW|BEIJING|JERUSALEM|TEL AVIV|GAZA|HYDERABAD|MUMBAI|CHENNAI|AMARAVATI|PANAJI|BENGALURU)\s*(?:—|–|-|:)\s*(?:[A-Za-z]+,?\s+[A-Za-z]{3}\s+\d{1,2}:?\s*)?/i;

export interface DetectedDistrictInfo {
  district: string;
  badge: string;
  dateline: string;
  tagline: string;
}

/**
 * Intelligent detector for J&K district and regional bureaus.
 * Accurately extracts district context from title, content, and tags when district metadata is missing.
 */
export function detectJkDistrictContext(text: string): DetectedDistrictInfo | null {
  const lower = text.toLowerCase();

  // 1. Chenab Valley
  if (/\b(doda|bhaderwah|gandoh|bhalessa|thathri|assar|marmat|chiralla|neeru|jai valley|padri|pul doda|premnagar|kastigarh|kahara|bhalla|khellani|gundna|malhori)\b/i.test(lower)) {
    return {
      district: 'Doda',
      badge: 'DODA',
      dateline: '📍 DODA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(kishtwar|marwah|warwan|dachhan|paddar|padder|chattran|chowgan|sinthan)\b/i.test(lower)) {
    return {
      district: 'Kishtwar',
      badge: 'KISHTWAR',
      dateline: '📍 KISHTWAR — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(ramban|banihal|batote|gool|ramsu|chanderkote)\b/i.test(lower)) {
    return {
      district: 'Ramban',
      badge: 'RAMBAN',
      dateline: '📍 RAMBAN — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(chenab valley)\b/i.test(lower)) {
    return {
      district: 'Chenab Valley',
      badge: 'CHENAB VALLEY',
      dateline: '📍 CHENAB VALLEY — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }

  // 2. Pir Panjal
  if (/\b(poonch|surankote|mendhar|mandi|loran|haveli|mughal road)\b/i.test(lower)) {
    return {
      district: 'Poonch',
      badge: 'POONCH',
      dateline: '📍 POONCH — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(rajouri|nowshera|sunderbani|thanamandi|kalakote|budhal|darhal|pir panjal)\b/i.test(lower)) {
    return {
      district: 'Rajouri',
      badge: 'RAJOURI',
      dateline: '📍 RAJOURI — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }

  // 3. Jammu Region
  if (/\b(jammu|bahu fort|tawi|akhnoor|r\.?\s*s\.?\s*pura|nagrota)\b/i.test(lower)) {
    return {
      district: 'Jammu',
      badge: 'JAMMU',
      dateline: '📍 JAMMU — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(reasi|katra|vaishno devi|salal|mahore|arnas|chenab rail bridge)\b/i.test(lower)) {
    return {
      district: 'Reasi',
      badge: 'REASI',
      dateline: '📍 REASI — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(kathua|billawar|basohli|hiranagar|bani)\b/i.test(lower)) {
    return {
      district: 'Kathua',
      badge: 'KATHUA',
      dateline: '📍 KATHUA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(samba|vijaypur)\b/i.test(lower)) {
    return {
      district: 'Samba',
      badge: 'SAMBA',
      dateline: '📍 SAMBA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(udhampur|chenani|ramnagar)\b/i.test(lower)) {
    return {
      district: 'Udhampur',
      badge: 'UDHAMPUR',
      dateline: '📍 UDHAMPUR — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }

  // 4. Kashmir Valley
  if (/\b(srinagar|dal lake|lal chowk|downtown|hazratbal|zabarwan)\b/i.test(lower)) {
    return {
      district: 'Srinagar',
      badge: 'SRINAGAR',
      dateline: '📍 SRINAGAR — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(anantnag|pahalgam|bijbehara|kokernag|verinag|qazigund)\b/i.test(lower)) {
    return {
      district: 'Anantnag',
      badge: 'ANANTNAG',
      dateline: '📍 ANANTNAG — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(baramulla|sopore|gulmarg|uri|tangmarg|pattan)\b/i.test(lower)) {
    return {
      district: 'Baramulla',
      badge: 'BARAMULLA',
      dateline: '📍 BARAMULLA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(kupwara|handwara|karnah|lolab|tangdar)\b/i.test(lower)) {
    return {
      district: 'Kupwara',
      badge: 'KUPWARA',
      dateline: '📍 KUPWARA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(pulwama|pampore|tral|awantipora)\b/i.test(lower)) {
    return {
      district: 'Pulwama',
      badge: 'PULWAMA',
      dateline: '📍 PULWAMA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(kulgam|d\.?h\.?\s*pora|yaripora)\b/i.test(lower)) {
    return {
      district: 'Kulgam',
      badge: 'KULGAM',
      dateline: '📍 KULGAM — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(shopian|keller|zainapora)\b/i.test(lower)) {
    return {
      district: 'Shopian',
      badge: 'SHOPIAN',
      dateline: '📍 SHOPIAN — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(budgam|beerwah|chadoora|magam|charar-i-sharief)\b/i.test(lower)) {
    return {
      district: 'Budgam',
      badge: 'BUDGAM',
      dateline: '📍 BUDGAM — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(ganderbal|kangan|sonamarg|manasbal)\b/i.test(lower)) {
    return {
      district: 'Ganderbal',
      badge: 'GANDERBAL',
      dateline: '📍 GANDERBAL — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }
  if (/\b(bandipora|gurez|sumbal|sonawari|wular)\b/i.test(lower)) {
    return {
      district: 'Bandipora',
      badge: 'BANDIPORA',
      dateline: '📍 BANDIPORA — KJCPL Ground Desk',
      tagline: 'JAMMU & KASHMIR BROADSHEET',
    };
  }

  // 5. Ladakh
  if (/\b(leh|kargil|ladakh|zanskar|drass|nubra|changthang)\b/i.test(lower)) {
    const isKargil = /\b(kargil|drass|zanskar)\b/i.test(lower);
    return {
      district: isKargil ? 'Kargil' : 'Leh',
      badge: isKargil ? 'KARGIL' : 'LEH',
      dateline: isKargil ? '📍 KARGIL — KJCPL Ground Desk' : '📍 LEH — KJCPL Ground Desk',
      tagline: 'LADAKH WIRE',
    };
  }

  return null;
}

/**
 * Resolves contextually logical editorial scope, dateline, card labels, and hashtags.
 * Prevents National or International news from ever carrying Chenab Valley, Srinagar, or J&K datelines.
 */
export function resolveEditorialScopeAndDateline(article: {
  title?: string | null;
  category?: string | null;
  district?: string | null;
  content?: string | null;
  customHashtags?: string | null;
}): EditorialScopeAndDateline {
  const cat = (article.category || '').toLowerCase().trim();
  const title = (article.title || '').trim();
  const lowerTitle = title.toLowerCase();
  const content = (article.content || '').slice(0, 500).toLowerCase();

  // 1. Check for International scope
  const isInternational =
    cat === 'international' ||
    cat.includes('international') ||
    cat.includes('world') ||
    cat.includes('global') ||
    lowerTitle.startsWith('international report') ||
    lowerTitle.startsWith('world wire') ||
    lowerTitle.startsWith('global dispatch') ||
    /\b(israel|gaza|palestine|hamas|white house|pentagon|united nations|un security council|biden|trump|putin|zelenskyy|kyiv|moscow|tehran|beijing|taiwan|bangladesh|nepal|sri lanka|islamabad|middle east)\b/i.test(lowerTitle);

  if (isInternational) {
    // City-specific international dateline check
    let cityDateline = 'GLOBAL WIRE';
    if (/\b(jerusalem|tel aviv|israel|gaza)\b/i.test(lowerTitle)) cityDateline = 'JERUSALEM';
    else if (/\b(washington|white house|pentagon|us|usa)\b/i.test(lowerTitle)) cityDateline = 'WASHINGTON';
    else if (/\b(london|britain|uk)\b/i.test(lowerTitle)) cityDateline = 'LONDON';
    else if (/\b(moscow|russia)\b/i.test(lowerTitle)) cityDateline = 'MOSCOW';
    else if (/\b(kyiv|ukraine)\b/i.test(lowerTitle)) cityDateline = 'KYIV';
    else if (/\b(tehran|iran)\b/i.test(lowerTitle)) cityDateline = 'TEHRAN';
    else if (/\b(beijing|china)\b/i.test(lowerTitle)) cityDateline = 'BEIJING';

    return {
      scope: 'International',
      dateline: `📍 ${cityDateline} — KJCPL World Desk`,
      cardDistrict: cityDateline === 'GLOBAL WIRE' ? 'GLOBAL DESK' : cityDateline,
      cardTagline: 'GLOBAL NEWS WIRE',
      hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
    };
  }

  // 2. Check for National scope
  const isNational =
    cat === 'national' ||
    cat.includes('national') ||
    lowerTitle.startsWith('national report') ||
    lowerTitle.startsWith('national wire') ||
    lowerTitle.startsWith('delhi dispatch') ||
    /\b(union cabinet|parliament|lok sabha|rajya sabha|supreme court of india|election commission of india|pmo|prime minister modi|rahul gandhi|new delhi|central government)\b/i.test(lowerTitle) ||
    /\b(bengaluru|karnataka|chennai|tamil nadu|mumbai|maharashtra|hyderabad|telangana|kolkata|west bengal|patna|bihar|lucknow|uttar pradesh|chandigarh|punjab|haryana|goa|kerala|assam)\b/i.test(lowerTitle);

  if (isNational) {
    let cityDateline = 'NEW DELHI';
    if (/\b(mumbai|maharashtra)\b/i.test(lowerTitle)) cityDateline = 'MUMBAI';
    else if (/\b(bengaluru|karnataka)\b/i.test(lowerTitle)) cityDateline = 'BENGALURU';
    else if (/\b(chennai|tamil nadu)\b/i.test(lowerTitle)) cityDateline = 'CHENNAI';
    else if (/\b(hyderabad|telangana)\b/i.test(lowerTitle)) cityDateline = 'HYDERABAD';
    else if (/\b(kolkata|west bengal)\b/i.test(lowerTitle)) cityDateline = 'KOLKATA';
    else if (/\b(goa|panaji)\b/i.test(lowerTitle)) cityDateline = 'GOA';

    return {
      scope: 'National',
      dateline: `📍 ${cityDateline} — KJCPL National Bureau`,
      cardDistrict: cityDateline === 'NEW DELHI' ? 'NATIONAL WIRE' : cityDateline,
      cardTagline: 'NATIONAL NEWS WIRE',
      hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
    };
  }

  // 3. Check for Business / Economy scope
  if (cat === 'business' || cat === 'economy' || cat.includes('economy')) {
    return {
      scope: 'National',
      dateline: '📍 BUSINESS DESK — KJCPL Markets Wire',
      cardDistrict: 'MARKETS WIRE',
      cardTagline: 'ECONOMY & MARKETS WIRE',
      hashtags: '#BusinessNews #Economy #Markets #India #KJCPL',
    };
  }

  // 4. Check for Sports scope
  if (cat === 'sports' || cat.includes('sports')) {
    return {
      scope: 'National',
      dateline: '📍 SPORTS DESK — KJCPL Sports Wire',
      cardDistrict: 'SPORTS WIRE',
      cardTagline: 'SPORTS & ATHLETICS WIRE',
      hashtags: '#SportsNews #Cricket #Sports #KJCPL',
    };
  }

  // 5. Local / Regional J&K scope
  const rawDistrict = (article.district || '').trim();
  // First, check title context directly (prevents stale rawDistrict from mislabeling Doda/Chenab news as Kashmir or vice versa)
  const detectedFromTitle = detectJkDistrictContext(title);
  if (detectedFromTitle) {
    return {
      scope: 'Local',
      dateline: detectedFromTitle.dateline,
      cardDistrict: detectedFromTitle.badge,
      cardTagline: detectedFromTitle.tagline,
      hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
    };
  }

  const detected = detectJkDistrictContext(`${title} ${rawDistrict} ${content}`);
  if (detected) {
    return {
      scope: 'Local',
      dateline: detected.dateline,
      cardDistrict: detected.badge,
      cardTagline: detected.tagline,
      hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
    };
  }

  // State-Level Administration (Civil Secretariat, JKAS, Raj Bhawan, GAD, Finance Dept)
  const isStateAdmin = /\b(civil secretariat|secretariat|jkas|ias|ips|lieutenant governor|lg office|raj bhawan|chief secretary|gad|general administration department|finance department|high court of j&k)\b/i.test(
    `${title} ${content}`
  );

  if (isStateAdmin) {
    return {
      scope: 'Local',
      dateline: '📍 SRINAGAR / JAMMU — KJCPL State Desk',
      cardDistrict: 'JAMMU & KASHMIR',
      cardTagline: 'CIVIL SECRETARIAT DISPATCH',
      hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
    };
  }

  const districtUpper = rawDistrict ? rawDistrict.toUpperCase() : 'JAMMU & KASHMIR';

  return {
    scope: 'Local',
    dateline: rawDistrict
      ? `📍 ${districtUpper} — KJCPL Ground Desk`
      : '📍 J&K — KJCPL Newsroom',
    cardDistrict: districtUpper,
    cardTagline: 'JAMMU & KASHMIR BROADSHEET',
    hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
  };
}
