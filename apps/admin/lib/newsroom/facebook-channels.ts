import type { OfficialNewsFeed } from './news-intel';
import { normalizeDailyLimit } from './editorial-importance';

export interface ManagedFacebookChannel {
  id: string;
  name: string;
  facebookUrl: string;
  feedUrl: string;
  region: string;
  district: string | null;
  category: string;
  priorityTier: 1 | 2 | 3 | 4;
  dailyLimit: number;
  status: 'active' | 'disabled';
  blockPromotions: boolean;
  notes?: string;
}

export const DEFAULT_FACEBOOK_CHANNELS: ManagedFacebookChannel[] = [
  {
    id: 'fb-chenab-times',
    name: 'The Chenab Times (FB — Doda, Kishtwar, Bhaderwah)',
    facebookUrl: 'https://www.facebook.com/TheChenabTimes',
    feedUrl:
      'https://news.google.com/rss/search?q=(site:thechenabtimes.com+OR+%22The+Chenab+Times%22)+(Doda+OR+Kishtwar+OR+Bhaderwah+OR+Thathri+OR+Bhalla+OR+Bhalessa)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Chenab Valley',
    district: 'doda',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 6,
    status: 'active',
    blockPromotions: true,
    notes: 'Daily hyper-local civic, road, hospital & remote village reports from Doda, Kishtwar & Bhaderwah.',
  },
  {
    id: 'fb-daily-excelsior-chenab',
    name: 'Daily Excelsior — Doda, Kishtwar & Bhaderwah (FB)',
    facebookUrl: 'https://www.facebook.com/dailyexcelsior',
    feedUrl:
      'https://news.google.com/rss/search?q=site:dailyexcelsior.com+(Doda+OR+Kishtwar+OR+Bhaderwah+OR+Thathri+OR+Ramban)+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Chenab Valley',
    district: 'kishtwar',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Fast daily dispatches for Doda, Bhaderwah, Thathri, Kishtwar & Ramban.',
  },
  {
    id: 'fb-voice-of-ladakh-kargil',
    name: 'Voice of Ladakh — Kargil Daily (FB)',
    facebookUrl: 'https://www.facebook.com/Voice-of-Ladakh-488678454516941',
    feedUrl: 'https://voiceofladakh.in/feed/',
    region: 'Kargil & Ladakh',
    district: 'kargil',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 6,
    status: 'active',
    blockPromotions: true,
    notes: 'Fast daily Kargil, Zanskar, Drass & LAHDC civic/infrastructure updates.',
  },
  {
    id: 'fb-fast-kargil-zanskar',
    name: 'Fast Kargil & Zanskar Daily Dispatch (FB Wire)',
    facebookUrl: 'https://www.facebook.com/Voice-of-Ladakh-488678454516941',
    feedUrl:
      'https://news.google.com/rss/search?q=(Kargil+OR+Drass+OR+Zanskar+OR+Sankoo+OR+Padum+OR+%22Voice+of+Ladakh%22)+(road+OR+Zojila+OR+hospital+OR+issue+OR+snow+OR+water+OR+power+OR+accident+OR+news)+when:2d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Kargil & Ladakh',
    district: 'kargil',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'High-speed daily search stream for Kargil, Drass, Sankoo & Zanskar breaking issues.',
  },
  {
    id: 'fb-indus-dispatch-leh',
    name: 'Indus Dispatch — Leh & Kargil (FB)',
    facebookUrl: 'https://www.facebook.com/IndusDispatch',
    feedUrl: 'https://indusdispatch.in/feed/',
    region: 'Leh & Ladakh',
    district: 'leh',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Daily updates across Leh, Nubra, Changthang, Zanskar & Kargil.',
  },
  {
    id: 'fb-reach-ladakh-leh',
    name: 'Reach Ladakh — Leh Ground News (FB)',
    facebookUrl: 'https://www.facebook.com/reachladakh',
    feedUrl: 'https://www.reachladakh.com/feed',
    region: 'Leh & Ladakh',
    district: 'leh',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Independent Leh & Ladakh public affairs, pass status & winter development reporting.',
  },
  {
    id: 'fb-jammu-links-reasi-udhampur',
    name: 'Jammu Links News — Reasi & Udhampur (FB)',
    facebookUrl: 'https://www.facebook.com/jammulinksnews',
    feedUrl:
      'https://news.google.com/rss/search?q=site:jammulinksnews.com+(Reasi+OR+Udhampur+OR+Katra+OR+Chenani+OR+Ramnagar+OR+Doda+OR+Kishtwar)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Reasi & Udhampur',
    district: 'reasi',
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 6,
    status: 'active',
    blockPromotions: true,
    notes: 'Daily updates for Reasi, Katra, Mahore, Udhampur, Chenani & Ramnagar.',
  },
  {
    id: 'fb-jk-media-udhampur-reasi',
    name: 'JK Media — Udhampur, Reasi & Rural Ground (FB)',
    facebookUrl: 'https://www.facebook.com/jkmediasocial',
    feedUrl:
      'https://news.google.com/rss/search?q=(Reasi+OR+Katra+OR+Mahore+OR+Gool+OR+Udhampur+OR+Chenani+OR+Ramnagar)+(issue+OR+accident+OR+hospital+OR+road+OR+water+OR+power+OR+protest+OR+news)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Reasi & Udhampur',
    district: 'udhampur',
    category: 'Problems',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Civic problems, accidents, NH-44 & rural tehsil dispatches in Reasi and Udhampur.',
  },
  {
    id: 'fb-greater-kashmir-remote',
    name: 'Greater Kashmir — Remote Districts & Border Areas (FB)',
    facebookUrl: 'https://www.facebook.com/DailyGreaterKashmir',
    feedUrl:
      'https://news.google.com/rss/search?q=site:greaterkashmir.com+(Gurez+OR+Karnah+OR+Padder+OR+Marwah+OR+Warwan+OR+Doda+OR+Kishtwar+OR+Bhaderwah+OR+Reasi+OR+Udhampur+OR+Kargil+OR+Leh)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Remote & Border Areas',
    district: null,
    category: 'Local News',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Remote hills & border blocks across Gurez, Karnah, Padder, Marwah, Warwan & Ladakh.',
  },
  {
    id: 'fb-remote-villages-jk-ladakh',
    name: 'Remote Villages & Frontier Civic Watch (J&K & Ladakh)',
    facebookUrl: 'https://www.facebook.com/TheChenabTimes',
    feedUrl:
      'https://news.google.com/rss/search?q=(Gurez+OR+Karnah+OR+Keran+OR+Machil+OR+Tangdar+OR+Padder+OR+Marwah+OR+Warwan+OR+Bani+OR+Basohli+OR+Gool+OR+Mahore+OR+Zanskar)+(issue+OR+road+OR+snow+OR+hospital+OR+power+OR+water+OR+news)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    region: 'Remote & Border Areas',
    district: null,
    category: 'Problems',
    priorityTier: 1,
    dailyLimit: 5,
    status: 'active',
    blockPromotions: true,
    notes: 'Focuses strictly on civic hardships, roads, healthcare & essential services in remote belts.',
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function extractFacebookPageSlug(facebookUrl: string): string {
  try {
    const parsed = new URL(facebookUrl);
    const cleaned = parsed.pathname.replace(/^\/+|\/+$/g, '');
    const firstSegment = cleaned.split('/')[0] || '';
    if (!firstSegment || firstSegment === 'profile.php' || firstSegment === 'share') return '';
    return firstSegment.replace(/[-_]+/g, ' ').trim();
  } catch {
    return '';
  }
}

export function buildAutoFeedUrlForFacebookChannel(params: {
  name: string;
  facebookUrl: string;
  region?: string | null;
  district?: string | null;
}): string {
  const handle = extractFacebookPageSlug(params.facebookUrl);
  const tokens = [params.name, params.district, params.region, handle]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  const districtOrRegion = (params.district || params.region || 'Jammu Kashmir Ladakh').trim();
  const q = `("${params.name.trim()}" OR ${districtOrRegion}) (news OR issue OR accident OR hospital OR road OR water OR power OR development) when:3d`;
  void tokens;
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
}

export function normalizeFacebookChannel(
  value: unknown,
  disabledSet?: Set<string>
): ManagedFacebookChannel | null {
  if (!isRecord(value)) return null;
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const facebookUrl = typeof value.facebookUrl === 'string' ? value.facebookUrl.trim() : '';
  if (!name || !facebookUrl) return null;

  const id = typeof value.id === 'string' && value.id.trim()
    ? value.id.trim()
    : `fb-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`;
  const region = typeof value.region === 'string' && value.region.trim()
    ? value.region.trim()
    : 'Chenab Valley';
  const district = typeof value.district === 'string' && value.district.trim()
    ? value.district.trim().toLowerCase()
    : null;
  const category = typeof value.category === 'string' && value.category.trim()
    ? value.category.trim()
    : 'Local News';

  const rawFeedUrl = typeof value.feedUrl === 'string' && value.feedUrl.trim()
    ? value.feedUrl.trim()
    : buildAutoFeedUrlForFacebookChannel({ name, facebookUrl, region, district });

  const tier = Number(value.priorityTier);
  const priorityTier: 1 | 2 | 3 | 4 =
    Number.isInteger(tier) && tier >= 1 && tier <= 4 ? (tier as 1 | 2 | 3 | 4) : 1;

  const isDisabledFromSet = disabledSet
    ? disabledSet.has(id) || disabledSet.has(facebookUrl) || disabledSet.has(name)
    : false;
  const status: 'active' | 'disabled' =
    value.status === 'disabled' || isDisabledFromSet ? 'disabled' : 'active';

  return {
    id,
    name: name.slice(0, 200),
    facebookUrl: facebookUrl.slice(0, 500),
    feedUrl: rawFeedUrl.slice(0, 800),
    region: region.slice(0, 100),
    district,
    category: category.slice(0, 100),
    priorityTier,
    dailyLimit: normalizeDailyLimit(value.dailyLimit, 5),
    status,
    blockPromotions: value.blockPromotions !== false,
    notes: typeof value.notes === 'string' ? value.notes.trim().slice(0, 400) : undefined,
  };
}

export function getConfiguredFacebookChannels(settings: unknown): ManagedFacebookChannel[] {
  const settingsValue = isRecord(settings) ? settings : {};
  const disabledList = Array.isArray(settingsValue.disabled_facebook_channels)
    ? settingsValue.disabled_facebook_channels.filter((x): x is string => typeof x === 'string')
    : [];
  const disabledSet = new Set(disabledList);

  const sourceList = Array.isArray(settingsValue.managed_facebook_channels)
    ? settingsValue.managed_facebook_channels
    : DEFAULT_FACEBOOK_CHANNELS;

  const seenIds = new Set<string>();
  const result: ManagedFacebookChannel[] = [];
  for (const item of sourceList) {
    const channel = normalizeFacebookChannel(item, disabledSet);
    if (!channel || seenIds.has(channel.id)) continue;
    seenIds.add(channel.id);
    result.push(channel);
  }
  return result;
}

export function facebookChannelsToWireFeeds(
  channels: ManagedFacebookChannel[]
): Array<OfficialNewsFeed & { id: string; blockPromotions?: boolean; facebookUrl?: string }> {
  return channels
    .filter((ch) => ch.status === 'active')
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      url: ch.feedUrl || buildAutoFeedUrlForFacebookChannel(ch),
      priorityTier: ch.priorityTier,
      region: ch.region,
      category: ch.category || 'Local News',
      dailyLimit: ch.dailyLimit,
      blockPromotions: ch.blockPromotions,
      facebookUrl: ch.facebookUrl,
    }));
}
