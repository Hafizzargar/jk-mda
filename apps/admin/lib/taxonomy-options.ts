import type { SupabaseClient } from '@supabase/supabase-js';

export interface CategoryOption {
  value: string;
  label: string;
  description: string;
}

export const PRIMARY_CATEGORY_OPTIONS: CategoryOption[] = [
  {
    value: 'Local News',
    label: 'Local News — Jammu & Kashmir Daily Dispatches',
    description: 'Day-1 Jammu & Kashmir news (automatically moves to sub-categories after 24 hours)',
  },
  {
    value: 'Leh News',
    label: 'Leh News — Leh, Kargil & Ladakh Dispatches',
    description: 'Regional news and ground reporting across Leh, Kargil, and Ladakh',
  },
  {
    value: 'National',
    label: 'National — Union Affairs & Pan-India Policy',
    description: 'National governance, union ministry directives, Supreme Court rulings, and national security',
  },
  {
    value: 'International',
    label: 'International — Global & Diaspora Relations',
    description: 'Global developments, diaspora connections, trade diplomacy, and cross-border relations',
  },
];

export const SUB_CATEGORY_OPTIONS: CategoryOption[] = [
  { value: 'Problems', label: 'Problems — Civic Issues & Breakdowns', description: 'Road/water/power breakdowns, civic grievances, and infrastructure issues' },
  { value: 'Politics', label: 'Politics — Governance & Assemblies', description: 'Elections, legislative deliberations, administrative policy, and public affairs' },
  { value: 'Economy', label: 'Economy — Agriculture, Trade & Industry', description: 'Apple harvests, saffron, horticulture, trade corridors, and tourism' },
  { value: 'Culture', label: 'Culture — Heritage, Arts & Traditions', description: 'Oral histories, crafts, architecture, and festivals of Jammu and Kashmir' },
  { value: 'Education', label: 'Education — Universities & Schools', description: 'Colleges, research patents, literacy, and student affairs' },
  { value: 'Investigation', label: 'Investigation — In-Depth & Accountability', description: 'Investigative reporting, policy audits, and public funds inquiries' },
  { value: 'Opinion', label: 'Opinion — Columns & Editorials', description: 'Guest essays, expert analysis, and editorial board stances' },
  { value: 'General', label: 'General — Regional News Bulletins', description: 'General interest dispatches and public announcements' },
  { value: 'Science & Technology', label: 'Science & Technology — Innovation & Digital', description: 'Science, technology, AI, computing, space, and research developments' },
];

export function formatPrimaryCategoryOptions(): DynamicCategoryItem[] {
  return PRIMARY_CATEGORY_OPTIONS.map((c) => ({
    value: c.value,
    label: c.label,
    slug: getCategorySlug(c.value),
    description: c.description,
    is_active: true,
  }));
}

export function classifyLocalSubCategory(title: string = '', content?: string | null): string {
  const text = `${title} ${content || ''}`.toLowerCase();

  if (/\b(scam|vigilance|cbi|acb|nia|probe|inquiry|raid|raids|seized|narcotics|smuggling|arrest|arrested|fir|corruption|embezzlement|audit)\b/i.test(text)) {
    return 'Investigation';
  }
  if (/\b(water supply|power outage|load shedding|blackout|pdd|jal shakti|pothole|broken road|drainage|grievance|shortage|protest|dharna|landslide|flood|accident|mishap|collapsed|blocked)\b/i.test(text)) {
    return 'Problems';
  }
  if (/\b(school|schools|college|colleges|university|universities|exam|exams|jkbose|jkpsc|jkssb|student|students|teacher|teachers|scholarship|syllabus|admission|campus)\b/i.test(text)) {
    return 'Education';
  }
  if (/\b(ai|artificial intelligence|cyber|digital|5g|internet|telecom|solar|satellite|research|innovation|software|tech|technology|science|scientific|isro)\b/i.test(text)) {
    return 'Science & Technology';
  }
  if (/\b(election|elections|mla|mp|assembly|cabinet|minister|chief minister|lieutenant governor|lg |party|bjp|nc|pdp|congress|parliament|ordinance|circular|secretariat|governance|policy)\b/i.test(text)) {
    return 'Politics';
  }
  if (/\b(economy|economic|budget|trade|market|markets|apple|saffron|horticulture|agriculture|farmer|tourism|tourist|industry|gst|bank|credit|employment|job|jobs|crore|rupees)\b/i.test(text)) {
    return 'Economy';
  }
  if (/\b(culture|cultural|heritage|festival|festivals|art|arts|craft|crafts|shrine|temple|mosque|sufi|music|poetry|museum|tradition|traditional)\b/i.test(text)) {
    return 'Culture';
  }
  if (/\b(opinion|editorial|column|commentary|perspective|analysis)\b/i.test(text)) {
    return 'Opinion';
  }
  return 'General';
}

export const CATEGORY_OPTIONS: CategoryOption[] = [
  { value: 'Local News', label: 'Local News — J&K Daily Ground Dispatches & Regional Events', description: 'Daily district news, local developments, community bulletins, and grassroots reporting across J&K' },
  { value: 'Problems', label: 'Problems • Civic Issues — In-Depth Grievances, Public Breakdown & Infrastructure', description: 'In-depth citizen issues, road/water/power breakdowns, hospital shortages, and ground grievances raised on J&K issues' },
  { value: 'National', label: 'National — Union Affairs & Pan-India Policy', description: 'National governance, union ministry directives, Supreme Court rulings, and national security' },
  { value: 'International', label: 'International — Global & Diaspora Relations', description: 'Global developments, diaspora connections, trade diplomacy, and cross-border relations' },
  { value: 'Investigation', label: 'Investigation — In-Depth & Accountability', description: 'Investigative reporting, policy audits, and environmental/public funds investigations' },
  { value: 'Politics', label: 'Politics — Governance & Assemblies', description: 'Elections, legislative deliberations, administrative policy, and public affairs' },
  { value: 'Economy', label: 'Economy — Agriculture, Trade & Industry', description: 'Apple harvests, saffron, horticulture, trade corridors, and tourism' },
  { value: 'Science & Technology', label: 'Science & Technology — Innovation & Digital', description: 'Science, technology, AI, computing, space, and research developments' },
  { value: 'Culture', label: 'Culture — Heritage, Arts & Traditions', description: 'Oral histories, crafts, architecture, and festivals of Jammu and Kashmir' },
  { value: 'Sports', label: 'Sports — Athletics & Youth Affairs', description: 'Tournaments, mountain marathons, cricket, and youth sports' },
  { value: 'Education', label: 'Education — Universities & Schools', description: 'Colleges, research patents, literacy, and student affairs' },
  { value: 'Opinion', label: 'Opinion — Columns & Editorials', description: 'Guest essays, expert analysis, and editorial board stances' },
  { value: 'General', label: 'General — Regional News Bulletins', description: 'General interest dispatches and public announcements' },
];

export const NEWS_SCOPES = [
  { value: 'Local News (J&K)', label: '🏔️ Local News (Jammu & Kashmir)', description: 'Grassroots reporting, district news, UT governance, and valley reporting' },
  { value: 'National', label: '🇮🇳 National News (India)', description: 'Union policy, Parliament, Supreme Court, national economy, and pan-India affairs' },
  { value: 'International', label: '🌍 International News (World)', description: 'Global developments, multilateral diplomacy, foreign affairs, and world reports' },
] as const;

export type NewsScopeValue = (typeof NEWS_SCOPES)[number]['value'];

export const NEWS_TOPICS = [
  { value: 'National', label: '🇮🇳 National — Union Affairs & Pan-India Policy' },
  { value: 'International', label: '🌍 International — Global & Diaspora Relations' },
  { value: 'Local News', label: '🏔️ Local News — J&K Daily Ground Dispatches' },
  { value: 'Politics', label: 'Politics — Governance & Assemblies' },
  { value: 'Economy', label: 'Economy — Business, Markets & Trade' },
  { value: 'Science & Technology', label: 'Science & Technology — Innovation & Digital' },
  { value: 'Sports', label: 'Sports — Athletics & Youth Affairs' },
  { value: 'Education', label: 'Education — Schools & Academia' },
  { value: 'Culture', label: 'Culture — Heritage, Arts & Traditions' },
  { value: 'Problems', label: '⚠️ Problems • Civic Issues — Grievances & Infrastructure Breakdowns' },
  { value: 'Investigation', label: 'Investigation — Accountability & In-Depth' },
  { value: 'Opinion', label: 'Opinion — Columns & Perspectives' },
  { value: 'General', label: 'General — News Bulletins & Breaking' },
] as const;

export type NewsTopicValue = (typeof NEWS_TOPICS)[number]['value'];

export interface DynamicCategoryItem {
  id?: string;
  value: string;
  label: string;
  slug: string;
  description: string;
  is_active: boolean;
}

export function getCategorySlug(category?: string | null): string {
  if (!category) return 'news';
  const norm = category.toLowerCase().trim();
  if (norm === 'science & technology' || norm === 'science & tech' || norm === 'science and technology' || norm === 'science-technology') {
    return 'science';
  }
  if (norm === 'local news' || norm === 'local-news') {
    return 'local';
  }
  if (norm === 'leh news' || norm === 'leh-news' || norm === 'leh') {
    return 'leh-news';
  }
  if (
    norm === 'problems' ||
    norm === 'problem' ||
    norm === 'problems & grievances' ||
    norm === 'problems and grievances' ||
    norm === 'problems • civic issues' ||
    norm === 'problems & civic issues' ||
    norm === 'civic issues' ||
    norm === 'civic'
  ) {
    return 'problems';
  }
  const clean = category
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'news';
}

export function formatCategoryOptions(
  dbCategories: Array<{ id?: string; name_en?: string; slug?: string; description?: string; is_active?: boolean }>
): DynamicCategoryItem[] {
  if (!dbCategories || dbCategories.length === 0) {
    return CATEGORY_OPTIONS.map((c) => ({
      value: c.value,
      label: c.label,
      slug: c.value.toLowerCase().replace(/\s+/g, '-'),
      description: c.description,
      is_active: true,
    }));
  }

  const mapped: DynamicCategoryItem[] = dbCategories.map((c) => {
    const name = (c.name_en || c.slug || 'General').trim();
    const existing = CATEGORY_OPTIONS.find(
      (o) =>
        o.value.toLowerCase() === (c.slug || '').toLowerCase() ||
        o.value.toLowerCase() === name.toLowerCase() ||
        (c.slug === 'local' && (o.value.toLowerCase() === 'local news' || o.value.toLowerCase() === 'local')) ||
        (c.slug === 'problems' && (o.value.toLowerCase() === 'problems' || o.value.toLowerCase().includes('civic')))
    );
    return {
      id: c.id,
      value: existing ? existing.value : name,
      label: existing ? existing.label : `${name} — News Desk`,
      slug: (c.slug || name).toLowerCase().trim(),
      description: c.description || (existing ? existing.description : `${name} reporting and ground coverage`),
      is_active: c.is_active ?? true,
    };
  });

  // Ensure mandatory editorial desks (especially Problems • Civic Issues) are ALWAYS present
  for (const canonical of CATEGORY_OPTIONS) {
    const normCanonical = canonical.value.toLowerCase();
    const exists = mapped.some(
      (m) =>
        m.value.toLowerCase() === normCanonical ||
        m.slug.toLowerCase() === normCanonical ||
        (normCanonical === 'local news' && (m.slug === 'local' || m.value.toLowerCase() === 'local')) ||
        (normCanonical === 'problems' && (m.slug === 'problems' || m.value.toLowerCase() === 'problems' || m.value.toLowerCase().includes('civic')))
    );
    if (!exists) {
      const canonicalItem: DynamicCategoryItem = {
        value: canonical.value,
        label: canonical.label,
        slug: canonical.value.toLowerCase().replace(/\s+/g, '-'),
        description: canonical.description,
        is_active: true,
      };
      if (normCanonical === 'problems') {
        // Place Problems right after Local News for maximum prominence
        const localIdx = mapped.findIndex(
          (m) => m.slug === 'local' || m.value.toLowerCase() === 'local news' || m.value.toLowerCase() === 'local'
        );
        if (localIdx >= 0) {
          mapped.splice(localIdx + 1, 0, canonicalItem);
        } else {
          mapped.unshift(canonicalItem);
        }
      } else {
        mapped.push(canonicalItem);
      }
    }
  }

  return mapped;
}

export async function fetchDynamicCategories(
  supabase: SupabaseClient,
  includeInactive = false
): Promise<DynamicCategoryItem[]> {
  try {
    let query = supabase
      .from('categories')
      .select('id, slug, name_en, description, is_active, display_order')
      .order('display_order', { ascending: true });

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error || !data || data.length === 0) {
      return formatCategoryOptions([]);
    }

    return formatCategoryOptions(data);
  } catch (err) {
    console.error('Failed to fetch dynamic categories, falling back to canonical:', err);
    return formatCategoryOptions([]);
  }
}

export interface DistrictItem {
  slug: string;
  name: string;
}

export interface DistrictGroup {
  region: string;
  districts: DistrictItem[];
}

export const DISTRICT_GROUPS: DistrictGroup[] = [
  {
    region: 'Kashmir Valley',
    districts: [
      { slug: 'srinagar', name: 'Srinagar' },
      { slug: 'anantnag', name: 'Anantnag' },
      { slug: 'baramulla', name: 'Baramulla' },
      { slug: 'budgam', name: 'Budgam' },
      { slug: 'bandipora', name: 'Bandipora' },
      { slug: 'ganderbal', name: 'Ganderbal' },
      { slug: 'kulgam', name: 'Kulgam' },
      { slug: 'kupwara', name: 'Kupwara' },
      { slug: 'pulwama', name: 'Pulwama' },
      { slug: 'shopian', name: 'Shopian' },
    ],
  },
  {
    region: 'Jammu Plains',
    districts: [
      { slug: 'jammu', name: 'Jammu' },
      { slug: 'kathua', name: 'Kathua' },
      { slug: 'reasi', name: 'Reasi' },
      { slug: 'samba', name: 'Samba' },
      { slug: 'udhampur', name: 'Udhampur' },
    ],
  },
  {
    region: 'Chenab Valley',
    districts: [
      { slug: 'doda', name: 'Doda' },
      { slug: 'kishtwar', name: 'Kishtwar' },
      { slug: 'ramban', name: 'Ramban' },
    ],
  },
  {
    region: 'Pir Panjal Range',
    districts: [
      { slug: 'rajouri', name: 'Rajouri' },
      { slug: 'poonch', name: 'Poonch' },
    ],
  },
  {
    region: 'Leh & Ladakh',
    districts: [
      { slug: 'leh', name: 'Leh' },
      { slug: 'kargil', name: 'Kargil' },
    ],
  },
];

export const IMAGE_PRESETS = [
  { label: 'Srinagar Riverfront', url: 'https://images.unsplash.com/photo-1595815771614-ade9d652a65d?auto=format&fit=crop&w=1200&q=80' },
  { label: 'Highway & Roads', url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80' },
  { label: 'Valley Landscape', url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80' },
  { label: 'Civic Investigation', url: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1200&q=80' },
];

/**
 * Normalizes any category string (including YouTube channel presets or legacy strings)
 * into a canonical category from the official KJIN database taxonomy.
 */
export type GeographicalNewsScope = 'Local News' | 'National' | 'International';

export interface ScopeClassificationResult {
  scope: GeographicalNewsScope;
  category: 'Local News' | 'Leh News' | 'Problems' | 'National' | 'International';
  district: string | null;
  dateline: string;
  matchedReason: string;
}

/**
 * 3-Tier Geographic Scope Classifier:
 * - Local News: Srinagar, Kashmir, Jammu, Doda, Kishtwar, Bhaderwah, Ramban, Anantnag, Baramulla, and all J&K districts & civic problems.
 * - National News: Rest of India (outside J&K) such as Delhi, Tamil Nadu, Mumbai, Punjab, Kerala, Parliament, Supreme Court.
 * - International News: Outside India (US, Russia, Ukraine, Middle East, Gaza, China, Pakistan, Europe, etc.).
 */
export function classifyNewsGeographicalScope(
  title: string = '',
  content: string = '',
  sourceName: string = '',
  hintCategory?: string | null,
  sourceUrl?: string | null
): ScopeClassificationResult {
  // Strip any hallucinated or legacy leading datelines from content before classification
  // so an erroneously prepended "CHENAB VALLEY — " or "SRINAGAR — " does not trick the classifier on a National or International story
  const cleanedContent = (content || '')
    .replace(/^["'“‘\s]*(?:SRINAGAR|JAMMU|KASHMIR|CHENAB VALLEY|DODA|KISHTWAR|BHADERWAH|RAMBAN|BANIHAL|POONCH|RAJOURI|NEW DELHI|GLOBAL DESK|HYDERABAD|MUMBAI|CHENNAI|AMARAVATI|PANAJI)\s*(?:—|–|-|:)\s*(?:[A-Za-z]+,?\s+[A-Za-z]{3}\s+\d{1,2}:?\s*)?/i, '')
    .trim();

  // Crucial: Location matching MUST inspect only the actual story title and story content!
  // Including sourceName (e.g. "Chenab Valley Ground Wire") was incorrectly forcing National/International wire stories (Goa, Parliament, Israel) into Doda!
  const storyText = `${title} ${cleanedContent}`.toLowerCase();
  const lowerTitle = title.toLowerCase();
  const lowerHint = (hintCategory || '').toLowerCase();

  // 1. Check for Civic / Problem keywords in J&K context
  const isCivicProblem =
    lowerHint.includes('problem') ||
    storyText.includes('water supply') ||
    storyText.includes('power outage') ||
    storyText.includes('load shedding') ||
    storyText.includes('pdd') ||
    storyText.includes('jal shakti') ||
    storyText.includes('broken road') ||
    storyText.includes('pothole') ||
    storyText.includes('hospital shortage') ||
    storyText.includes('drainage') ||
    storyText.includes('grievance');

  // Check if title specifically focuses on a J&K location
  const hasJkTitle =
    lowerTitle.includes('srinagar') ||
    lowerTitle.includes('kashmir') ||
    lowerTitle.includes('doda') ||
    lowerTitle.includes('kishtwar') ||
    lowerTitle.includes('bhaderwah') ||
    lowerTitle.includes('ramban') ||
    lowerTitle.includes('banihal') ||
    lowerTitle.includes('jammu') ||
    lowerTitle.includes('kathua') ||
    lowerTitle.includes('rajouri') ||
    lowerTitle.includes('poonch') ||
    lowerTitle.includes('udhampur') ||
    lowerTitle.includes('anantnag') ||
    lowerTitle.includes('baramulla') ||
    lowerTitle.includes('pulwama') ||
    lowerTitle.includes('kupwara') ||
    lowerTitle.includes('leh') ||
    lowerTitle.includes('kargil') ||
    lowerTitle.includes('ladakh') ||
    lowerTitle.includes('j&k');

  // 2. Comprehensive Jammu & Kashmir & Ladakh location matchers
  const jkKeywords: { term: string; district: string; dateline: string }[] = [
    // Chenab Valley
    { term: 'doda', district: 'doda', dateline: 'DODA —' },
    { term: 'kishtwar', district: 'kishtwar', dateline: 'KISHTWAR —' },
    { term: 'kistwar', district: 'kishtwar', dateline: 'KISHTWAR —' },
    { term: 'bhaderwah', district: 'doda', dateline: 'BHADERWAH —' },
    { term: 'bhadarwah', district: 'doda', dateline: 'BHADERWAH —' },
    { term: 'bhadwerah', district: 'doda', dateline: 'BHADERWAH —' },
    { term: 'ramban', district: 'ramban', dateline: 'RAMBAN —' },
    { term: 'banihal', district: 'ramban', dateline: 'BANIHAL —' },
    { term: 'batote', district: 'ramban', dateline: 'BATOTE —' },
    { term: 'thathri', district: 'doda', dateline: 'THATHRI —' },
    { term: 'gandoh', district: 'doda', dateline: 'GANDOH —' },
    { term: 'padder', district: 'kishtwar', dateline: 'PADDER —' },
    { term: 'sinthan', district: 'kishtwar', dateline: 'SINTHAN TOP —' },
    { term: 'chenab valley', district: 'doda', dateline: 'CHENAB VALLEY —' },

    // Kashmir Valley
    { term: 'srinagar', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'anantnag', district: 'anantnag', dateline: 'ANANTNAG —' },
    { term: 'baramulla', district: 'baramulla', dateline: 'BARAMULLA —' },
    { term: 'budgam', district: 'budgam', dateline: 'BUDGAM —' },
    { term: 'pulwama', district: 'pulwama', dateline: 'PULWAMA —' },
    { term: 'kupwara', district: 'kupwara', dateline: 'KUPWARA —' },
    { term: 'shopian', district: 'shopian', dateline: 'SHOPIAN —' },
    { term: 'ganderbal', district: 'ganderbal', dateline: 'GANDERBAL —' },
    { term: 'bandipora', district: 'bandipora', dateline: 'BANDIPORA —' },
    { term: 'kulgam', district: 'kulgam', dateline: 'KULGAM —' },
    { term: 'pampore', district: 'pulwama', dateline: 'PAMPORE —' },
    { term: 'gulmarg', district: 'baramulla', dateline: 'GULMARG —' },
    { term: 'pahalgam', district: 'anantnag', dateline: 'PAHALGAM —' },
    { term: 'sopore', district: 'baramulla', dateline: 'SOPORE —' },
    { term: 'sonamarg', district: 'ganderbal', dateline: 'SONAMARG —' },
    { term: 'dal lake', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'lal chowk', district: 'srinagar', dateline: 'SRINAGAR —' },

    // Jammu Division
    { term: 'jammu', district: 'jammu', dateline: 'JAMMU —' },
    { term: 'udhampur', district: 'udhampur', dateline: 'UDHAMPUR —' },
    { term: 'kathua', district: 'kathua', dateline: 'KATHUA —' },
    { term: 'rajouri', district: 'rajouri', dateline: 'RAJOURI —' },
    { term: 'poonch', district: 'poonch', dateline: 'POONCH —' },
    { term: 'reasi', district: 'reasi', dateline: 'REASI —' },
    { term: 'samba', district: 'samba', dateline: 'SAMBA —' },
    { term: 'katra', district: 'reasi', dateline: 'KATRA —' },
    { term: 'vaishno devi', district: 'reasi', dateline: 'KATRA —' },
    { term: 'akhnoor', district: 'jammu', dateline: 'AKHNOOR —' },

    // Ladakh
    { term: 'leh', district: 'leh', dateline: 'LEH —' },
    { term: 'kargil', district: 'kargil', dateline: 'KARGIL —' },
    { term: 'ladakh', district: 'leh', dateline: 'LEH —' },

    // Broad J&K Identifiers
    { term: 'kashmir', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'j&k', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'jammu and kashmir', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'jammu & kashmir', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'jk ut', district: 'srinagar', dateline: 'SRINAGAR —' },
    { term: 'j&k administration', district: 'srinagar', dateline: 'SRINAGAR —' },
  ];

  for (const item of jkKeywords) {
    const regex = new RegExp(`\\b${item.term.replace('&', '\\&')}\\b`, 'i');
    if (regex.test(storyText)) {
      const isLehRegion = item.district === 'leh' || item.district === 'kargil';
      return {
        scope: 'Local News',
        category: isLehRegion ? 'Leh News' : 'Local News',
        district: item.district,
        dateline: item.dateline,
        matchedReason: isLehRegion ? `Leh/Ladakh match: ${item.term}` : `J&K local match: ${item.term}`,
      };
    }
  }

  // 3. International (Outside India)
  const intlKeywords = [
    'russia', 'ukraine', 'israel', 'gaza', 'palestine', 'libya', 'syria', 'lebanon',
    'iran', 'iraq', 'yemen', 'china', 'beijing', 'taiwan', 'united states', 'usa',
    'us', 'u.s.', 'white house', 'pentagon', 'trump', 'biden', 'europe', 'nato', 'united kingdom',
    'britain', 'london', 'france', 'paris', 'germany', 'berlin', 'tokyo', 'japan',
    'korea', 'seoul', 'pyongyang', 'congo', 'africa', 'sudan', 'bangladesh', 'dhaka',
    'nepal', 'kathmandu', 'sri lanka', 'colombo', 'pakistan', 'islamabad', 'lahore',
    'afghanistan', 'kabul', 'middle east', 'united nations', 'un security council'
  ];

  const intlCityDatelines: { term: string; dateline: string }[] = [
    { term: 'washington', dateline: 'WASHINGTON —' },
    { term: 'united states', dateline: 'WASHINGTON —' },
    { term: 'usa', dateline: 'WASHINGTON —' },
    { term: 'white house', dateline: 'WASHINGTON —' },
    { term: 'london', dateline: 'LONDON —' },
    { term: 'united kingdom', dateline: 'LONDON —' },
    { term: 'britain', dateline: 'LONDON —' },
    { term: 'moscow', dateline: 'MOSCOW —' },
    { term: 'russia', dateline: 'MOSCOW —' },
    { term: 'kyiv', dateline: 'KYIV —' },
    { term: 'ukraine', dateline: 'KYIV —' },
    { term: 'tehran', dateline: 'TEHRAN —' },
    { term: 'iran', dateline: 'TEHRAN —' },
    { term: 'beijing', dateline: 'BEIJING —' },
    { term: 'china', dateline: 'BEIJING —' },
    { term: 'tokyo', dateline: 'TOKYO —' },
    { term: 'japan', dateline: 'TOKYO —' },
    { term: 'paris', dateline: 'PARIS —' },
    { term: 'france', dateline: 'PARIS —' },
    { term: 'berlin', dateline: 'BERLIN —' },
    { term: 'germany', dateline: 'BERLIN —' },
    { term: 'jerusalem', dateline: 'JERUSALEM —' },
    { term: 'tel aviv', dateline: 'TEL AVIV —' },
    { term: 'israel', dateline: 'JERUSALEM —' },
    { term: 'gaza', dateline: 'GAZA —' },
    { term: 'beirut', dateline: 'BEIRUT —' },
    { term: 'lebanon', dateline: 'BEIRUT —' },
    { term: 'damascus', dateline: 'DAMASCUS —' },
    { term: 'syria', dateline: 'DAMASCUS —' },
    { term: 'islamabad', dateline: 'ISLAMABAD —' },
    { term: 'pakistan', dateline: 'ISLAMABAD —' },
    { term: 'lahore', dateline: 'LAHORE —' },
    { term: 'dhaka', dateline: 'DHAKA —' },
    { term: 'bangladesh', dateline: 'DHAKA —' },
    { term: 'colombo', dateline: 'COLOMBO —' },
    { term: 'sri lanka', dateline: 'COLOMBO —' },
    { term: 'kathmandu', dateline: 'KATHMANDU —' },
    { term: 'nepal', dateline: 'KATHMANDU —' },
    { term: 'kabul', dateline: 'KABUL —' },
    { term: 'afghanistan', dateline: 'KABUL —' },
  ];

  const isIntlSource =
    sourceName.toLowerCase().includes('bbc') ||
    sourceName.toLowerCase().includes('al jazeera') ||
    sourceName.toLowerCase().includes('reuters') ||
    sourceName.toLowerCase().includes('global');

  // Check if Indian National political leaders or Parliament are prominent in title
  // (e.g. Rahul Gandhi commenting on foreign affairs is an Indian National controversy)
  const isIndianNationalPoliticalHeadline =
    lowerTitle.includes('rahul gandhi') ||
    lowerTitle.includes('parliament') ||
    lowerTitle.includes('lok sabha') ||
    lowerTitle.includes('rajya sabha') ||
    lowerTitle.includes('supreme court') ||
    lowerTitle.includes('opposition rift') ||
    lowerTitle.includes('iffi') ||
    lowerTitle.includes('goa');

  if (!isIndianNationalPoliticalHeadline) {
    for (const term of intlKeywords) {
      const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escapedTerm}\\b`, 'i');
      if (regex.test(storyText)) {
        return {
          scope: 'International',
          category: 'International',
          district: null,
          dateline: 'GLOBAL DESK —',
          matchedReason: `International entity: ${term}`,
        };
      }
    }

    if (isIntlSource || lowerHint === 'international') {
      return {
        scope: 'International',
        category: 'International',
        district: null,
        dateline: 'GLOBAL DESK —',
        matchedReason: `International source/hint`,
      };
    }
  }

  // 4. National News (India outside J&K) with specific state capital & regional city datelines
  const nationalCityDatelines: { term: string; dateline: string }[] = [
    { term: 'telangana', dateline: 'HYDERABAD —' },
    { term: 'hyderabad', dateline: 'HYDERABAD —' },
    { term: 'secunderabad', dateline: 'HYDERABAD —' },
    { term: 'brs', dateline: 'HYDERABAD —' },
    { term: 'andhra pradesh', dateline: 'AMARAVATI —' },
    { term: 'andhra', dateline: 'AMARAVATI —' },
    { term: 'amaravati', dateline: 'AMARAVATI —' },
    { term: 'vijayawada', dateline: 'VIJAYAWADA —' },
    { term: 'visakhapatnam', dateline: 'VISAKHAPATNAM —' },
    { term: 'vizag', dateline: 'VISAKHAPATNAM —' },
    { term: 'tirupati', dateline: 'TIRUPATI —' },
    { term: 'ttd', dateline: 'TIRUPATI —' },
    { term: 'ysrcp', dateline: 'AMARAVATI —' },
    { term: 'tamil nadu', dateline: 'CHENNAI —' },
    { term: 'chennai', dateline: 'CHENNAI —' },
    { term: 'karnataka', dateline: 'BENGALURU —' },
    { term: 'bengaluru', dateline: 'BENGALURU —' },
    { term: 'bangalore', dateline: 'BENGALURU —' },
    { term: 'indiranagar', dateline: 'BENGALURU —' },
    { term: 'koramangala', dateline: 'BENGALURU —' },
    { term: 'whitefield', dateline: 'BENGALURU —' },
    { term: 'jayanagar', dateline: 'BENGALURU —' },
    { term: 'bbmp', dateline: 'BENGALURU —' },
    { term: 'bda', dateline: 'BENGALURU —' },
    { term: 'kerala', dateline: 'THIRUVANANTHAPURAM —' },
    { term: 'thiruvananthapuram', dateline: 'THIRUVANANTHAPURAM —' },
    { term: 'kochi', dateline: 'KOCHI —' },
    { term: 'maharashtra', dateline: 'MUMBAI —' },
    { term: 'mumbai', dateline: 'MUMBAI —' },
    { term: 'pune', dateline: 'PUNE —' },
    { term: 'nagpur', dateline: 'NAGPUR —' },
    { term: 'gujarat', dateline: 'GANDHINAGAR —' },
    { term: 'ahmedabad', dateline: 'AHMEDABAD —' },
    { term: 'surat', dateline: 'SURAT —' },
    { term: 'rajasthan', dateline: 'JAIPUR —' },
    { term: 'jaipur', dateline: 'JAIPUR —' },
    { term: 'punjab', dateline: 'CHANDIGARH —' },
    { term: 'chandigarh', dateline: 'CHANDIGARH —' },
    { term: 'haryana', dateline: 'CHANDIGARH —' },
    { term: 'uttar pradesh', dateline: 'LUCKNOW —' },
    { term: 'lucknow', dateline: 'LUCKNOW —' },
    { term: 'varanasi', dateline: 'VARANASI —' },
    { term: 'noida', dateline: 'NOIDA —' },
    { term: 'ayodhya', dateline: 'AYODHYA —' },
    { term: 'bihar', dateline: 'PATNA —' },
    { term: 'patna', dateline: 'PATNA —' },
    { term: 'west bengal', dateline: 'KOLKATA —' },
    { term: 'kolkata', dateline: 'KOLKATA —' },
    { term: 'calcutta', dateline: 'KOLKATA —' },
    { term: 'odisha', dateline: 'BHUBANESWAR —' },
    { term: 'bhubaneswar', dateline: 'BHUBANESWAR —' },
    { term: 'madhya pradesh', dateline: 'BHOPAL —' },
    { term: 'bhopal', dateline: 'BHOPAL —' },
    { term: 'indore', dateline: 'INDORE —' },
    { term: 'assam', dateline: 'GUWAHATI —' },
    { term: 'guwahati', dateline: 'GUWAHATI —' },
    { term: 'goa', dateline: 'PANAJI —' },
    { term: 'panaji', dateline: 'PANAJI —' },
    { term: 'iffi', dateline: 'PANAJI —' },
    { term: 'cinedubs', dateline: 'PANAJI —' },
    { term: 'himachal', dateline: 'SHIMLA —' },
    { term: 'shimla', dateline: 'SHIMLA —' },
    { term: 'uttarakhand', dateline: 'DEHRADUN —' },
    { term: 'dehradun', dateline: 'DEHRADUN —' },
    { term: 'delhi', dateline: 'NEW DELHI —' },
    { term: 'new delhi', dateline: 'NEW DELHI —' },
    { term: 'parliament', dateline: 'NEW DELHI —' },
    { term: 'lok sabha', dateline: 'NEW DELHI —' },
    { term: 'rajya sabha', dateline: 'NEW DELHI —' },
    { term: 'supreme court', dateline: 'NEW DELHI —' },
    { term: 'rahul gandhi', dateline: 'NEW DELHI —' },
  ];

  let matchedNationalDateline = 'NEW DELHI —';
  for (const item of nationalCityDatelines) {
    const escaped = item.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(storyText)) {
      matchedNationalDateline = item.dateline;
      break;
    }
  }

  return {
    scope: 'National',
    category: 'National',
    district: null,
    dateline: matchedNationalDateline,
    matchedReason: 'Indian national scope (outside J&K)',
  };
}

export function getCanonicalCategory(
  rawCategory?: string | null,
  scope?: string | null
): { name: string; slug: string } {
  const raw = (rawCategory || '').trim().toLowerCase();

  // 1. If scope or category is International, route to International
  if (
    scope === 'International' ||
    raw === 'international' ||
    raw.includes('internation') ||
    raw.includes('global') ||
    raw.includes('world') ||
    raw.includes('foreign') ||
    raw.includes('diplomacy')
  ) {
    return { name: 'International', slug: 'international' };
  }

  // 2. If scope or category is National, route to National
  if (
    scope === 'National' ||
    raw === 'national' ||
    raw.includes('nation') ||
    raw === 'india'
  ) {
    return { name: 'National', slug: 'national' };
  }

  // 2.5 Leh / Ladakh
  if (raw === 'leh news' || raw === 'leh-news' || raw === 'leh' || raw === 'ladakh') {
    return { name: 'Leh News', slug: 'leh-news' };
  }

  // 3. Exact mappings for Regional / Local J&K
  if (
    scope === 'Local News (J&K)' ||
    raw === 'local' ||
    raw === 'local news' ||
    raw.includes('state news') ||
    raw.includes('regional broadcast') ||
    raw.includes('regional')
  ) {
    return { name: 'Local News', slug: 'local' };
  }
  if (raw.includes('politic') || raw.includes('debate') || raw.includes('assembly') || raw.includes('election')) {
    return { name: 'Politics', slug: 'politics' };
  }
  if (raw.includes('econom') || raw.includes('business') || raw.includes('trade') || raw.includes('apple')) {
    return { name: 'Economy', slug: 'economy' };
  }
  if (raw.includes('scienc') || raw.includes('technol') || raw.includes('tech') || raw.includes('digital') || raw.includes('space') || raw.includes(' ai')) {
    return { name: 'Science & Technology', slug: 'science' };
  }
  if (raw.includes('investigat') || raw.includes('accountability')) {
    return { name: 'Investigation', slug: 'investigation' };
  }
  if (raw.includes('problem') || raw.includes('grievance') || raw.includes('civic')) {
    return { name: 'Problems', slug: 'problems' };
  }
  if (raw.includes('nation') || raw === 'india') {
    return { name: 'National', slug: 'national' };
  }
  if (raw.includes('internation') || raw.includes('global') || raw.includes('world')) {
    return { name: 'International', slug: 'international' };
  }
  if (raw.includes('cultur') || raw.includes('heritage') || raw.includes('art')) {
    return { name: 'Culture', slug: 'culture' };
  }
  if (raw.includes('sport') || raw.includes('cricket') || raw.includes('athletics')) {
    return { name: 'Sports', slug: 'sports' };
  }
  if (raw.includes('educat') || raw.includes('school') || raw.includes('universit')) {
    return { name: 'Education', slug: 'education' };
  }
  if (raw.includes('opinion') || raw.includes('editorial') || raw.includes('column')) {
    return { name: 'Opinion', slug: 'opinion' };
  }
  if (raw.includes('secur') || raw.includes('defense') || raw.includes('defence')) {
    if (scope === 'National' || scope === 'International') {
      return { name: 'National', slug: 'national' };
    }
    return { name: 'Local News', slug: 'local' };
  }
  if (raw.includes('environment') || raw.includes('climate') || raw.includes('weather') || raw.includes('glacier')) {
    if (scope === 'State (Jammu & Kashmir)' || scope === 'Chenab Valley') {
      return { name: 'Local News', slug: 'local' };
    }
    return { name: 'General', slug: 'general' };
  }

  // Fallback based on scope
  if (scope === 'National') {
    return { name: 'National', slug: 'national' };
  }
  if (scope === 'International') {
    return { name: 'International', slug: 'international' };
  }
  if (scope === 'State (Jammu & Kashmir)' || scope === 'Chenab Valley') {
    return { name: 'Local News', slug: 'local' };
  }

  return { name: 'General', slug: 'general' };
}

