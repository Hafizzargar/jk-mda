import type { SupabaseClient } from '@supabase/supabase-js';

export interface NewsImportanceEvaluation {
  important: boolean;
  blockedAsFluff: boolean;
  score: number;
  matchedSignals: string[];
  reason?: string;
}

const PRIORITY_SIGNAL_GROUPS: Array<{
  label: string;
  weight: number;
  pattern: RegExp;
}> = [
  {
    label: 'War & Security',
    weight: 60,
    pattern:
      /\b(?:war|warfare|airstrike|airstrikes|missile|missiles|drone|drones|ceasefire|shelling|cross[\s-]border|encounter|militant|militants|terror|terrorist|attack|attacks|military|army|navy|troops|border|lac\b|loc\b|curfew|security forces|clash|clashes|conflict|escalat\w+)\b/i,
  },
  {
    label: 'Accident & Danger',
    weight: 55,
    pattern:
      /\b(?:accident|accidents|mishap|crash|crashed|collision|collides|plunges|plunged|derail|derailment|fire\b|blaze|inferno|explosion|blast|bomb|flood|floods|flooding|landslide|landslides|cloudburst|avalanche|earthquake|tremors|danger|dangerous|warning|alert|evacuat\w+|rescue|killed|killing|dead|death|deaths|fatality|fatalities|injured|critical|tragedy|collapsed|collapse|trapped|capsized)\b/i,
  },
  {
    label: 'Hospital & Health Effects',
    weight: 45,
    pattern:
      /\b(?:hospital|hospitals|gmc|skims|aiims|doctor|doctors|resident doctors|paramedic\w*|patient|patients|ambulance|medical|healthcare|health\s+(?:care|effects|crisis|dept|department)|disease|outbreak|epidemic|infection|contaminated|adulterated|rotten meat|poisoning|shortage of doctors|oxygen|icu\b|emergency ward|cardiac|casualty|medicine|medicines|stipend)\b/i,
  },
  {
    label: 'Works Progress & Infrastructure',
    weight: 40,
    pattern:
      /\b(?:highway|nh[\s-]?44|nh[\s-]?244|mughal road|zojila|sinthan|tunnel|bridge|viaduct|flyover|road|roads|power\s+(?:supply|outage|cut|crisis|project)|electricity|blackout|water\s+(?:supply|shortage|crisis)|jal shakti|ration|work\s+progress|works\s+progress|progress\s+(?:of|review)|under construction|construction|repair|repairs|restoration|restored|reopens|reopened|closed for traffic|traffic advisory|stranded|drainage|sanitation|macadamization)\b/i,
  },
  {
    label: 'Civic Issues, Problems & Action',
    weight: 35,
    pattern:
      /\b(?:issue|issues|problem|problems|crisis|protest|protests|protesting|strike|hunger strike|agitation|boycott|grievance|grievances|complaint|complaints|scarcity|shortage|delay|delays|stalled|pending|inquiry|probe|investigation|chargesheet|arrested|seized|confiscated|raid|raids|scam|fraud|corruption|irregularities|high court|supreme court|tribunal|orders|directed|directive|exam|jkssb|unemployment|eviction|compensation|relief)\b/i,
  },
];

// Promotional corporate PR, market tickers, entertainment awards, and consumer ad-style fluff
const UNNECESSARY_FLUFF_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'Corporate / Startup Funding Promo',
    pattern:
      /\b(?:funding\s+(?:nearly\s+doubles|round|surge)|seed\s+round|series\s+[abcde]\b|startup\s+raises|raises\s+\$|valuation\s+hits|unicorns?\b|angel\s+investors?|venture\s+capital)\b/i,
  },
  {
    label: 'Stock Market / Corporate Earnings PR',
    pattern:
      /\b(?:sensex|nifty|ipo\s+opens|ipo\s+subscription|share\s+price|stock\s+surges|stocks\s+to\s+watch|quarterly\s+results|q[1-4]\s+(?:net\s+)?profit|q[1-4]\s+earnings|dividend\s+declared|market\s+cap|brokerage\s+calls|buy\s+rating|mutual\s+funds?)\b/i,
  },
  {
    label: 'Business Brand / Consumer Promotion',
    pattern:
      /\b(?:brand\s+ambassador|new\s+showroom|grand\s+opening|store\s+launch|product\s+launch|launches\s+new\s+(?:smartphone|watch|car|suv|bike|earbuds|collection)|unveils\s+(?:luxury|festive|signature)|promotional\s+(?:offer|campaign|drive)|discount\s+offer|festive\s+sale|sponsored\s+content|who\s+should\s+consider\s+buying|term\s+insurance|life\s+cover\s+plan|credit\s+card\s+rewards)\b/i,
  },
  {
    label: 'Entertainment / Film Festival / Lifestyle Fluff',
    pattern:
      /\b(?:box\s+office|trailer\s+release|teaser\s+out|red\s+carpet|fashion\s+week|celebrity\s+wedding|bollywood\s+gossip|iffi\b|film\s+festival|horoscope|zodiac\s+sign|vastu\s+tips|recipe\s+guide|gift\s+guide|travel\s+itinerary|luxury\s+resort)\b/i,
  },
];

// Explicit commercial self-promotion: coaching institutes, academies, shops, boutiques, showrooms, ads
const COMMERCIAL_SELF_PROMO_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'Coaching Institute / Tuition / Admission Promotion',
    pattern:
      /\b(?:admissions?\s+open|enroll\s+now|enrol\s+now|register\s+today|new\s+batch(?:es)?\s+(?:starting|starts|commencing)|coaching\s+(?:institute|centre|center|classes)\s+(?:for|launches|opens|offers)|tuition\s+(?:classes|centre|center)|scholarship\s+cum\s+admission|limited\s+seats?\s+(?:available|left)|crash\s+course\s+(?:for|batch)|free\s+demo\s+class(?:es)?|join\s+our\s+(?:academy|institute|coaching))\b/i,
  },
  {
    label: 'Shop / Showroom / Local Business Advertisement',
    pattern:
      /\b(?:grand\s+opening\s+of|now\s+open\s+(?:in|at)\b|visit\s+(?:our\s+)?(?:shop|store|showroom|outlet|boutique|clinic|salon)|inaugurates?\s+(?:new\s+)?(?:shop|store|showroom|outlet|boutique|jewellery|salon|restaurant|cafe|bakery)|flat\s+\d{1,2}%\s*off|upto\s+\d{1,2}%\s*(?:off|discount)|bumper\s+(?:offer|sale|discount)|mega\s+(?:sale|discount|exchange\s+offer)|festive\s+(?:bonanza|sale|offer)|special\s+discount\s+on|book\s+your\s+(?:slot|order|appointment)\s+now|call\s+(?:us\s+)?(?:now|today)\s+(?:at|on)\s+\+?\d|whatsapp\s+(?:us\s+)?(?:at|on)\s+\+?\d|deals?\s+in\s+all\s+kinds\s+of|exclusive\s+collection\s+at|best\s+price\s+guaranteed|paid\s+promotion|advertisement|sponsored\s+post)\b/i,
  },
  {
    label: 'Real Estate / Commercial Plot / Salon & Banquet Promotion',
    pattern:
      /\b(?:plots?\s+for\s+sale|residential\s+plots?\s+(?:available|booking)|book\s+your\s+(?:flat|plot|villa|banquet)|wedding\s+hall\s+booking|bridal\s+makeup\s+package|bridal\s+package|opening\s+shortly\s+at)\b/i,
  },
];

// Hard civic/public-safety keywords that override fluff only if story is an actual incident/enforcement action
const HARD_PUBLIC_INCIDENT_PATTERN =
  /\b(?:fire\b|blaze|accident|crash|killed|injured|arrested|seized|raided|sealed|sealed\s+by|scam|fraud|protest|protests|collapse|collapsed|flood|landslide|closure)\b/i;

export function normalizeDailyLimit(value: unknown, fallback = 5): number {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
    ? Number(value)
    : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

export function getDefaultFeedDailyLimit(feedNameOrUrl: string): number {
  const text = (feedNameOrUrl || '').toLowerCase();
  if (text.includes('greater kashmir') || text.includes('greaterkashmir.com')) return 10;
  if (text.includes('kashmir observer') || text.includes('kashmirobserver.net')) return 7;
  if (text.includes('daily excelsior') || text.includes('dailyexcelsior.com')) return 8;
  if (
    text.includes('kashmir times') ||
    text.includes('kashmir life') ||
    text.includes('rising kashmir') ||
    text.includes('chenab times') ||
    text.includes('cross town')
  ) {
    return 6;
  }
  if (text.includes('(google news)')) return 2;
  return 5;
}

export function getFeedDailyLimit(feed: { name?: string; url?: string; dailyLimit?: unknown }): number {
  const fallback = getDefaultFeedDailyLimit(`${feed.name || ''} ${feed.url || ''}`);
  return normalizeDailyLimit(feed.dailyLimit, fallback);
}

export function isPromotionalOrSponsoredPost(title: string, snippetOrBody = ''): {
  promotional: boolean;
  reason?: string;
} {
  const combined = `${title || ''} ${snippetOrBody || ''}`.trim();
  if (!combined) return { promotional: false };
  const matchedPromo = COMMERCIAL_SELF_PROMO_PATTERNS.find((item) => item.pattern.test(combined));
  if (matchedPromo && !HARD_PUBLIC_INCIDENT_PATTERN.test(combined)) {
    return { promotional: true, reason: matchedPromo.label };
  }
  return { promotional: false };
}

/**
 * Evaluates editorial importance so wars, accidents, incidents, works progress,
 * hospital effects, civic issues, and dangers rank highest while promotional business,
 * coaching institute, shop/store ads, and lifestyle fluff without civic stakes is filtered out.
 */
export function evaluateNewsImportance(
  title: string,
  snippetOrBody = '',
  category = ''
): NewsImportanceEvaluation {
  const combined = `${title || ''} ${snippetOrBody || ''} ${category || ''}`.trim();
  if (!combined) {
    return { important: true, blockedAsFluff: false, score: 0, matchedSignals: [] };
  }

  const promoCheck = isPromotionalOrSponsoredPost(title, snippetOrBody);
  if (promoCheck.promotional) {
    return {
      important: false,
      blockedAsFluff: true,
      score: -150,
      matchedSignals: [],
      reason: `Blocked promotional post (${promoCheck.reason})`,
    };
  }

  let score = 0;
  const matchedSignals: string[] = [];

  for (const group of PRIORITY_SIGNAL_GROUPS) {
    if (group.pattern.test(combined)) {
      score += group.weight;
      matchedSignals.push(group.label);
    }
  }

  const matchedFluff = UNNECESSARY_FLUFF_PATTERNS.find((item) => item.pattern.test(combined));
  if (matchedFluff && matchedSignals.length === 0) {
    return {
      important: false,
      blockedAsFluff: true,
      score: -100,
      matchedSignals: [],
      reason: `Skipped low-priority ${matchedFluff.label.toLowerCase()}`,
    };
  }

  return {
    important: true,
    blockedAsFluff: false,
    score,
    matchedSignals,
  };
}

/**
 * Computes the UTC ISO timestamp for 00:00:00 IST of the given date's IST calendar day.
 */
export function getIstDayStartIso(now: Date = new Date()): string {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const utcMidnightForIstDay = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate(),
    0,
    0,
    0,
    0
  );
  return new Date(utcMidnightForIstDay - IST_OFFSET_MS).toISOString();
}

export function extractSourceHostKey(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'news.google.com') {
      const q = parsed.searchParams.get('q') || '';
      const siteMatch = q.match(/site:([a-z0-9.-]+)/i);
      if (siteMatch?.[1]) return siteMatch[1].toLowerCase().replace(/^www\./, '');
    }
    return host;
  } catch {
    return '';
  }
}

export interface DailySourceUsage {
  byName: Map<string, number>;
  byHost: Map<string, number>;
  titles: string[];
}

export function getCountForFeedToday(
  feed: { name?: string; url?: string },
  usage: DailySourceUsage
): number {
  const nameKey = (feed.name || '').trim().toLowerCase();
  const hostKey = extractSourceHostKey(feed.url);
  const nameCount = nameKey ? (usage.byName.get(nameKey) || 0) : 0;
  const hostCount = hostKey && hostKey !== 'news.google.com' ? (usage.byHost.get(hostKey) || 0) : 0;
  return Math.max(nameCount, hostCount);
}

export function recordStoryForFeedToday(
  feed: { name?: string; url?: string },
  usage: DailySourceUsage,
  title?: string
): void {
  const nameKey = (feed.name || '').trim().toLowerCase();
  if (nameKey) {
    usage.byName.set(nameKey, (usage.byName.get(nameKey) || 0) + 1);
  }
  const hostKey = extractSourceHostKey(feed.url);
  if (hostKey && hostKey !== 'news.google.com') {
    usage.byHost.set(hostKey, (usage.byHost.get(hostKey) || 0) + 1);
  }
  if (title) usage.titles.push(title);
}

export function getCountForPersonToday(
  personName: string,
  usage: DailySourceUsage
): number {
  const clean = personName.trim().toLowerCase();
  if (!clean) return 0;
  const feedKey = `${clean} (google news)`;
  const briefingKey = `${clean} public briefing`;
  let count = Math.max(
    usage.byName.get(feedKey) || 0,
    usage.byName.get(briefingKey) || 0,
    usage.byName.get(clean) || 0
  );
  if (count === 0) {
    count = usage.titles.filter((t) => t.toLowerCase().includes(clean)).length;
  }
  return count;
}

/**
 * Counts how many articles and active queued/approved drafts were created today (IST)
 * per feed name, source domain host, and tracked public figure.
 */
export async function countTodaysStoriesBySource(
  service: SupabaseClient,
  now: Date = new Date()
): Promise<DailySourceUsage> {
  const istStartIso = getIstDayStartIso(now);
  const byName = new Map<string, number>();
  const byHost = new Map<string, number>();
  const titles: string[] = [];

  try {
    const [{ data: todayArticles }, { data: todayDrafts }] = await Promise.all([
      service
        .from('articles')
        .select('title, source_name, source_url')
        .gte('created_at', istStartIso)
        .in('status', ['draft', 'review', 'published'])
        .limit(400),
      service
        .from('ai_drafts')
        .select('source_title, source_name, source_url, status')
        .gte('created_at', istStartIso)
        .neq('status', 'rejected')
        .limit(400),
    ]);

    const seenKeys = new Set<string>();
    const addEntry = (sourceName?: string | null, sourceUrl?: string | null, title?: string | null) => {
      const cleanUrl = (sourceUrl || '').trim();
      const dedupKey = cleanUrl || (title || '').trim().toLowerCase();
      if (dedupKey) {
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);
      }

      const nameKey = (sourceName || '').trim().toLowerCase();
      if (nameKey) {
        byName.set(nameKey, (byName.get(nameKey) || 0) + 1);
      }
      const hostKey = extractSourceHostKey(cleanUrl);
      if (hostKey && hostKey !== 'news.google.com') {
        byHost.set(hostKey, (byHost.get(hostKey) || 0) + 1);
      }
      if (title) titles.push(title);
    };

    for (const art of todayArticles || []) {
      addEntry(art.source_name, art.source_url, art.title);
    }
    for (const dr of todayDrafts || []) {
      addEntry(dr.source_name, dr.source_url, dr.source_title);
    }
  } catch (err) {
    console.warn('[EditorialImportance] Could not compute daily source usage:', err);
  }

  return { byName, byHost, titles };
}
