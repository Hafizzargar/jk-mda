import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateNewsImportance,
  getCountForFeedToday,
  getCountForPersonToday,
  getFeedDailyLimit,
  recordStoryForFeedToday,
  type DailySourceUsage,
} from '../lib/newsroom/editorial-importance.ts';
import { paginateFreshRawNews, type RawNewsFeedItem } from '../lib/newsroom/raw-feed-cache.ts';
import { getConfiguredWireFeeds } from '../lib/newsroom/wire-feeds.ts';
import { OFFICIAL_NEWS_FEEDS } from '../lib/newsroom/news-intel.ts';
import { runAutomaticAiChecks } from '../lib/newsroom/ai-checks.ts';

test('getFeedDailyLimit sets default quotas for Greater Kashmir, Kashmir Observer, Daily Excelsior, and allows dynamic overrides', () => {
  const feeds = getConfiguredWireFeeds({}, OFFICIAL_NEWS_FEEDS);
  const byName = new Map(feeds.map((feed) => [feed.name, feed]));

  assert.equal(getFeedDailyLimit(byName.get('Greater Kashmir')!), 10);
  assert.equal(getFeedDailyLimit(byName.get('Kashmir Observer')!), 7);
  assert.equal(getFeedDailyLimit(byName.get('Daily Excelsior')!), 8);
  assert.equal(getFeedDailyLimit({ name: 'Mehraj Malik (Google News)', url: 'https://news.google.com/rss/search?q=Mehraj+Malik' }), 2);

  // Dynamic override persisted in settings takes precedence
  const overridden = getConfiguredWireFeeds({
    managed_wire_feeds: [
      {
        id: 'gk',
        name: 'Greater Kashmir',
        url: 'https://www.greaterkashmir.com/feed/',
        priorityTier: 1,
        region: 'Kashmir Valley',
        category: 'Local News',
        dailyLimit: 14,
      },
    ],
  }, OFFICIAL_NEWS_FEEDS);
  assert.equal(getFeedDailyLimit(overridden[0]), 14);
});

test('evaluateNewsImportance prioritizes war, accidents, works progress, hospital effects, issues and filters business fluff', () => {
  const war = evaluateNewsImportance('Cross-border shelling reported along LoC sectors, 2 injured');
  const accident = evaluateNewsImportance('Fatal bus accident on NH-44 in Ramban, rescue underway');
  const hospital = evaluateNewsImportance('GMC Srinagar resident doctors flag critical medicine shortage in hospital ward');
  const works = evaluateNewsImportance('BRO accelerates Zojila tunnel works progress ahead of snowfall');
  const fluff = evaluateNewsImportance("Startup funding nearly doubles to $1.6 billion in Q3 market rally", 'Sensex surges on new IPO valuation.');
  const termFluff = evaluateNewsImportance('Who Should Consider Buying a ₹10 Crore Term Insurance Plan');

  assert.equal(war.important, true);
  assert.equal(accident.important, true);
  assert.equal(hospital.important, true);
  assert.equal(works.important, true);
  assert.ok(war.score > 0 && accident.score > 0 && hospital.score > 0 && works.score > 0);

  assert.equal(fluff.blockedAsFluff, true);
  assert.equal(fluff.important, false);
  assert.equal(termFluff.blockedAsFluff, true);
});

test('paginateFreshRawNews removes promotional business fluff and surfaces high-importance stories first', () => {
  const now = Date.parse('2026-12-03T12:00:00.000Z');
  const items: RawNewsFeedItem[] = [
    {
      feedName: 'Test Wire',
      title: 'Sensex surges as Q3 net profit beats estimates for luxury brand launch',
      link: 'https://example.com/promo',
      pubDate: new Date(now - 60_000).toISOString(),
      contentSnippet: 'Shares rose sharply on quarterly results and new showroom opening.',
    },
    {
      feedName: 'Test Wire',
      title: 'General municipal meeting concludes in auditorium',
      link: 'https://example.com/general',
      pubDate: new Date(now - 120_000).toISOString(),
      contentSnippet: 'Routine attendees shared brief remarks.',
    },
    {
      feedName: 'Greater Kashmir',
      title: 'Hospital emergency ward sees rush after NH-44 landslide accident traps commuters',
      link: 'https://www.greaterkashmir.com/kashmir/nh44-rescue',
      pubDate: new Date(now - 180_000).toISOString(),
      contentSnippet: 'Doctors and rescue teams rushed to treat injured passengers.',
    },
  ];

  const page = paginateFreshRawNews(items, 1, 10, 6, now);
  assert.equal(page.total, 2);
  assert.equal(page.items[0].link, 'https://www.greaterkashmir.com/kashmir/nh44-rescue');
  assert.equal(page.items[1].link, 'https://example.com/general');
});

test('runAutomaticAiChecks holds promotional business fluff for manual review', () => {
  const evalResult = runAutomaticAiChecks({
    headline: 'Tech Startup Raises $50M Series B Funding Round for Luxury Watch Launch',
    summary: 'MUMBAI — The consumer electronics brand unveiled a new luxury smartwatch line after closing its Series B venture capital funding round this week.',
    category: 'Business',
    isAiRewritten: true,
    rawSourceTitle: 'Original Different Headline',
  });

  assert.equal(evalResult.checks.relevance.passed, false);
  assert.equal(evalResult.passed, false);
  assert.equal(evalResult.decision, 'manual_review_required');
});

test('daily source and famous person counters track counts accurately by feed name, host, and person', () => {
  const usage: DailySourceUsage = {
    byName: new Map(),
    byHost: new Map(),
    titles: [],
  };

  const gkFeed = { name: 'Greater Kashmir', url: 'https://www.greaterkashmir.com/feed/' };
  const koFeed = { name: 'Kashmir Observer', url: 'https://kashmirobserver.net/feed/' };
  const mehrajFeed = { name: 'Mehraj Malik (Google News)', url: 'https://news.google.com/rss/search?q=Mehraj+Malik' };

  recordStoryForFeedToday(gkFeed, usage, 'Headline 1');
  recordStoryForFeedToday({ name: 'Another Desk', url: 'https://www.greaterkashmir.com/post-2' }, usage, 'Headline 2');
  recordStoryForFeedToday(koFeed, usage, 'KO Headline');
  recordStoryForFeedToday(mehrajFeed, usage, 'Mehraj Malik raises Doda hospital issue');

  assert.equal(getCountForFeedToday(gkFeed, usage), 2);
  assert.equal(getCountForFeedToday(koFeed, usage), 1);
  assert.equal(getCountForPersonToday('Mehraj Malik', usage), 1);
});
