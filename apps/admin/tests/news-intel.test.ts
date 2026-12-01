import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewsWithinFreshnessWindow, normalizeNewsFreshnessHours } from '../lib/newsroom/news-intel.ts';
import { paginateFreshRawNews, type RawNewsFeedItem } from '../lib/newsroom/raw-feed-cache.ts';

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
