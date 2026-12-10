import Parser from 'rss-parser';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@kjin/config';
import { sendAutoApprovedEmailAlert, sendBatchAutoApprovedDigestEmail } from './email-notifier';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from './gemini-keys';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  normalizeSourceName,
  rewriteHeadlineOriginal,
  synthesizeFullOriginalBody,
  sanitizeDateline,
  buildPlainTextExcerpt,
} from './source-sanitizer';
import { runAutomaticAiChecks } from './ai-checks';
import { classifyNewsGeographicalScope, getCanonicalCategory } from '../taxonomy-options';
import { getCorrespondentForArticle } from '../correspondents';
import { sanitizeDatelineForScope, determineDatelineForScope } from './ai-synthesizer';
import { generateSlug } from './gemini-drafter';
import { selectThematicSocialImage } from '../social/thematic-images';
import { getFacebookSettings, postArticleToFacebook } from '../social/facebook';
import { getAllConfiguredIntakeFeeds } from './wire-feeds';
import { DuplicateTopicError, rewriteNewsWithGemini } from './required-ai-rewrite';
import { recordAiHistoryEvent } from './ai-history-logger';
import {
  areStoriesDuplicate,
  canonicalizeSourceUrl,
  loadExistingNewsFingerprintSet,
  type ExistingStoryRecord,
} from './duplicate-guard';
import {
  countTodaysStoriesBySource,
  evaluateNewsImportance,
  getCountForFeedToday,
  getFeedDailyLimit,
  recordStoryForFeedToday,
} from './editorial-importance';
import { fetchSourceArticleContext } from './source-fetcher';

function countIntelSentences(text: string): number {
  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return 0;
  return plain
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12).length;
}

export interface NewsIntelItem {
  id?: string;
  source_name: string;
  source_url: string;
  source_title: string;
  published_at: string;
  summary: string;
  summary_hi?: string | null;
  summary_ur?: string | null;
  category: string;
  district?: string | null;
  tags: string[];
  claims: string[];
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string | null;
  created_at?: string;
}

export interface OfficialNewsFeed {
  name: string;
  url: string;
  priorityTier: 1 | 2 | 3 | 4;
  region: string;
  category: string;
  dailyLimit?: number;
}

export function normalizeNewsFreshnessHours(value: unknown, fallbackHours = 6): number {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
    ? Number(value)
    : NaN;
  return Number.isFinite(parsed) ? Math.max(0.08, Math.min(72, parsed)) : fallbackHours;
}

export function isNewsWithinFreshnessWindow(
  publishedAt: string | Date | null | undefined,
  maxAgeHours: number,
  nowMs = Date.now()
): boolean {
  if (!publishedAt || !Number.isFinite(maxAgeHours) || maxAgeHours <= 0) return false;
  const publishedAtMs = publishedAt instanceof Date ? publishedAt.getTime() : Date.parse(publishedAt);
  if (!Number.isFinite(publishedAtMs)) return false;
  const ageMs = nowMs - publishedAtMs;
  return ageMs >= -5 * 60 * 1000 && ageMs <= maxAgeHours * 60 * 60 * 1000;
}

export const OFFICIAL_NEWS_FEEDS: OfficialNewsFeed[] = [
  // =========================================================================
  // PRIORITY 1: JAMMU & KASHMIR GROUND & REGIONAL NEWS (CORE PRIORITY)
  // =========================================================================
  {
    name: 'Greater Kashmir',
    url: 'https://www.greaterkashmir.com/feed/',
    priorityTier: 1,
    region: 'Kashmir Valley',
    category: 'Local News',
    dailyLimit: 10,
  },
  {
    name: 'Kashmir Observer',
    url: 'https://kashmirobserver.net/feed/',
    priorityTier: 1,
    region: 'Kashmir Valley',
    category: 'Local News',
    dailyLimit: 7,
  },
  {
    name: 'Kashmir Times',
    url: 'https://kashmirtimes.com/feed/',
    priorityTier: 1,
    region: 'Jammu & Kashmir',
    category: 'Local News',
    dailyLimit: 6,
  },
  {
    name: 'Daily Excelsior',
    url: 'https://news.google.com/rss/search?q=site:dailyexcelsior.com+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Jammu & Kashmir',
    category: 'Local News',
    dailyLimit: 8,
  },
  {
    name: 'Kashmir Life',
    url: 'https://kashmirlife.net/feed/',
    priorityTier: 1,
    region: 'Kashmir Valley',
    category: 'Local News',
    dailyLimit: 6,
  },
  {
    name: 'Rising Kashmir',
    url: 'https://risingkashmir.com/feed/',
    priorityTier: 1,
    region: 'Kashmir Valley',
    category: 'Local News',
    dailyLimit: 6,
  },
  {
    name: 'The Chenab Times (Rural Ground Bureau)',
    url: 'https://thechenabtimes.com/feed/',
    priorityTier: 1,
    region: 'Chenab Valley',
    category: 'Local News',
    dailyLimit: 6,
  },
  {
    name: 'Cross Town News (Rural Administration & Civic)',
    url: 'https://news.google.com/rss/search?q=site:crosstownnews.in+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Jammu & Kashmir',
    category: 'Local News',
  },
  {
    name: 'Chenab Valley Ground & Social Wire',
    url: 'https://news.google.com/rss/search?q=(Doda+OR+Kishtwar+OR+Ramban+OR+Banihal+OR+Bhaderwah+OR+Thathri+OR+Assar)+(issue+OR+accident+OR+power+OR+road+OR+water+OR+hospital+OR+protest+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Chenab Valley',
    category: 'Local News',
  },
  {
    name: 'Chenab Valley Civic & District Administration Wire',
    url: 'https://news.google.com/rss/search?q=(Doda+OR+Kishtwar+OR+Ramban+OR+Bhaderwah+OR+Banihal)+(NH244+OR+NH44+OR+DC+OR+administration+OR+landslide+OR+weather+OR+traffic+OR+snow)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Chenab Valley',
    category: 'Problems',
  },
  {
    name: 'Pir Panjal Ground & Social Wire (Rajouri & Poonch)',
    url: 'https://news.google.com/rss/search?q=(Rajouri+OR+Poonch+OR+Mendhar+OR+Surankote+OR+Thanamandi+OR+Nowshera)+(issue+OR+accident+OR+border+OR+road+OR+power+OR+hospital+OR+protest+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Pir Panjal',
    category: 'Local News',
  },
  {
    name: 'Pir Panjal Civic & Mughal Road Wire',
    url: 'https://news.google.com/rss/search?q=(Poonch+OR+Rajouri+OR+Surankote+OR+Mendhar)+(%22Mughal+Road%22+OR+DC+OR+administration+OR+weather+OR+traffic+OR+hospital)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Pir Panjal',
    category: 'Problems',
  },
  {
    name: 'Leh & Ladakh Ground & Social Wire (Leh & Kargil)',
    url: 'https://news.google.com/rss/search?q=(Leh+OR+Kargil+OR+Ladakh+OR+Zojila+OR+Drass)+(issue+OR+snow+OR+pass+OR+highway+OR+water+OR+protest+OR+LAHDC+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Leh & Ladakh',
    category: 'Local News',
  },
  {
    name: 'Leh & Kargil Frontier Administration Watch',
    url: 'https://news.google.com/rss/search?q=(Leh+OR+Kargil+OR+Ladakh+OR+Zojila+OR+Drass)+(LAHDC+OR+administration+OR+highway+OR+weather+OR+status)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 1,
    region: 'Leh & Ladakh',
    category: 'Problems',
  },

  // =========================================================================
  // PRIORITY 2: NATIONAL NEWS (ACCIDENTS, HIGHWAY EMERGENCIES & GOVERNANCE)
  // =========================================================================
  {
    name: 'National Accidents, Emergencies & Rescue Wire',
    url: 'https://news.google.com/rss/search?q=(site:indiatoday.in+OR+site:ndtv.com+OR+site:hindustantimes.com+OR+site:thehindu.com)+(accident+OR+crash+OR+derailment+OR+%22bus+plunges%22+OR+%22fire+breaks+out%22+OR+landslide+OR+%22killed%22+OR+%22injured%22)+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },
  {
    name: 'National Highway, Expressway & Transit Safety Wire',
    url: 'https://news.google.com/rss/search?q=(India+highway+OR+expressway+OR+train)+(accident+OR+crash+OR+derailment+OR+explosion+OR+collapse+OR+killed+OR+injured)+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },
  {
    name: 'PIB National News',
    url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },
  {
    name: 'DD News National',
    url: 'https://news.google.com/rss/search?q=site:ddnews.gov.in+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },
  {
    name: 'The Hindu National',
    url: 'https://www.thehindu.com/news/national/feeder/default.rss',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },
  {
    name: 'AIR News Regional',
    url: 'https://news.google.com/rss/search?q=site:newsonair.gov.in+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 2,
    region: 'National',
    category: 'National',
  },

  // =========================================================================
  // PRIORITY 3: STRATEGIC & BILATERAL EVENTS (CHINA-INDIA BORDER / DEFENSE)
  // =========================================================================
  {
    name: 'India-China Border, LAC & Defense Strategic Wire',
    url: 'https://news.google.com/rss/search?q=(%22India+China%22+OR+%22India-China%22+OR+LAC+OR+%22Line+of+Actual+Control%22+OR+Galwan+OR+%22Indo-China%22+OR+%22Ladakh+border%22+OR+%22disengagement%22+OR+%22border+clash%22+OR+%22troop+disengagement%22+OR+%22border+standoff%22+OR+%22military+talks%22)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 3,
    region: 'Frontier Strategic',
    category: 'National',
  },
  {
    name: 'Frontier Security & Border Strategic Watch',
    url: 'https://news.google.com/rss/search?q=(%22Indian+Army%22+border+OR+%22Ministry+of+Defence%22+OR+%22PLA%22+OR+%22Arunachal+border%22+OR+%22Eastern+Ladakh%22)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    priorityTier: 3,
    region: 'Frontier Strategic',
    category: 'National',
  },

  // =========================================================================
  // PRIORITY 4: MAJOR INTERNATIONAL & GLOBAL DESKS
  // =========================================================================
  {
    name: 'Al Jazeera International',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    priorityTier: 4,
    region: 'Global Desk',
    category: 'International',
  },
  {
    name: 'BBC World News',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    priorityTier: 4,
    region: 'Global Desk',
    category: 'International',
  },
  {
    name: 'South China Morning Post',
    url: 'https://www.scmp.com/rss/feed/',
    priorityTier: 4,
    region: 'Global Desk',
    category: 'International',
  },
  {
    name: 'Iran International',
    url: 'https://www.iranintl.com/en/feed',
    priorityTier: 4,
    region: 'Global Desk',
    category: 'International',
  },
  {
    name: 'TRT World',
    url: 'https://www.trtworld.com/feed/rss.xml',
    priorityTier: 4,
    region: 'Global Desk',
    category: 'International',
  },
];

export const FALLBACK_FREE_MODELS = [
  'openrouter/free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'particle-ai/particle-1:free',
  'liquid/lfm-3-1.7b:free',
  'inclusionai/ling-3.2-flash:free',
];

const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'cannot', 'could',
  'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has',
  'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'i', 'if',
  'in', 'into', 'is', 'it', 'its', 'itself', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not',
  'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over',
  'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them',
  'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until',
  'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why',
  'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves', 'says', 'said', 'amid', 'report',
  'reports', 'herald', 'wire', 'news', 'update', 'updates'
]);

export function extractTitleTokens(str: string): string[] {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export function areNewsTitlesDuplicate(titleA: string, titleB: string): boolean {
  const tokensA = new Set(extractTitleTokens(titleA));
  const tokensB = new Set(extractTitleTokens(titleB));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = intersection / union;
  const overlapMin = intersection / Math.min(tokensA.size, tokensB.size);

  return intersection >= 4 || (intersection >= 3 && overlapMin >= 0.5) || jaccard >= 0.4;
}

/**
 * Fetch recent headlines and post titles published on KJCPL's Facebook pages (@kjcplnews / @kjinnews).
 * Used for cross-platform deduplication so news already on our Facebook is never re-drafted or duplicated.
 */
export async function fetchRecentFacebookPosts(): Promise<string[]> {
  const parser = new Parser({
    timeout: 8000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) KJCPL-FacebookSync/1.0',
      Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
    },
  });

  const fbFeeds = [
    'https://news.google.com/rss/search?q=(site:facebook.com/kjcplnews+OR+site:facebook.com/kjinnews)&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=%22kjcplnews%22+OR+%22kjinnews%22&hl=en-IN&gl=IN&ceid=IN:en',
  ];

  const fbTitles: string[] = [];
  for (const url of fbFeeds) {
    try {
      const parsed = await parser.parseURL(url);
      for (const item of parsed.items || []) {
        if (item.title) {
          const clean = item.title.replace(/\s*-\s*Facebook$/i, '').trim();
          if (clean) fbTitles.push(clean);
        }
      }
    } catch {
      // Continue gracefully if network is unavailable or blocked in sandbox
    }
  }

  return fbTitles;
}

export async function askOpenRouter(
  prompt: string,
  apiKey?: string,
  models: string[] = FALLBACK_FREE_MODELS
): Promise<string | null> {
  // 1. First attempt Google Gemini cascade using managed key cascade
  const geminiKeys = getOrderedKeyCascade();
  const configuredModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-flash-lite-latest';
  const geminiModels = Array.from(new Set([configuredModel, 'gemini-flash-lite-latest', 'gemini-2.0-flash']));

  for (const model of geminiModels) {
    for (const key of geminiKeys) {
      try {
        const isJsonPrompt = prompt.toLowerCase().includes('json');
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.25,
                maxOutputTokens: 8192,
                ...(isJsonPrompt ? { responseMimeType: 'application/json' } : {}),
              },
            }),
            signal: AbortSignal.timeout(30000),
          }
        );

        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            markKeySuccess(key);
            return text.replace(/```json|```/g, '').trim();
          }
        } else if (res.status === 429 || res.status === 503) {
          markKeyCooldown(key);
        }
      } catch (geminiErr) {
        // Continue to next key or fallback
      }
    }
  }

  // 2. Fall back to OpenRouter free models
  const key = apiKey || process.env.OPENROUTER_KEY || process.env.OPENROUTER_API_KEY;
  if (!key) {
    console.warn('[NewsIntel] No OPENROUTER_KEY or GEMINI_API_KEY available.');
    return null;
  }

  const modelPool = models.length > 0 ? models : FALLBACK_FREE_MODELS;

  for (const model of modelPool) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://www.kjcpl.site',
          'X-Title': 'KJCPL Autonomous News Intelligence',
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[NewsIntel] Model ${model} returned HTTP ${res.status}: ${errText.slice(0, 100)}`);
        continue;
      }

      const json = await res.json();
      const content = json.choices?.[0]?.message?.content;
      if (content) {
        return content.replace(/```json|```/g, '').trim();
      }
    } catch (err) {
      console.warn(`[NewsIntel] Model ${model} error:`, err instanceof Error ? err.message : String(err));
    }
  }

  return null;
}

export async function runNewsIntelCycle(
  client?: SupabaseClient,
  options: { maxStories?: number; force?: boolean } = {}
): Promise<{ made: number; skipped: number; errors: string[] }> {
  const maxStories = options.maxStories || 5;
  const errors: string[] = [];
  let made = 0;
  let skipped = 0;

  let sb = client;
  if (!sb) {
    const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
    if (!serviceKey) {
      throw new Error('Supabase service key is missing.');
    }
    sb = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  // Check if offline auto-approval mode is enabled in site_settings
  let autoPublishEnabled = false;
  let newsroomSettings: Record<string, any> = {};
  try {
    const { data: stRow } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    newsroomSettings = stRow?.value && typeof stRow.value === 'object' ? stRow.value : {};
    autoPublishEnabled = Boolean(stRow?.value?.auto_publish_enabled);
  } catch (err: any) {
    console.warn('[NewsIntel] Could not query auto_publish_enabled:', err?.message);
  }
  const configuredFreshnessHours = Number(newsroomSettings.freshness_hours);
  const freshnessHours = Number.isFinite(configuredFreshnessHours)
    ? Math.max(0.08, Math.min(72, configuredFreshnessHours))
    : 6;

  const parser = new Parser({
    timeout: 10000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) KJCPL-NewsIntel/1.0',
      Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
    },
  });

  const rawEnvModels = process.env.AI_MODELS
    ? process.env.AI_MODELS.split(',').map((m) => m.trim()).filter(Boolean)
    : [];
  const activeModels = rawEnvModels.length > 0 ? rawEnvModels : FALLBACK_FREE_MODELS;

  // Pre-fetch articles, drafts (including rejected), and Facebook titles for cross-feed deduplication
  const cycleFingerprints = await loadExistingNewsFingerprintSet(sb, {
    includeRejectedDrafts: true,
    articleLimit: 1000,
    draftLimit: 600,
  });
  const cycleKnownRecords: ExistingStoryRecord[] = [...cycleFingerprints.records];
  const cycleKnownUrls = cycleFingerprints.urls;
  const recentKnownTitles: string[] = [...cycleFingerprints.recentTitles];
  try {
    const fbTitles = await fetchRecentFacebookPosts().catch(() => []);
    for (const fbTitle of fbTitles) {
      recentKnownTitles.push(fbTitle);
      cycleKnownRecords.push({
        source: 'staged',
        title: fbTitle,
      });
    }
  } catch (cacheErr) {
    console.warn('[NewsIntel] Could not pre-fetch Facebook titles for deduplication cache:', cacheErr);
  }

  const autoApprovedCycleBatch: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];

  // Respect feed removals and use the same freshness window as the newsroom Radar.
  const disabledFeeds: string[] = Array.isArray(newsroomSettings.disabled_wire_feeds)
    ? newsroomSettings.disabled_wire_feeds
    : [];

  const allCandidateFeeds = getAllConfiguredIntakeFeeds(newsroomSettings, OFFICIAL_NEWS_FEEDS);
  const activeFeeds = allCandidateFeeds.filter(
    (f) => !disabledFeeds.includes(f.id) && !disabledFeeds.includes(f.url) && !disabledFeeds.includes(f.name)
  );

  // Strictly enforce 4-tier editorial priority hierarchy:
  // Tier 1: Jammu & Kashmir Local & Regional News (highest priority, searched and evaluated first)
  // Tier 2: National Breaking Accidents, Emergencies & Major Public Safety
  // Tier 3: Strategic Bilateral & Frontier Developments (China-India Border, LAC, Defense)
  // Tier 4: Major International News Wire
  activeFeeds.sort((a, b) => (a.priorityTier || 3) - (b.priorityTier || 3));
  const todayUsage = await countTodaysStoriesBySource(sb);

  for (const feed of activeFeeds) {
    if (made >= maxStories) break;
    const feedDailyLimit = getFeedDailyLimit(feed);
    if (getCountForFeedToday(feed, todayUsage) >= feedDailyLimit) {
      continue;
    }

    let items: Array<{ title?: string; link?: string; guid?: string; isoDate?: string; pubDate?: string; contentSnippet?: string; content?: string }> = [];
    try {
      const parsed = await parser.parseURL(feed.url);
      items = (parsed.items || []) as typeof items;
    } catch (feedErr) {
      const msg = `Feed fetch failed for ${feed.name}: ${feedErr instanceof Error ? feedErr.message : String(feedErr)}`;
      console.warn(`[NewsIntel] ${msg}`);
      errors.push(msg);
      continue;
    }

    const prioritizedItems = items
      .filter((it) => !evaluateNewsImportance(it.title || '', it.contentSnippet || it.content || '', feed.category).blockedAsFluff)
      .sort((a, b) => {
        const impA = evaluateNewsImportance(a.title || '', a.contentSnippet || a.content || '', feed.category).score;
        const impB = evaluateNewsImportance(b.title || '', b.contentSnippet || b.content || '', feed.category).score;
        if (impB !== impA) return impB - impA;
        return Date.parse(b.isoDate || b.pubDate || '') - Date.parse(a.isoDate || a.pubDate || '');
      });

    for (const it of prioritizedItems.slice(0, 10)) {
      if (made >= maxStories) break;
      if (getCountForFeedToday(feed, todayUsage) >= feedDailyLimit) break;

      const link = (it.link || it.guid || '').trim();
      const title = (it.title || '').trim();
      if (!link || !title) continue;

      // Unknown or older feed dates cannot qualify as fresh news, even during a forced scan.
      const rawPublicationDate = it.isoDate || it.pubDate;
      if (!rawPublicationDate || !isNewsWithinFreshnessWindow(rawPublicationDate, freshnessHours)) {
        skipped++;
        continue;
      }
      const pubDate = new Date(rawPublicationDate);

      // Multi-layer cross-feed semantic, canonical URL, and body-fact deduplication check
      const preDup = areStoriesDuplicate(
        {
          title,
          body: (it.contentSnippet || it.content || '').slice(0, 1500),
          sourceUrl: link,
        },
        cycleKnownRecords,
        cycleKnownUrls
      );
      if (preDup.duplicate) {
        console.log(`[NewsIntel] Skipping duplicate news story (${preDup.reason}): "${title}" matches existing "${preDup.matchedTitle}"`);
        skipped++;
        continue;
      }

      // Check duplicates in ai_drafts (even beyond cached 600 limit)
      const { data: seenDraft, error: seenErr } = await sb
        .from('ai_drafts')
        .select('id')
        .eq('source_url', link)
        .maybeSingle();

      if (seenErr && seenErr.code === 'PGRST205') {
        throw new Error("Table 'public.ai_drafts' not found. Please execute the migration in your Supabase SQL editor.");
      }

      if (seenDraft) {
        skipped++;
        continue;
      }

      // Check duplicates in articles table (even beyond cached 1000 limit)
      const { data: seenArticle } = await sb
        .from('articles')
        .select('id')
        .eq('source_url', link)
        .maybeSingle();

      if (seenArticle) {
        skipped++;
        continue;
      }

      // Headline similarity check via pg_trgm RPC
      try {
        const { data: duplicateCount } = await sb.rpc('similar_recent', { t: title });
        if (typeof duplicateCount === 'number' && duplicateCount > 0) {
          skipped++;
          continue;
        }
      } catch {
        // RPC might not be present if extension not applied, continue gracefully
      }

      const snippet = (it.contentSnippet || it.content || '').slice(0, 3000);

      const prompt = `You are a senior investigative journalist writing for KJCPL Newsroom (Jammu & Kashmir's premier digital broadsheet).
Your task is to take the factual information below and write an ORIGINAL, authoritative, high-impact news report in our own distinctive editorial voice.

CRITICAL EDITORIAL RULES:
1. ORIGINAL BYLINE & EDITORIAL VOICE (LOOK LIKE WE WROTE IT):
   - Write from our own newsroom perspective ("KJCPL Ground Bureau" / "Special Correspondent").
   - NEVER mention the name of another newspaper, wire service, or portal (NEVER write "According to Greater Kashmir", "Daily Excelsior reported", "in a report by GK", "wire reports state", etc.).
   - Attribute all facts directly to real-world primary sources, official authorities, or ground observations: e.g. "Police officials confirmed in an official statement", "District Administration authorities announced", "The Meteorological Centre stated", "Eyewitnesses on the ground reported", "Official inquiry orders revealed", etc.
2. SEMANTIC RE-IMAGINING (SAME MEANING, DIFFERENT WORDS):
   - Grasp the underlying factual meaning deeply, then express the same fact with completely new sentence structures and natural journalistic wording.
   - Example: If the wire says "He is going to Jammu", comprehend the meaning and write: "They may have to travel to Jammu" or "Arrangements are underway for transit to Jammu."
   - Never mirror the grammatical syntax of the input wire. Shift clause order, expand context, and write in clear, simple language so everyday readers understand easily.
3. MAGNETIC, ORIGINAL HEADLINE:
   - Formulate a 100% original, active, compelling headline written by KJCPL desk.
   - Do NOT just copy the source headline verbatim. Rewrite it using active voice, strong power verbs, and human significance.
   - NEVER add robotic or repetitive prefix tags like "Srinagar Civic Dispatch:", "Civic Dispatch:", "Special Report:", or "[District] Report:". Present the clear, captivating headline directly!
4. IN-DEPTH, READER-FRIENDLY JOURNALISTIC REPORT:
   - Write a rich, captivating 3-to-4 paragraph news report that readers find easy to understand, informative, and engaging (180-280 words).
   - Paragraph 1 (The Breaking Lead): Must begin immediately with an authoritative ALL-CAPS local dateline based on the district/region:
     * Srinagar / Kashmir: "SRINAGAR — ..."
     * Anantnag / South Kashmir: "ANANTNAG — ..."
     * Baramulla / North Kashmir: "BARAMULLA — ..."
     * Doda / Kishtwar / Ramban / Chenab: "DODA — ..." or "KISHTWAR — ..." or "RAMBAN — ..."
     * Rajouri / Poonch / Pir Panjal: "RAJOURI — ..." or "POONCH — ..."
     * Jammu / Plains: "JAMMU — ..."
     * Ladakh: "LEH — ..." or "KARGIL — ..."
     * National / India: "NEW DELHI — ..."
     * International: "GLOBAL DESK — ..."
     Deliver the core breaking development with immediacy, vivid clarity, and human interest.
   - Paragraph 2 (Factual Depth & Official Action): Detail the concrete events, seized assets, numbers, legal provisions, or administrative orders in flowing, easy-to-read narrative prose.
   - Paragraph 3 (Official Statements & Context): Incorporate statements or positions from authorities, police, or local officials explaining the rationale, legal background, or broader context.
   - Paragraph 4 (Civic Outlook): Conclude with what happens next, ongoing inquiries, or what citizens and local communities should anticipate.
   - Separate paragraphs cleanly with double newlines (\n\n). Do NOT produce raw bulleted lists or single-word fragments.
4. MULTILINGUAL OUTPUT:
   - "summary_hi": Professional Hindi translation in Devanagari script with the matching Hindi dateline.
   - "summary_ur": Professional Urdu translation in Nastaliq script with the matching Urdu dateline.

Return a valid JSON object with the exact keys:
- "headline": Original, authoritative English news headline written by KJCPL desk.
- "summary": The complete 3-to-4 paragraph captivating news dispatch with double newlines between paragraphs, starting with the ALL-CAPS dateline.
- "category": One of Politics, Economy, Environment, Local News, Culture, Science, Transit, Health & Science, or Investigation.
- "district": Primary district name (e.g. srinagar, doda, kishtwar, anantnag, baramulla, jammu, ramban, etc.), or null.
- "tags": Array of 3 to 5 lowercase keyword strings.
- "claims": Array of 3 to 5 complete, standalone factual sentences extracted from the text (never single words).
- "summary_hi": Complete Hindi translation.
- "summary_ur": Complete Urdu translation.

Strict rule: Base all reporting strictly on the verified facts in the text. Do not invent false facts.

Title: ${title}
Text: ${snippet || title}`;

      const aiText = await askOpenRouter(prompt, undefined, activeModels);
      let parsed: {
        headline?: string;
        summary?: string;
        category?: string;
        district?: string | null;
        tags?: string[];
        claims?: string[];
        summary_hi?: string;
        summary_ur?: string;
      } | null = null;

      if (aiText) {
        try {
          let cleanJson = aiText.trim();
          if (cleanJson.includes('```')) {
            cleanJson = cleanJson.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
          }
          const firstBrace = cleanJson.indexOf('{');
          const lastBrace = cleanJson.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
            cleanJson = cleanJson.substring(firstBrace, lastBrace + 1);
          }
          parsed = JSON.parse(cleanJson);
        } catch {
          parsed = null;
        }
      }

      const aiRewriteSucceeded = Boolean(
        aiText &&
        parsed?.headline &&
        parsed?.summary &&
        parsed.headline.trim().length >= 20 &&
        parsed.summary.trim().length >= 120
      );

      if (!parsed) {
        // Fallback journalistic formulation: transform headline & synthesize full multi-paragraph article
        const rawFeedScope = classifyNewsGeographicalScope(title, snippet || '', feed.name, undefined, link);
        const dateline = rawFeedScope.scope === 'International'
          ? (feed.name.includes('Iran') ? 'TEHRAN — ' : feed.name.includes('China') || feed.name.includes('SCMP') ? 'BEIJING — ' : 'GLOBAL DESK — ')
          : rawFeedScope.scope === 'National'
          ? (rawFeedScope.dateline || 'NEW DELHI — ')
          : rawFeedScope.dateline;

        const originalHeadline = rewriteHeadlineOriginal(title, rawFeedScope.category, rawFeedScope.district);
        const fullArticleDispatch = synthesizeFullOriginalBody({
          headline: originalHeadline,
          rawSnippet: snippet || title,
          category: rawFeedScope.category,
          district: rawFeedScope.district,
          dateline,
          scope: rawFeedScope.scope,
        });

        parsed = {
          headline: originalHeadline,
          summary: fullArticleDispatch,
          category: rawFeedScope.category,
          district: rawFeedScope.district,
          tags: ['breaking', 'news', 'dispatch'],
          claims: [originalHeadline],
          summary_hi: undefined,
          summary_ur: undefined,
        };
      }

      // Enforce 3-Tier Geographic Scope Classifier on parsed output
      const geoResult = classifyNewsGeographicalScope(
        parsed.headline || title,
        parsed.summary || snippet || '',
        feed.name,
        parsed.category,
        link
      );

      const effectiveScope = geoResult.scope === 'International'
        ? 'International'
        : geoResult.scope === 'National'
        ? 'National'
        : 'State (Jammu & Kashmir)';

      const cleanEnglishHeadline = sanitizeHeadline(parsed.headline?.trim() || title);
      const rawCleanSummary = stripExternalSourcesFromText(parsed.summary || cleanEnglishHeadline);
      
      // Ensure dateline aligns with geographic scope (NEVER prepend Srinagar to National/International news!)
      const targetDateline = determineDatelineForScope(effectiveScope, `${cleanEnglishHeadline} ${rawCleanSummary}`, geoResult.district);
      const cleanSummary = sanitizeDatelineForScope(rawCleanSummary, effectiveScope, targetDateline);
      const normalizedSource = normalizeSourceName(feed.name, geoResult.category, geoResult.district);

      const payload = {
        source_name: normalizedSource,
        source_url: link,
        source_title: cleanEnglishHeadline,
        published_at: pubDate.toISOString(),
        summary: cleanSummary,
        summary_hi: parsed.summary_hi ? stripExternalSourcesFromText(parsed.summary_hi) : null,
        summary_ur: parsed.summary_ur ? stripExternalSourcesFromText(parsed.summary_ur) : null,
        category: geoResult.category,
        district: geoResult.district ? String(geoResult.district).toLowerCase() : null,
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        claims: Array.isArray(parsed.claims)
          ? parsed.claims.map((c) => stripExternalSourcesFromText(c))
          : [],
        status: 'pending',
      };

      const isGeminiRewritten = aiRewriteSucceeded;

      // Run 3-Tier Automatic AI Checks (Quality, Copyright, Relevance) + Strict AI Originality Guard
      const aiEvaluation = runAutomaticAiChecks({
        headline: cleanEnglishHeadline,
        summary: cleanSummary,
        category: geoResult.category,
        district: geoResult.district ? String(geoResult.district).toLowerCase() : null,
        claims: Array.isArray(parsed.claims) ? parsed.claims : [],
        sourceUrl: link,
        rawSourceTitle: title,
        isAiRewritten: isGeminiRewritten,
      });

      // Dual-Track Decision Engine:
      // STRICT REQUIREMENT: Only auto-approves if Gemini actively transformed the story AND passed all checks!
      if (aiEvaluation.passed && autoPublishEnabled && isGeminiRewritten) {
        const scheduledLiveAt = new Date(Date.now() + 5 * 60 * 1000);
        const cleanSlug = `${cleanEnglishHeadline.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)}-${Date.now().toString(36).slice(-4)}`;

        payload.claims = {
          auto_approved: true,
          ai_rewrite_success: true,
          scheduled_live_at: scheduledLiveAt.toISOString(),
          delay_minutes: 5,
          editorial_priority: aiEvaluation.editorialPriority,
          priority_label: aiEvaluation.priorityLabel,
          priority_score: aiEvaluation.priorityScore,
          ai_evaluation: aiEvaluation,
          original_claims: Array.isArray(parsed.claims) ? parsed.claims : [],
          raw_source_title: title,
        } as any;
        payload.status = 'pending'; // Stays in Pending Review with live countdown badge for 5 minutes!

        // Queue for consolidated batch digest email alert to editor (1 email per cycle)
        autoApprovedCycleBatch.push({
          articleId: cleanSlug,
          headline: cleanEnglishHeadline,
          summary: cleanSummary,
          category: geoResult.category,
          scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
          division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
          district: geoResult.district ? String(geoResult.district).toLowerCase() : null,
          platform: feed.name,
          sourceName: feed.name,
          sourceUrl: link,
          scheduledLiveAt,
          delayMinutes: 5,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
        });

        console.log(`  ⚡ [NewsIntel] Passed All Automatic AI Checks (Quality, Copyright, Relevance) -> Auto-Approved [${aiEvaluation.priorityLabel}]: "${cleanEnglishHeadline.slice(0, 60)}..."`);
      } else {
        // Routed to Manual: Editor Reviews (either failed automatic check or auto-publish disabled)
        payload.claims = {
          auto_approved: false,
          ai_rewrite_success: aiRewriteSucceeded,
          manual_review_required: true,
          editorial_priority: aiEvaluation.editorialPriority,
          priority_label: aiEvaluation.priorityLabel,
          priority_score: aiEvaluation.priorityScore,
          ai_evaluation: aiEvaluation,
          original_claims: Array.isArray(parsed.claims) ? parsed.claims : [],
          raw_source_title: title,
        } as any;
        payload.status = 'pending';
        console.log(`  👤 [NewsIntel] Routed to Manual Editor Review (${aiEvaluation.passed ? 'Auto-pilot disabled' : aiEvaluation.reasons.join('; ')}) [${aiEvaluation.priorityLabel}]: "${cleanEnglishHeadline.slice(0, 60)}..."`);
      }

      const postDup = areStoriesDuplicate(
        {
          title: cleanEnglishHeadline,
          rawTitle: title,
          body: cleanSummary,
          sourceUrl: link,
        },
        cycleKnownRecords,
        cycleKnownUrls
      );
      if (postDup.duplicate) {
        skipped++;
        continue;
      }

      const { error: insertErr } = await sb.from('ai_drafts').insert(payload);
      if (insertErr) {
        console.error(`[NewsIntel] Insert error:`, insertErr.message);
        errors.push(insertErr.message);
      } else {
        made++;
        recordStoryForFeedToday(feed, todayUsage, title);
        const canonLink = canonicalizeSourceUrl(link);
        if (canonLink) cycleKnownUrls.add(canonLink);
        cycleKnownRecords.push({
          source: 'staged',
          title: cleanEnglishHeadline,
          rawTitle: title,
          body: cleanSummary,
          sourceUrl: link,
        });
        recentKnownTitles.push(title);
        if (parsed.headline) recentKnownTitles.push(parsed.headline);

        // If auto-approved, register background timer to publish to website when 5 minutes expire
        if (autoPublishEnabled && aiEvaluation.passed) {
          setTimeout(async () => {
            try {
              await processDueAiDrafts(sb);
            } catch (timerErr) {
              console.warn('[NewsIntel] Background timer auto-publish error:', timerErr);
            }
          }, 5 * 60 * 1000);
        }
      }
    }
  }

  // Send single consolidated batch digest email alert to editor if stories were auto-approved
  if (autoApprovedCycleBatch.length > 0) {
    sendBatchAutoApprovedDigestEmail({
      articles: autoApprovedCycleBatch,
      dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
    }).catch((err) => console.warn('[NewsIntel] Batch digest email error:', err));
  }

  await recordAiHistoryEvent({
    service: sb,
    eventType: 'news_intel_cycle_completed',
    triggerSource: 'cron_radar',
    outcome: errors.length > 0 && made === 0 ? 'failed' : 'cron_run',
    summary: `News Intel Cycle completed: ${made} drafts created (${autoApprovedCycleBatch.length} auto-approved), ${skipped} skipped, ${errors.length} errors`,
    highlights: autoApprovedCycleBatch.map((a) => `Auto-approved: ${a.headline}`),
    failures: errors,
    error: errors[0] || null,
    counts: { made, skipped, autoApproved: autoApprovedCycleBatch.length, errorCount: errors.length },
  });

  return { made, skipped, errors };
}

/**
 * Autonomous Worker: Processes any pending AI drafts whose 5-minute auto-approval
 * grace countdown has elapsed and publishes them live to the website.
 */
export async function processDueAiDrafts(
  sb: SupabaseClient | any
): Promise<{ published: number; errors: string[] }> {
  const errors: string[] = [];
  let published = 0;

  try {
    const { data: newsroomSettings, error: settingsError } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    if (settingsError) {
      return { published: 0, errors: [`Could not read newsroom freshness settings: ${settingsError.message}`] };
    }
    const freshnessHours = normalizeNewsFreshnessHours(newsroomSettings?.value?.freshness_hours);

    const { data: pendingDrafts, error: fetchErr } = await sb
      .from('ai_drafts')
      .select('*')
      .eq('status', 'pending')
      .filter('claims->>auto_approved', 'eq', 'true')
      .order('created_at', { ascending: true })
      .limit(50);

    if (fetchErr || !pendingDrafts || pendingDrafts.length === 0) {
      return { published: 0, errors: fetchErr ? [fetchErr.message] : [] };
    }

    // Query default authoritative editorial profile to satisfy articles_enforce_integrity trigger
    const { data: authors } = await sb
      .from('profiles')
      .select('id, display_name, role')
      .limit(1);

    const defaultAuthor = authors?.[0] || null;
    const defaultAuthorId = defaultAuthor?.id || null;
    const defaultAuthorName = defaultAuthor?.display_name || 'KJCPL Ground Bureau';

    const now = new Date();
    const dueFingerprints = await loadExistingNewsFingerprintSet(sb, {
      includeRejectedDrafts: false,
      articleLimit: 1000,
      draftLimit: 400,
    }).catch(() => ({ urls: new Set<string>(), records: [] as ExistingStoryRecord[], recentTitles: [] as string[] }));
    const liveRecords: ExistingStoryRecord[] = dueFingerprints.records.filter(
      (r) => r.source === 'article' || r.status === 'approved'
    );

    for (const d of pendingDrafts) {
      const claims = d.claims;
      if (!claims || typeof claims !== 'object' || Array.isArray(claims)) continue;
      if (!claims.auto_approved || !claims.scheduled_live_at) continue;
      if (claims.ai_rewrite_success !== true) {
        errors.push(`Draft ${d.id} is missing verified AI rewrite provenance.`);
        continue;
      }

      const scheduledTime = new Date(claims.scheduled_live_at);
      if (scheduledTime > now) {
        // Not due yet; still within the 5-minute countdown buffer
        continue;
      }

      if (!isNewsWithinFreshnessWindow(d.published_at || d.created_at, freshnessHours)) {
        const { error: staleDraftError } = await sb
          .from('ai_drafts')
          .update({
            status: 'rejected',
            reviewed_by: `Auto-Skipped (>${freshnessHours}h Freshness Window)`,
          })
          .eq('id', d.id);
        if (staleDraftError) {
          errors.push(`Could not reject stale scheduled draft ${d.id}: ${staleDraftError.message}`);
        } else {
          errors.push(`Scheduled draft ${d.id} was rejected because it is outside the ${freshnessHours}-hour freshness window.`);
        }
        continue;
      }

      // Grace timer elapsed: publish live to website
      try {
        const rawCat = d.category || 'Local News';
        const canonicalCat = getCanonicalCategory(rawCat);
        const alreadyRewritten = claims.ai_rewrite_success === true;
        let headline = alreadyRewritten
          ? sanitizeHeadline((d.source_title || '').trim())
          : sanitizeHeadline(rewriteHeadlineOriginal((d.source_title || '').trim(), canonicalCat.name, d.district));
        let summary = stripExternalSourcesFromText((d.summary || headline).trim());
        let distinctExcerpt =
          typeof claims.excerpt === 'string' && claims.excerpt.trim().length >= 20
            ? claims.excerpt.replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '').trim()
            : '';

        if (countIntelSentences(summary) < 7 || summary.split(/\s+/).filter(Boolean).length < 100 || !distinctExcerpt) {
          try {
            const enrichedSource = await fetchSourceArticleContext(d.source_url, summary || headline);
            const rewritten = await rewriteNewsWithGemini({
              title: headline || d.source_title || '',
              excerpt: distinctExcerpt || summary,
              content: enrichedSource,
              category: canonicalCat.name,
              district: d.district || null,
              maxDurationMs: 20_000,
              minSentences: 7,
              maxSentences: 15,
              existingRecentTitles: dueFingerprints.recentTitles,
            });
            headline = sanitizeHeadline(rewritten.title) || headline;
            summary = stripExternalSourcesFromText(rewritten.content) || summary;
            distinctExcerpt = rewritten.excerpt
              .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
              .trim();
          } catch (enrichErr) {
            if (enrichErr instanceof DuplicateTopicError) {
              await sb
                .from('ai_drafts')
                .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
                .eq('id', d.id);
              continue;
            }
            console.warn(`[processDueAiDrafts] Enrichment fallback for ${d.id}:`, enrichErr instanceof Error ? enrichErr.message : enrichErr);
          }
        }

        const geoResult = classifyNewsGeographicalScope(headline, summary, d.source_name || '', canonicalCat.name, d.source_url);

        const summaryWords = summary.split(/\s+/).filter(Boolean).length;
        if (headline.length < 20 || summary.length < 80 || summaryWords < 15) {
          errors.push(`Draft ${d.id} has insufficient AI-rewritten content.`);
          continue;
        }
        summary = sanitizeDateline(summary, geoResult.dateline, geoResult.scope);

        // Pre-publish multi-layer duplicate guard against live articles and intra-batch articles
        const publishDupCheck = areStoriesDuplicate(
          {
            title: headline,
            rawTitle: typeof claims.raw_source_title === 'string' ? claims.raw_source_title : d.source_title,
            body: summary,
            sourceUrl: d.source_url,
          },
          liveRecords.filter((r) => r.id !== d.id)
        );
        if (publishDupCheck.duplicate) {
          await sb
            .from('ai_drafts')
            .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
            .eq('id', d.id);
          await recordAiHistoryEvent({
            service: sb,
            eventType: 'auto_publish_duplicate_blocked',
            triggerSource: 'cron_auto_publish',
            outcome: 'skipped_duplicate',
            summary: `Pre-publish duplicate guard blocked "${headline.slice(0, 120)}" (${publishDupCheck.reason})`,
            headline,
            sourceName: d.source_name || null,
            sourceUrl: d.source_url || null,
            draftId: d.id,
            rawDetails: { reason: publishDupCheck.reason, matchedTitle: publishDupCheck.matchedTitle },
          });
          console.log(`[processDueAiDrafts] Blocked duplicate story "${headline.slice(0, 60)}..." (${publishDupCheck.reason}: matches "${publishDupCheck.matchedTitle}").`);
          continue;
        }

        // Strict Anti-Copy Gate: Check against original raw wire title (not the AI draft headline)
        const rawWire = (claims.raw_source_title || claims.ai_evaluation?.rawSourceTitle || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const normalizedHead = headline.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (rawWire && normalizedHead === rawWire && !claims.auto_approved) {
          console.warn(`[processDueAiDrafts] Draft ${d.id} matches verbatim raw wire title. Holding in pending review.`);
          errors.push(`Draft ${d.id} requires Gemini / editorial transformation before publishing.`);
          continue;
        }

        // 1. Atomic Concurrency Lock: Claim this draft so no parallel worker or cron retry can process it twice
        const { data: claimedDraft, error: claimErr } = await sb
          .from('ai_drafts')
          .update({
            status: 'approved',
            reviewed_by: 'Autonomous Auto-Approve (In-Progress)',
          })
          .eq('id', d.id)
          .eq('status', 'pending')
          .select('id')
          .maybeSingle();

        if (claimErr || !claimedDraft) {
          // Another concurrent execution already claimed this draft
          continue;
        }

        // 2. Strict Deduplication Guard: Check if an article with identical title already exists
        const { data: existingArt } = await sb
          .from('articles')
          .select('id')
          .ilike('title', headline.slice(0, 200).trim())
          .maybeSingle();

        if (existingArt) {
          console.log(`[processDueAiDrafts] Article already exists for "${headline.slice(0, 50)}..." (ID: ${existingArt.id}). Skipping duplicate.`);
          continue;
        }

        const rawSlugBase = generateSlug(headline);
        const randomSuffix = Date.now().toString(36).slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
        const cleanSlug = `${rawSlugBase}-${randomSuffix}`.replace(/-+/g, '-').replace(/^-|-$/g, '');
        const nowIso = new Date().toISOString();
        const finalDistrict = (geoResult.district || d.district || null)?.toLowerCase() || null;

        // Resolve optional category_id
        const { data: catRecord } = await sb
          .from('categories')
          .select('id')
          .eq('slug', canonicalCat.slug)
          .maybeSingle();

        const leadExcerptSource =
          distinctExcerpt.length >= 20
            ? distinctExcerpt
            : summary.replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '').trim();
        const cleanExcerpt = buildPlainTextExcerpt(leadExcerptSource, 320);

        // 3. Insert article as draft to satisfy Supabase articles_integrity_trigger
        const { data: liveArticle, error: liveArtErr } = await sb
          .from('articles')
          .insert({
            title: headline.slice(0, 250),
            slug: cleanSlug,
            excerpt: cleanExcerpt,
            content: summary,
            category: canonicalCat.name,
            category_id: catRecord?.id || null,
            district: finalDistrict,
            featured_image_url: null, // Text-only website articles: images are reserved for FB/IG social broadcasts
            status: 'draft',
            author_id: defaultAuthorId,
            author_display_name: getCorrespondentForArticle({
              district: finalDistrict,
              category: canonicalCat.name,
              title: headline,
            }),
            ai_assisted: true,
            source_name: null,
            source_url: d.source_url || null,
          })
          .select('id')
          .single();

        if (liveArtErr) {
          console.error(`[processDueAiDrafts] Failed to create draft article for ${d.id}:`, liveArtErr.message);
          errors.push(liveArtErr.message);
          await recordAiHistoryEvent({
            service: sb,
            eventType: 'auto_publish_insert_failed',
            triggerSource: 'cron_auto_publish',
            outcome: 'failed',
            summary: `Auto-publish failed creating article for "${headline.slice(0, 120)}"`,
            headline,
            sourceName: d.source_name || null,
            sourceUrl: d.source_url || null,
            draftId: d.id,
            error: liveArtErr.message,
          });
          continue;
        }

        // 2. Transition draft -> review
        await sb
          .from('articles')
          .update({ status: 'review', updated_at: nowIso })
          .eq('id', liveArticle.id);

        // 3. Transition review -> published
        const { error: pubErr } = await sb
          .from('articles')
          .update({
            status: 'published',
            published_at: nowIso,
            published_by: defaultAuthorId,
            updated_at: nowIso,
          })
          .eq('id', liveArticle.id);

        if (pubErr) {
          console.warn(`[processDueAiDrafts] Status transition to published warning for ${liveArticle.id}:`, pubErr.message);
        }

        if (liveArticle) {
          liveRecords.push({
            id: liveArticle.id,
            source: 'staged',
            title: headline,
            rawTitle: d.source_title,
            body: summary,
            sourceUrl: d.source_url,
          });
          dueFingerprints.recentTitles.unshift(headline);
          // Version history
          try {
            await sb.from('article_versions').insert({
              article_id: liveArticle.id,
              version_number: 1,
              title: headline.slice(0, 250),
              excerpt: cleanExcerpt,
              content: summary,
            });
          } catch {
            // non-fatal version history insertion
          }

          if (d.summary_hi && typeof d.summary_hi === 'string' && d.summary_hi.trim().length > 0) {
            try {
              await sb.from('article_translations').insert({
                article_id: liveArticle.id,
                language_code: 'hi',
                title: headline.slice(0, 250),
                excerpt: buildPlainTextExcerpt(String(d.summary_hi), 320),
                content: String(d.summary_hi).trim(),
                status: 'published',
                published_at: nowIso,
                published_by: defaultAuthorId,
              });
            } catch {
              // non-fatal translation insertion
            }
          }

          if (d.summary_ur && typeof d.summary_ur === 'string' && d.summary_ur.trim().length > 0) {
            try {
              await sb.from('article_translations').insert({
                article_id: liveArticle.id,
                language_code: 'ur',
                title: headline.slice(0, 250),
                excerpt: buildPlainTextExcerpt(String(d.summary_ur), 320),
                content: String(d.summary_ur).trim(),
                status: 'published',
                published_at: nowIso,
                published_by: defaultAuthorId,
              });
            } catch {
              // non-fatal translation insertion
            }
          }

          try {
            const fbSettings = await getFacebookSettings(sb).catch(() => null);
            if (fbSettings?.auto_post_enabled) {
              postArticleToFacebook(
                sb,
                {
                  id: liveArticle.id,
                  title: headline.slice(0, 250),
                  slug: cleanSlug,
                  excerpt: summary.slice(0, 400),
                  content: summary,
                  image_url: null,
                  district: finalDistrict,
                  category: canonicalCat.name,
                  published_at: nowIso,
                },
                fbSettings
              ).catch((err) => console.warn('[processDueAiDrafts] Auto-FB error:', err));
            }
          } catch {
            // non-fatal auto-FB dispatch
          }

          // Update AI draft status to approved
          await sb
            .from('ai_drafts')
            .update({
              status: 'approved',
              reviewed_by: 'Autonomous Auto-Approve (Timer)',
            })
            .eq('id', d.id);

          published++;
          await recordAiHistoryEvent({
            service: sb,
            eventType: 'auto_publish_live',
            triggerSource: 'cron_auto_publish',
            outcome: 'published',
            summary: `Published live on countdown completion: "${headline.slice(0, 140)}"`,
            headline: headline.slice(0, 250),
            excerpt: cleanExcerpt,
            bodyPreview: summary.slice(0, 1800),
            highlights: [
              cleanExcerpt,
              `Slug: ${cleanSlug}`,
              `Published automatically when countdown elapsed`,
            ].filter(Boolean),
            category: canonicalCat.name,
            district: finalDistrict,
            sourceName: d.source_name || null,
            sourceUrl: d.source_url || null,
            articleId: liveArticle.id,
            draftId: d.id,
            rawDetails: { slug: cleanSlug, publishedAt: nowIso },
          });
          console.log(`⚡ [processDueAiDrafts] Timer elapsed -> Published live to website: "${headline.slice(0, 60)}" (Article ID: ${liveArticle.id})`);
        }
      } catch (err: any) {
        console.error(`[processDueAiDrafts] Error publishing draft ${d.id}:`, err);
        errors.push(err?.message || String(err));
        await recordAiHistoryEvent({
          service: sb,
          eventType: 'auto_publish_failed',
          triggerSource: 'cron_auto_publish',
          outcome: 'failed',
          summary: `Auto-publish threw error for draft ${d.id}`,
          draftId: d.id,
          sourceName: d.source_name || null,
          sourceUrl: d.source_url || null,
          error: err?.message || String(err),
        });
      }
    }
  } catch (err: any) {
    errors.push(err?.message || String(err));
  }

  return { published, errors };
}
