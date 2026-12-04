import Parser from 'rss-parser';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isNewsWithinFreshnessWindow,
  OFFICIAL_NEWS_FEEDS,
  type OfficialNewsFeed,
} from './news-intel';
import { evaluateNewsImportance } from './editorial-importance';
import { getAllConfiguredIntakeFeeds } from './wire-feeds';

export const NEWS_LATEST_CACHE_KEY = 'news_latest_feed_cache';
export const NEWS_LATEST_CACHE_MAX_AGE_MS = 10 * 60 * 1000;
const MAX_ITEMS_PER_FEED = 25;
const MAX_CACHED_RAW_ITEMS = 250;
const FEED_FETCH_TIMEOUT_MS = 10_000;
const GOOGLE_NEWS_HOST = 'news.google.com';
const GOOGLE_NEWS_CONCURRENCY = 3;
const GOOGLE_NEWS_BATCH_DELAY_MS = 200;
const FEED_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
};

export interface RawNewsFeedItem {
  feedName: string;
  title: string;
  link: string;
  pubDate: string;
  contentSnippet: string;
}

export interface RawNewsFeedResult {
  items: RawNewsFeedItem[];
  errors: string[];
  fetchedAt: string;
}

export interface FeedParserLike {
  parseURL: (url: string) => Promise<{
    items?: Array<{
      title?: string;
      link?: string;
      isoDate?: string;
      pubDate?: string;
      contentSnippet?: string;
      content?: string;
      summary?: string;
    }>;
  }>;
}

function isGoogleNewsFeed(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === GOOGLE_NEWS_HOST;
  } catch {
    return false;
  }
}

function parseItemTimestamp(pubDate: string): number {
  const parsed = Date.parse(pubDate);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function parseFeedXml(
  url: string,
  parser: Parser,
  parserOverride?: FeedParserLike
): ReturnType<FeedParserLike['parseURL']> {
  if (parserOverride) {
    return parserOverride.parseURL(url);
  }
  const response = await fetch(url, {
    headers: FEED_HEADERS,
    signal: AbortSignal.timeout(FEED_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Status code ${response.status}`);
  }
  let xml = await response.text();
  // Sanitize raw XML entities (e.g. unescaped & in URLs or malformed HTML entities like Line 36 Column 124 Char: =)
  xml = xml
    .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return parser.parseString(xml);
}

async function fetchSingleFeed(
  feed: Pick<OfficialNewsFeed, 'name' | 'url'>,
  parser: Parser,
  errors: string[],
  parserOverride?: FeedParserLike
): Promise<RawNewsFeedItem[]> {
  try {
    const parsed = await parseFeedXml(feed.url, parser, parserOverride);
    return (parsed.items || [])
      .flatMap((item) => {
        const title = item.title?.trim();
        const link = item.link?.trim();
        if (!title || !link) return [];
        const pubDate = item.isoDate || item.pubDate || '';
        const snippet = item.contentSnippet || item.summary || item.content || '';
        if (evaluateNewsImportance(title, snippet).blockedAsFluff) {
          return [];
        }
        return [{
          feedName: feed.name,
          title,
          link,
          pubDate,
          contentSnippet: snippet,
        }];
      })
      .sort((a, b) => parseItemTimestamp(b.pubDate) - parseItemTimestamp(a.pubDate))
      .slice(0, MAX_ITEMS_PER_FEED);
  } catch (error) {
    const message = `Failed to fetch ${feed.name}: ${error instanceof Error ? error.message : String(error)}`;
    console.warn(`[RawFeeds] ${message}`);
    errors.push(message);
    return [];
  }
}

export function paginateFreshRawNews(
  items: RawNewsFeedItem[],
  page: number,
  limit: number,
  freshnessHours: number,
  nowMs = Date.now(),
  customRange?: { fromMs: number; toMs: number }
): { items: RawNewsFeedItem[]; total: number; page: number; limit: number; totalPages: number } {
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit) || 10));
  const freshItems = items
    .filter((item) => {
      if (customRange) {
        const publishedAtMs = Date.parse(item.pubDate);
        const inRange =
          Number.isFinite(publishedAtMs) &&
          publishedAtMs >= customRange.fromMs &&
          publishedAtMs <= customRange.toMs;
        if (!inRange) return false;
      } else if (!isNewsWithinFreshnessWindow(item.pubDate, freshnessHours, nowMs)) {
        return false;
      }
      return !evaluateNewsImportance(item.title, item.contentSnippet).blockedAsFluff;
    })
    .map((item) => ({
      item,
      importanceScore: evaluateNewsImportance(item.title, item.contentSnippet).score,
    }))
    .sort((a, b) => b.importanceScore - a.importanceScore)
    .map((entry) => entry.item);
  const total = freshItems.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(page) || 1));
  const start = (safePage - 1) * safeLimit;

  return {
    items: freshItems.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}

export async function fetchRawNewsFeeds(
  feeds: Array<Pick<OfficialNewsFeed, 'name' | 'url' | 'priorityTier'>> = OFFICIAL_NEWS_FEEDS,
  parserOverride?: FeedParserLike
): Promise<RawNewsFeedResult> {
  const parser = new Parser();
  const errors: string[] = [];
  const orderedFeeds = [...feeds].sort((a, b) => (a.priorityTier || 3) - (b.priorityTier || 3));
  const directFeeds = orderedFeeds.filter((feed) => !isGoogleNewsFeed(feed.url));
  const googleFeeds = orderedFeeds.filter((feed) => isGoogleNewsFeed(feed.url));

  const directResultsPromise = Promise.all(
    directFeeds.map((feed) => fetchSingleFeed(feed, parser, errors, parserOverride))
  );

  // Stagger Google News RSS requests to avoid HTTP 429 rate-limit responses.
  const googleResults: RawNewsFeedItem[][] = [];
  for (let i = 0; i < googleFeeds.length; i += GOOGLE_NEWS_CONCURRENCY) {
    const batch = googleFeeds.slice(i, i + GOOGLE_NEWS_CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map((feed) => fetchSingleFeed(feed, parser, errors, parserOverride))
    );
    googleResults.push(...batchResults);
    if (i + GOOGLE_NEWS_CONCURRENCY < googleFeeds.length) {
      await new Promise((resolve) => setTimeout(resolve, GOOGLE_NEWS_BATCH_DELAY_MS));
    }
  }

  const directResults = await directResultsPromise;
  const seenLinks = new Set<string>();
  const items = [...directResults, ...googleResults]
    .flat()
    .sort((a, b) => parseItemTimestamp(b.pubDate) - parseItemTimestamp(a.pubDate))
    .filter((item) => {
      if (seenLinks.has(item.link)) return false;
      seenLinks.add(item.link);
      return true;
    })
    .slice(0, MAX_CACHED_RAW_ITEMS);

  return { items, errors, fetchedAt: new Date().toISOString() };
}

export async function refreshRawNewsFeedCache(
  client: SupabaseClient
): Promise<RawNewsFeedResult> {
  const { data: settingsRow, error: settingsError } = await client
    .from('site_settings')
    .select('value')
    .eq('key', 'newsroom_auto_pilot')
    .maybeSingle();
  if (settingsError) {
    throw new Error(`Could not read newsroom wire feeds: ${settingsError.message}`);
  }

  const settings = settingsRow?.value;
  const disabledFeeds: string[] = Array.isArray(settings?.disabled_wire_feeds)
    ? settings.disabled_wire_feeds
    : [];
  const activeFeeds = getAllConfiguredIntakeFeeds(settings, OFFICIAL_NEWS_FEEDS)
    .filter((feed) => !disabledFeeds.includes(feed.id) && !disabledFeeds.includes(feed.url) && !disabledFeeds.includes(feed.name));
  const result = await fetchRawNewsFeeds(activeFeeds);
  if (activeFeeds.length > 0 && result.errors.length === activeFeeds.length) {
    throw new Error('All configured News Latest RSS feeds failed; the existing cache was not changed.');
  }

  const { error } = await client.from('site_settings').upsert({
    key: NEWS_LATEST_CACHE_KEY,
    value: {
      items: result.items,
      fetchedAt: result.fetchedAt,
      errors: result.errors,
    },
    description: 'Latest raw RSS items shown in News Latest',
  }, { onConflict: 'key' });

  if (error) {
    throw new Error(`Could not save News Latest feed cache: ${error.message}`);
  }

  return result;
}
