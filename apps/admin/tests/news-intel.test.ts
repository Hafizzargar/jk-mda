import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isNewsWithinFreshnessWindow,
  normalizeNewsFreshnessHours,
  OFFICIAL_NEWS_FEEDS,
} from '../lib/newsroom/news-intel.ts';
import {
  fetchRawNewsFeeds,
  paginateFreshRawNews,
  type FeedParserLike,
  type RawNewsFeedItem,
} from '../lib/newsroom/raw-feed-cache.ts';

test('RSS freshness follows the configured 6-hour or 12-hour window', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const sixHoursAgo = new Date(now - 6 * 60 * 60 * 1000);
  const sixHoursAndOneMsAgo = new Date(sixHoursAgo.getTime() - 1);
  const twelveHoursAgo = new Date(now - 12 * 60 * 60 * 1000);

  assert.equal(isNewsWithinFreshnessWindow(sixHoursAgo, 6, now), true);
  assert.equal(isNewsWithinFreshnessWindow(sixHoursAndOneMsAgo, 6, now), false);
  assert.equal(isNewsWithinFreshnessWindow(twelveHoursAgo, 12, now), true);
  assert.equal(isNewsWithinFreshnessWindow(twelveHoursAgo, 6, now), false);
});

test('News Latest supports individually selected one, ten, and fourteen hour windows', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const ages = [1, 10, 14].map((hours) => ({
    title: `${hours}h old`,
    pubDate: new Date(now - hours * 60 * 60 * 1000).toISOString(),
  }));

  assert.deepEqual(
    ages.filter((item) => isNewsWithinFreshnessWindow(item.pubDate, 1, now)).map((item) => item.title),
    ['1h old']
  );
  assert.deepEqual(
    ages.filter((item) => isNewsWithinFreshnessWindow(item.pubDate, 10, now)).map((item) => item.title),
    ['1h old', '10h old']
  );
  assert.deepEqual(
    ages.filter((item) => isNewsWithinFreshnessWindow(item.pubDate, 14, now)).map((item) => item.title),
    ['1h old', '10h old', '14h old']
  );
});

test('News Latest custom range includes both endpoints and excludes stories outside the range', () => {
  const fromMs = Date.parse('2026-12-01T10:00:00.000Z');
  const toMs = Date.parse('2026-12-01T11:50:00.000Z');
  const items: RawNewsFeedItem[] = [
    { feedName: 'A', title: 'Before range', link: 'https://example.com/before', pubDate: new Date(fromMs - 1).toISOString(), contentSnippet: '' },
    { feedName: 'A', title: 'Range start', link: 'https://example.com/start', pubDate: new Date(fromMs).toISOString(), contentSnippet: '' },
    { feedName: 'A', title: 'Range end', link: 'https://example.com/end', pubDate: new Date(toMs).toISOString(), contentSnippet: '' },
    { feedName: 'A', title: 'After range', link: 'https://example.com/after', pubDate: new Date(toMs + 1).toISOString(), contentSnippet: '' },
  ];

  const result = paginateFreshRawNews(items, 1, 10, 6, toMs, { fromMs, toMs });

  assert.equal(result.total, 2);
  assert.deepEqual(result.items.map((item) => item.title), ['Range start', 'Range end']);
});

test('RSS freshness rejects missing or invalid publication dates', () => {
  assert.equal(isNewsWithinFreshnessWindow(undefined, 6), false);
  assert.equal(isNewsWithinFreshnessWindow('not-a-date', 12), false);
});

test('freshness setting uses a safe default and clamps supported values', () => {
  assert.equal(normalizeNewsFreshnessHours(undefined), 6);
  assert.equal(normalizeNewsFreshnessHours(12), 12);
  assert.equal(normalizeNewsFreshnessHours(100), 72);
});

test('News Latest removes stale stories before paginating the remaining results', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const items: RawNewsFeedItem[] = [
    { feedName: 'A', title: 'Recent 1', link: 'https://example.com/1', pubDate: new Date(now - 1_000).toISOString(), contentSnippet: '' },
    { feedName: 'A', title: 'Old story', link: 'https://example.com/old', pubDate: new Date(now - 7 * 60 * 60 * 1000).toISOString(), contentSnippet: '' },
    { feedName: 'A', title: 'Recent 2', link: 'https://example.com/2', pubDate: new Date(now - 2_000).toISOString(), contentSnippet: '' },
  ];

  const firstPage = paginateFreshRawNews(items, 1, 1, 6, now);
  const secondPage = paginateFreshRawNews(items, 2, 1, 6, now);

  assert.equal(firstPage.total, 2);
  assert.equal(firstPage.totalPages, 2);
  assert.equal(firstPage.items[0].title, 'Recent 1');
  assert.equal(secondPage.items[0].title, 'Recent 2');
});

test('OFFICIAL_NEWS_FEEDS includes Greater Kashmir, Kashmir Observer, and Kashmir Times', () => {
  const byName = new Map(OFFICIAL_NEWS_FEEDS.map((feed) => [feed.name, feed]));
  assert.equal(byName.get('Greater Kashmir')?.url, 'https://www.greaterkashmir.com/feed/');
  assert.equal(byName.get('Kashmir Observer')?.url, 'https://kashmirobserver.net/feed/');
  assert.equal(byName.get('Kashmir Times')?.url, 'https://kashmirtimes.com/feed/');
  assert.equal(byName.get('Kashmir Times')?.priorityTier, 1);
});

test('fetchRawNewsFeeds fetches all active feeds beyond 5, sorts per-feed newest-first, and keeps >50 items', async () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const feeds = Array.from({ length: 10 }, (_, idx) => ({
    name: idx === 9 ? 'Custom World Feed' : `Feed ${idx + 1}`,
    url: `https://example${idx + 1}.com/feed/`,
    priorityTier: (idx === 9 ? 4 : 1) as 1 | 4,
  }));

  const parser: FeedParserLike = {
    async parseURL(url: string) {
      // Simulate an unsorted RSS feed with 30 items where the newest item appears last
      const feedIndex = feeds.findIndex((f) => f.url === url);
      const items = Array.from({ length: 30 }, (_, itemIdx) => ({
        title: `Feed ${feedIndex + 1} Item ${itemIdx + 1}`,
        link: `https://example${feedIndex + 1}.com/story-${itemIdx + 1}`,
        isoDate: new Date(now - (30 - itemIdx) * 60_000).toISOString(),
        contentSnippet: 'Detailed verified ground reporting snippet.',
      }));
      return { items };
    },
  };

  const result = await fetchRawNewsFeeds(feeds, parser);
  assert.equal(result.errors.length, 0);
  // 10 feeds * 25 items each = 250 items (no 5-feed cutoff, no 50-item cap)
  assert.equal(result.items.length, 250);
  assert.ok(result.items.some((item) => item.feedName === 'Feed 6'));
  assert.ok(result.items.some((item) => item.feedName === 'Custom World Feed'));
  // Ensure per-feed sorting picked Item 30 (newest), not Item 1 (oldest)
  assert.ok(result.items.some((item) => item.title === 'Feed 1 Item 30'));
  assert.ok(!result.items.some((item) => item.title === 'Feed 1 Item 1'));
});
