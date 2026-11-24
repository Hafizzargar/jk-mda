import { classifyNewsGeographicalScope } from '../taxonomy-options';

/**
 * KJCPL Editorial Source Sanitizer
 * Strips competitor newspaper names, agency bylines, and external attribution phrases
 * so that no outside media names (BBC, Greater Kashmir, Excelsior, PTI, ANI, etc.)
 * ever leak into article titles, descriptions, excerpts, or content.
 */

// List of competitor media organizations, wires, and newspaper brands to eliminate
export const COMPETITOR_OUTLETS = [
  'Greater Kashmir',
  'Daily Excelsior',
  'Kashmir Observer',
  'Kashmir Life',
  'Rising Kashmir',
  'The Chenab Times',
  'Chenab Times',
  'Cross Town News',
  'The Tribune',
  'Tribune News Service',
  'Times of India',
  'Hindustan Times',
  'The Hindu',
  'Indian Express',
  'NDTV',
  'India Today',
  'News18',
  'Republic TV',
  'Zee News',
  'Press Trust of India',
  'Asian News International',
  'United News of India',
  'BBC World News',
  'BBC News',
  'BBC',
  'Al Jazeera',
  'Reuters',
  'Associated Press',
  'Agence France-Presse',
  'South China Morning Post',
  'Iran International',
  'DD News',
  'AIR News',
  'All India Radio',
  'PIB',
];

// Regex for competitor names with boundary matching
const COMPETITOR_NAME_REGEX_STR = [
  'Greater\\s+Kashmir(?:\\s+Web\\s+Desk|\\s+Correspondent)?',
  'Daily\\s+Excelsior(?:\\s+Correspondent|\\s+News)?',
  'Kashmir\\s+Observer',
  'Kashmir\\s+Life',
  'Rising\\s+Kashmir',
  'The\\s+Chenab\\s+Times|Chenab\\s+Times',
  'Cross\\s+Town\\s+News|CTN',
  'The\\s+Tribune|Tribune\\s+News\\s+Service|TNS',
  'Times\\s+of\\s+India|TOI',
  'Hindustan\\s+Times|HT',
  'Indian\\s+Express',
  'NDTV',
  'India\\s+Today',
  'News18',
  'Press\\s+Trust\\s+of\\s+India|PTI',
  'Asian\\s+News\\s+International|ANI',
  'United\\s+News\\s+of\\s+India|UNI',
  'BBC(?:\\s+World\\s+News|\\s+News)?',
  'Al\\s+Jazeera',
  'Reuters',
  'Associated\\s+Press|AP',
  'Agence\\s+France-Presse|AFP',
  'South\\s+China\\s+Morning\\s+Post|SCMP',
  'Iran\\s+International',
  'All\\s+India\\s+Radio|AIR\\s+News',
  'PIB',
].join('|');

const COMPETITOR_REGEX = new RegExp(`\\b(?:${COMPETITOR_NAME_REGEX_STR})\\b`, 'gi');

// Trailing/leading headline source badges like: "- Greater Kashmir", "| Daily Excelsior", "[PTI]"
const HEADLINE_SOURCE_BADGE_REGEX = new RegExp(
  `\\s*[-|–—:]\\s*(?:${COMPETITOR_NAME_REGEX_STR})\\s*$|^\\s*(?:${COMPETITOR_NAME_REGEX_STR})\\s*[-|–—:]\\s*|\\[(?:PTI|ANI|UNI|IANS|BBC|GK|DE)\\]|\\((?:PTI|ANI|UNI|IANS|BBC|GK|DE)\\)`,
  'gi'
);

// Attribution prefix phrases: "According to Greater Kashmir, ...", "reported by Daily Excelsior", etc.
const ATTRIBUTION_PHRASE_REGEX = new RegExp(
  `(?:\\b(?:according\\s+to|as\\s+reported\\s+by|in\\s+a\\s+report\\s+by|reported\\s+by|reported\\s+in|sources\\s+told|sources\\s+in|per|via|citing)\\s+)?(?:${COMPETITOR_NAME_REGEX_STR})(?:\\s+(?:web\\s+desk|correspondent|reports?|bureau|dispatch|service))?`,
  'gi'
);

// Parenthetical inputs: "(With inputs from PTI)", "(Inputs from ANI)", etc.
const PARENTHETICAL_INPUTS_REGEX = /\s*\((?:with\s+inputs\s+from|inputs\s+from|source:|source\s+credit:)[^)]+\)/gi;

// Trailing editorial byline and footer blocks
const EDITORIAL_FOOTERS_REGEX = [
  /\s*---\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi,
  /\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi,
  /\s*---\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi,
  /\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi,
  /\s*---\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi,
  /\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi,
  /\s*>\s*\*?Verified against official administrative bulletins[\s\S]*$/gi,
  /\s*>\s*\*?Source:[^\n]+/gi,
  /\s*>\s*Source:\s*[^\n]+/gi,
  /\n\s*---\s*$/g,
];

/**
 * Strip competitor newspaper mentions, wire agencies, and attribution footers from news body text.
 */
export function stripExternalSourcesFromText(text: string | null | undefined): string {
  if (!text || typeof text !== 'string') return '';

  let cleaned = text;

  // 1. Remove footers first
  for (const reg of EDITORIAL_FOOTERS_REGEX) {
    cleaned = cleaned.replace(reg, '');
  }

  // 2. Remove parenthetical input notes: (With inputs from PTI)
  cleaned = cleaned.replace(PARENTHETICAL_INPUTS_REGEX, '');

  // 3. Remove attribution phrases like "According to Greater Kashmir, the fire broke out" -> "The fire broke out"
  cleaned = cleaned.replace(
    new RegExp(`\\b(?:according\\s+to|as\\s+reported\\s+by|in\\s+a\\s+report\\s+by|reported\\s+by|citing)\\s+(?:${COMPETITOR_NAME_REGEX_STR})[\\s,]*`, 'gi'),
    ''
  );

  // 4. Remove phrases like "the Daily Excelsior reported that" -> "official dispatches confirm that"
  cleaned = cleaned.replace(
    new RegExp(`\\b(?:the\\s+)?(?:${COMPETITOR_NAME_REGEX_STR})\\s+(?:reported(?:\\s+that)?|stated(?:\\s+that)?|revealed(?:\\s+that)?)\\b`, 'gi'),
    'ground reports confirm that'
  );

  // 4b. Remove external journalist bylines (e.g. ", writes Frank Gardner.", "writes John Doe")
  cleaned = cleaned.replace(/,?\s*\bwrites\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}\b\.?/gi, '.');
  cleaned = cleaned.replace(/,?\s*\breported\s+by\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}\b\.?/gi, '.');

  // 5. Remove remaining direct competitor name mentions
  cleaned = cleaned.replace(COMPETITOR_REGEX, 'ground observers');

  // 6. Clean up any double spaces, dangling punctuation, or blank lines
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s*[,;–—]\s*/gm, '')
    .replace(/\s*([.?!])\s*[,;]/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Capitalize sentence start if a leading phrase was stripped
  cleaned = cleaned.replace(/(^|[.?!]\s+)([a-z])/g, (_, p1, p2) => `${p1}${p2.toUpperCase()}`);

  return cleaned;
}

/**
 * Clean news headlines to remove trailing source markers (- BBC, | Greater Kashmir, [PTI], etc.)
 */
export function sanitizeHeadline(title: string | null | undefined): string {
  if (!title || typeof title !== 'string') return '';

  let cleaned = title.replace(HEADLINE_SOURCE_BADGE_REGEX, '').trim();

  // Remove any remaining raw competitor names in headline
  cleaned = cleaned.replace(COMPETITOR_REGEX, '').trim();

  // Clean dangling separators
  cleaned = cleaned
    .replace(/\s*[-|–—:]\s*$/g, '')
    .replace(/^\s*[-|–—:]\s*/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return cleaned;
}

/**
 * Map raw competitor feed names to authoritative in-house KJCPL editorial bureau names.
 * Never displays competitor media brands as the source.
 */
export function normalizeSourceName(
  rawSourceName?: string | null,
  category?: string,
  district?: string | null
): string {
  const name = (rawSourceName || '').toLowerCase();
  const dist = (district || '').toLowerCase();

  if (name.includes('chenab') || dist.includes('doda') || dist.includes('kishtwar') || dist.includes('ramban')) {
    return 'KJCPL Chenab Valley Desk';
  }

  if (name.includes('excelsior') || name.includes('cross town') || dist.includes('jammu') || dist.includes('kathua') || dist.includes('udhampur') || dist.includes('samba')) {
    return 'KJCPL Jammu Desk';
  }

  if (name.includes('kashmir') || dist.includes('srinagar') || dist.includes('anantnag') || dist.includes('baramulla') || dist.includes('pulwama')) {
    return 'KJCPL Kashmir Desk';
  }

  if (name.includes('al jazeera') || name.includes('bbc') || name.includes('china') || name.includes('iran') || name.includes('scmp') || name.includes('international') || name.includes('world')) {
    return 'KJCPL Global Desk';
  }

  if (name.includes('pib') || name.includes('dd news') || name.includes('air') || name.includes('hindu') || name.includes('national')) {
    return 'KJCPL National Wire';
  }

  if (name.includes('facebook') || name.includes('social') || name.includes('ground')) {
    return 'KJCPL Ground Bureau';
  }

  return 'KJCPL Ground Bureau';
}

/**
 * Ensures text has the accurate geographic dateline prefix (e.g. HYDERABAD —, SRINAGAR —, NEW DELHI —)
 * and strips erroneous cross-region datelines (e.g. removing SRINAGAR — from a Telangana story).
 */
export function sanitizeDateline(
  text: string,
  targetDateline: string,
  scope: 'Local News' | 'National' | 'International'
): string {
  if (!text || typeof text !== 'string') return '';
  let cleaned = text.trim();

  // Strip leading quotation marks or decorative bullet dashes
  cleaned = cleaned.replace(/^["'“‘]+\s*/, '');

  // If National or International news, aggressively strip any misplaced J&K local datelines
  if (scope === 'National' || scope === 'International') {
    cleaned = cleaned.replace(
      /^(?:SRINAGAR|JAMMU|KASHMIR|DODA|KISHTWAR|BHADERWAH|LADAKH|LEH|ANANTNAG|BARAMULLA)\s*(?:—|–|-|:)\s*(?:[A-Za-z]+,?\s+[A-Za-z]{3}\s+\d{1,2}:?\s*)?/i,
      ''
    );
  }

  // Strip existing targetDateline to avoid duplicates
  const cleanTargetPrefix = targetDateline.replace(/\s*—\s*$/, '').trim();
  const targetRegex = new RegExp(`^${cleanTargetPrefix}\\s*(?:—|–|-|:)\\s*`, 'i');
  cleaned = cleaned.replace(targetRegex, '');

  // Strip any remaining generic leading dateline like "NEW DELHI — " if switching to HYDERABAD —
  const genericDatelineRegex = /^[A-Z\s&]{2,20}\s*(?:—|–|-|:)\s*/;
  if (genericDatelineRegex.test(cleaned)) {
    cleaned = cleaned.replace(genericDatelineRegex, '');
  }

  cleaned = cleaned.trim();
  // Capitalize first letter of prose
  cleaned = cleaned.replace(/(^[a-z])/, (m) => m.toUpperCase());

  return `${targetDateline} ${cleaned}`.trim();
}

/**
 * Thoroughly sanitize a full draft or article item before saving to DB or rendering.
 */
export function sanitizeDraftItem<T extends {
  source_title?: string;
  title?: string;
  summary?: string | null;
  summary_hi?: string | null;
  summary_ur?: string | null;
  content?: string | null;
  excerpt?: string | null;
  source_name?: string | null;
  category?: string;
  district?: string | null;
}>(item: T): T {
  const result = { ...item };

  if (result.source_title !== undefined) {
    result.source_title = sanitizeHeadline(result.source_title);
  }
  if (result.title !== undefined) {
    result.title = sanitizeHeadline(result.title);
  }

  // Determine accurate geographical scope & dateline
  const headlineForScope = result.source_title || result.title || '';
  const textForScope = result.summary || result.excerpt || result.content || '';
  const geoResult = classifyNewsGeographicalScope(
    headlineForScope,
    textForScope,
    result.source_name || '',
    result.category
  );

  // Correct misclassified categories on existing drafts
  if (geoResult.scope === 'Local News') {
    if (result.category === 'International' || result.category === 'National' || !result.category) {
      result.category = geoResult.category;
    }
    if (geoResult.district && (!result.district || result.district === 'unknown')) {
      result.district = geoResult.district;
    }
  } else if (geoResult.scope === 'National') {
    if (result.category === 'International' || !result.category) {
      result.category = 'National';
    }
  } else if (geoResult.scope === 'International') {
    if (result.category === 'Local News' || !result.category) {
      result.category = 'International';
    }
  }

  if (result.summary !== undefined && result.summary !== null) {
    const stripped = stripExternalSourcesFromText(result.summary);
    result.summary = sanitizeDateline(stripped, geoResult.dateline, geoResult.scope);
  }
  if (result.excerpt !== undefined && result.excerpt !== null) {
    const stripped = stripExternalSourcesFromText(result.excerpt);
    result.excerpt = sanitizeDateline(stripped, geoResult.dateline, geoResult.scope);
  }
  if (result.content !== undefined && result.content !== null) {
    const stripped = stripExternalSourcesFromText(result.content);
    result.content = sanitizeDateline(stripped, geoResult.dateline, geoResult.scope);
  }
  if (result.source_name !== undefined) {
    result.source_name = normalizeSourceName(result.source_name, result.category, result.district);
  }

  return result;
}
