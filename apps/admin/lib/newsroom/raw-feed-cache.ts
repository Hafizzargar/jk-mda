import Parser from 'rss-parser';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isNewsWithinFreshnessWindow, OFFICIAL_NEWS_FEEDS } from './news-intel';
import { getConfiguredWireFeeds } from './wire-feeds';

export const NEWS_LATEST_CACHE_KEY = 'news_latest_feed_cache';
export const NEWS_LATEST_CACHE_MAX_AGE_MS = 10 * 60 * 1000;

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

export function paginateFreshRawNews(
  items: RawNewsFeedItem[],
  page: number,
  limit: number,
  freshnessHours: number,
  nowMs = Date.now()
): { items: RawNewsFeedItem[]; total: number; page: number; limit: number; totalPages: number } {
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit) || 10));
  const freshItems = items.filter((item) =>
    isNewsWithinFreshnessWindow(item.pubDate, freshnessHours, nowMs)
  );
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
  feeds = OFFICIAL_NEWS_FEEDS.filter((feed) => feed.priorityTier === 1).slice(0, 5)
): Promise<RawNewsFeedResult> {
  const parser = new Parser({
    timeout: 8000,
    headers: {
      'User-Agent': 'Mozilla/5.0 KJCPL-NewsIntelligence/1.0',
      Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
    },
  });
  const errors: string[] = [];

  const feedResults = await Promise.all(
    feeds.map(async (feed) => {
      try {
        const parsed = await parser.parseURL(feed.url);
        return (parsed.items || []).slice(0, 10).flatMap((item) => {
          const title = item.title?.trim();
          const link = item.link?.trim();
          if (!title || !link) return [];
          return [{
            feedName: feed.name,
            title,
            link,
            pubDate: item.isoDate || item.pubDate || '',
            contentSnippet: item.contentSnippet || item.content || '',
          }];
        });
      } catch (error) {
        const message = `Failed to fetch ${feed.name}: ${error instanceof Error ? error.message : String(error)}`;
        console.warn(`[RawFeeds] ${message}`);
        errors.push(message);
        return [];
      }
    })
  );
  const items = feedResults.flat().sort((a, b) => {
    const dateA = new Date(a.pubDate || 0).getTime();
    const dateB = new Date(b.pubDate || 0).getTime();
    return dateB - dateA;
  }).slice(0, 50);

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
  const activeFeeds = getConfiguredWireFeeds(settings, OFFICIAL_NEWS_FEEDS)
    .filter((feed) => feed.priorityTier === 1)
    .filter((feed) => !disabledFeeds.includes(feed.id) && !disabledFeeds.includes(feed.url) && !disabledFeeds.includes(feed.name))
    .slice(0, 5);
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
