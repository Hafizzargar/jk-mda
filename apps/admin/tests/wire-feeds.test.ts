import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getConfiguredWireFeeds } from '../lib/newsroom/wire-feeds.ts';

const defaultFeeds = [
  {
    name: 'The Chenab Times (Rural Ground Bureau)',
    url: 'https://thechenabtimes.com/feed/',
    priorityTier: 1 as const,
    region: 'Chenab Valley',
    category: 'Local News',
  },
  {
    name: 'Chenab Valley Ground & Social Wire',
    url: 'https://news.google.com/rss/search?q=chenab',
    priorityTier: 1 as const,
    region: 'Chenab Valley',
    category: 'Local News',
  },
];

test('configured wires default to built-in feeds and legacy custom feeds', () => {
  const feeds = getConfiguredWireFeeds({
    custom_wire_feeds: [{
      name: 'Custom regional feed',
      url: 'https://example.com/feed.xml',
      region: 'Chenab Valley',
      category: 'Local News',
    }],
  }, defaultFeeds);

  assert.deepEqual(feeds.map((feed) => feed.name), [
    'The Chenab Times (Rural Ground Bureau)',
    'Chenab Valley Ground & Social Wire',
    'Custom regional feed',
  ]);
  assert.equal(feeds[2].priorityTier, 3);
});

test('managed wire settings become the authoritative CRUD list', () => {
  const editedFeed = {
    id: 'stable-feed-id',
    name: 'Chenab Valley Ground & Social Wire (Updated)',
    url: 'https://example.com/chenab.xml',
    priorityTier: 1,
    region: 'Chenab Valley',
    category: 'Local News',
  };
  const feeds = getConfiguredWireFeeds({ managed_wire_feeds: [editedFeed] }, defaultFeeds);

  assert.deepEqual(feeds, [editedFeed]);
  assert.equal(feeds.some((feed) => feed.name === 'The Chenab Times (Rural Ground Bureau)'), false);
});
