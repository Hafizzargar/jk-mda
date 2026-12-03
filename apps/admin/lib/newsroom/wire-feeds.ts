import type { OfficialNewsFeed } from './news-intel';
import { normalizeDailyLimit } from './editorial-importance';
import { facebookChannelsToWireFeeds, getConfiguredFacebookChannels } from './facebook-channels';

export interface ManagedWireFeed extends OfficialNewsFeed {
  id: string;
  dailyLimit?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeFeed(value: unknown): ManagedWireFeed | null {
  if (!isRecord(value)) return null;

  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  if (!name || !url) return null;

  const tier = Number(value.priorityTier);
  const priorityTier = Number.isInteger(tier) && tier >= 1 && tier <= 4
    ? tier as 1 | 2 | 3 | 4
    : 3;

  const hasExplicitLimit =
    value.dailyLimit !== undefined &&
    value.dailyLimit !== null &&
    value.dailyLimit !== '' &&
    Number.isFinite(Number(value.dailyLimit));

  return {
    id: typeof value.id === 'string' && value.id.trim() ? value.id.trim() : url,
    name,
    url,
    priorityTier,
    region: typeof value.region === 'string' && value.region.trim() ? value.region.trim() : 'Jammu & Kashmir',
    category: typeof value.category === 'string' && value.category.trim() ? value.category.trim() : 'Regional News',
    ...(hasExplicitLimit ? { dailyLimit: normalizeDailyLimit(value.dailyLimit) } : {}),
  };
}

export function getConfiguredWireFeeds(
  settings: unknown,
  defaultFeeds: OfficialNewsFeed[]
): ManagedWireFeed[] {
  const settingsValue = isRecord(settings) ? settings : {};
  const feeds = Array.isArray(settingsValue.managed_wire_feeds)
    ? settingsValue.managed_wire_feeds
    : [
        ...defaultFeeds,
        ...(Array.isArray(settingsValue.custom_wire_feeds) ? settingsValue.custom_wire_feeds : []),
      ];

  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const normalized: ManagedWireFeed[] = [];

  for (const candidate of feeds) {
    const feed = normalizeFeed(candidate);
    if (!feed || seenIds.has(feed.id) || seenUrls.has(feed.url)) continue;
    seenIds.add(feed.id);
    seenUrls.add(feed.url);
    normalized.push(feed);
  }

  return normalized;
}

/**
 * Merges configured Wire Feeds and active Managed Facebook Channels into one
 * de-duplicated intake feed list for live news collection and auto-approval.
 */
export function getAllConfiguredIntakeFeeds(
  settings: unknown,
  defaultFeeds: OfficialNewsFeed[]
): ManagedWireFeed[] {
  const wireFeeds = getConfiguredWireFeeds(settings, defaultFeeds);
  const fbFeeds = facebookChannelsToWireFeeds(getConfiguredFacebookChannels(settings));
  const seenUrls = new Set(wireFeeds.map((f) => f.url));
  const merged: ManagedWireFeed[] = [...wireFeeds];
  for (const fb of fbFeeds) {
    if (!seenUrls.has(fb.url)) {
      seenUrls.add(fb.url);
      merged.push(fb);
    }
  }
  return merged;
}
