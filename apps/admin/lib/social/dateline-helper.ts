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
  const districtUpper = rawDistrict ? rawDistrict.toUpperCase() : 'KASHMIR';

  return {
    scope: 'Local',
    dateline: rawDistrict
      ? `📍 ${districtUpper} — KJCPL Ground Desk`
      : '📍 KASHMIR — KJCPL Newsroom',
    cardDistrict: districtUpper,
    cardTagline: 'JAMMU & KASHMIR BROADSHEET',
    hashtags: resolveScopeHashtags(article.category, article.title, article.customHashtags),
  };
}
