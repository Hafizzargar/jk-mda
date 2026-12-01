import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error('Missing Supabase URL or service key.');
  process.exit(1);
}

const DEFAULT_FEEDS = [
  { name: 'Greater Kashmir', url: 'https://www.greaterkashmir.com/feed/', priorityTier: 1 },
  { name: 'Kashmir Observer', url: 'https://kashmirobserver.net/feed/', priorityTier: 1 },
  { name: 'Kashmir Times', url: 'https://kashmirtimes.com/feed/', priorityTier: 1 },
  { name: 'Daily Excelsior', url: 'https://news.google.com/rss/search?q=site:dailyexcelsior.com+when:2d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Kashmir Life', url: 'https://kashmirlife.net/feed/', priorityTier: 1 },
  { name: 'Rising Kashmir', url: 'https://risingkashmir.com/feed/', priorityTier: 1 },
  { name: 'The Chenab Times (Rural Ground Bureau)', url: 'https://thechenabtimes.com/feed/', priorityTier: 1 },
  { name: 'Cross Town News (Rural Administration & Civic)', url: 'https://news.google.com/rss/search?q=site:crosstownnews.in+when:7d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Chenab Valley Ground & Social Wire', url: 'https://news.google.com/rss/search?q=(Doda+OR+Kishtwar+OR+Ramban+OR+Banihal+OR+Bhaderwah+OR+Thathri+OR+Assar)+(issue+OR+accident+OR+power+OR+road+OR+water+OR+hospital+OR+protest+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Chenab Valley Civic & District Administration Wire', url: 'https://news.google.com/rss/search?q=(Doda+OR+Kishtwar+OR+Ramban+OR+Bhaderwah+OR+Banihal)+(NH244+OR+NH44+OR+DC+OR+administration+OR+landslide+OR+weather+OR+traffic+OR+snow)+when:7d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Pir Panjal Ground & Social Wire (Rajouri & Poonch)', url: 'https://news.google.com/rss/search?q=(Rajouri+OR+Poonch+OR+Mendhar+OR+Surankote+OR+Thanamandi+OR+Nowshera)+(issue+OR+accident+OR+border+OR+road+OR+power+OR+hospital+OR+protest+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Pir Panjal Civic & Mughal Road Wire', url: 'https://news.google.com/rss/search?q=(Poonch+OR+Rajouri+OR+Surankote+OR+Mendhar)+(%22Mughal+Road%22+OR+DC+OR+administration+OR+weather+OR+traffic+OR+hospital)+when:7d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Leh & Ladakh Ground & Social Wire (Leh & Kargil)', url: 'https://news.google.com/rss/search?q=(Leh+OR+Kargil+OR+Ladakh+OR+Zojila+OR+Drass)+(issue+OR+snow+OR+pass+OR+highway+OR+water+OR+protest+OR+LAHDC+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'Leh & Kargil Frontier Administration Watch', url: 'https://news.google.com/rss/search?q=(Leh+OR+Kargil+OR+Ladakh+OR+Zojila+OR+Drass)+(LAHDC+OR+administration+OR+highway+OR+weather+OR+status)+when:7d&hl=en-IN&gl=IN&ceid=IN:en', priorityTier: 1 },
  { name: 'The Hindu National', url: 'https://www.thehindu.com/news/national/feeder/default.rss', priorityTier: 2 },
  { name: 'Al Jazeera International', url: 'https://www.aljazeera.com/xml/rss/all.xml', priorityTier: 4 },
  { name: 'BBC World News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', priorityTier: 4 },
];

const FEED_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
};

const parser = new Parser();
const client = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: settingsRow } = await client
  .from('site_settings')
  .select('value')
  .eq('key', 'newsroom_auto_pilot')
  .maybeSingle();

const settings = settingsRow?.value && typeof settingsRow.value === 'object' ? settingsRow.value : {};
const disabledFeeds = Array.isArray(settings.disabled_wire_feeds) ? settings.disabled_wire_feeds : [];
const candidateFeeds = Array.isArray(settings.managed_wire_feeds)
  ? settings.managed_wire_feeds
  : [
      ...DEFAULT_FEEDS,
      ...(Array.isArray(settings.custom_wire_feeds) ? settings.custom_wire_feeds : []),
    ];

const feeds = candidateFeeds
  .filter((feed) => feed && typeof feed.name === 'string' && typeof feed.url === 'string')
  .filter((feed) => !disabledFeeds.includes(feed.id) && !disabledFeeds.includes(feed.url) && !disabledFeeds.includes(feed.name))
  .sort((a, b) => (Number(a.priorityTier) || 3) - (Number(b.priorityTier) || 3));

const parseTime = (value) => {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : 0;
};
const isGoogleNews = (url) => {
  try {
    return new URL(url).hostname.toLowerCase() === 'news.google.com';
  } catch {
    return false;
  }
};

const errors = [];
async function fetchOne(feed) {
  try {
    const response = await fetch(feed.url, {
      headers: FEED_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      throw new Error(`Status code ${response.status}`);
    }
    const xml = await response.text();
    const parsed = await parser.parseString(xml);
    return (parsed.items || [])
      .flatMap((item) => {
        const title = item.title?.trim();
        const link = item.link?.trim();
        if (!title || !link) return [];
        return [{
          feedName: feed.name,
          title,
          link,
          pubDate: item.isoDate || item.pubDate || '',
          contentSnippet: item.contentSnippet || item.summary || item.content || '',
        }];
      })
      .sort((a, b) => parseTime(b.pubDate) - parseTime(a.pubDate))
      .slice(0, 25);
  } catch (error) {
    const message = `${feed.name}: ${error instanceof Error ? error.message : String(error)}`;
    console.warn(`[NewsLatestFeedRadar] ${message}`);
    errors.push(message);
    return [];
  }
}

const directPromise = Promise.all(feeds.filter((f) => !isGoogleNews(f.url)).map(fetchOne));
const googleFeeds = feeds.filter((f) => isGoogleNews(f.url));
const googleResults = [];
for (let i = 0; i < googleFeeds.length; i += 3) {
  googleResults.push(...(await Promise.all(googleFeeds.slice(i, i + 3).map(fetchOne))));
  if (i + 3 < googleFeeds.length) {
    await new Promise((r) => setTimeout(r, 100));
  }
}
const results = [...(await directPromise), ...googleResults];

if (feeds.length > 0 && errors.length === feeds.length) {
  console.error('[NewsLatestFeedRadar] All configured RSS feeds failed; existing cache was not changed.');
  process.exit(1);
}

const seenLinks = new Set();
const items = results
  .flat()
  .sort((a, b) => parseTime(b.pubDate) - parseTime(a.pubDate))
  .filter((item) => {
    if (seenLinks.has(item.link)) return false;
    seenLinks.add(item.link);
    return true;
  })
  .slice(0, 250);
const fetchedAt = new Date().toISOString();
const { error } = await client.from('site_settings').upsert({
  key: 'news_latest_feed_cache',
  value: { items, errors, fetchedAt },
  description: 'Latest raw RSS items shown in News Latest',
}, { onConflict: 'key' });

if (error) {
  console.error(`[NewsLatestFeedRadar] Could not update News Latest cache: ${error.message}`);
  process.exit(1);
}

console.log(`[NewsLatestFeedRadar] Cached ${items.length} RSS items at ${fetchedAt}; no AI was called.`);
