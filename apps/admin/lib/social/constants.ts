/**
 * Client-safe social broadcast constants and hashtag defaults.
 * Can be safely imported into 'use client' components without pulling in server modules.
 */

export const DEFAULT_LOCAL_HASHTAGS =
  '#JammuKashmir #ChenabValley #PirPanjal #KashmirNews #BreakingNews #KJCPL #GroundReport';

export const OFFICIAL_SITE_DOMAIN = 'kjcpl.site';
export const OFFICIAL_SITE_URL = 'https://www.kjcpl.site';

/**
 * Returns the verified canonical public site URL.
 * Strictly ignores and filters out any staging, temporary Vercel preview, or localhost URLs,
 * ensuring our official kjcpl.site domain is always used exclusively.
 */
export function getOfficialSiteUrl(): string {
  const envUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (
    !envUrl ||
    envUrl.includes('vercel.app') ||
    envUrl.includes('localhost') ||
    envUrl.includes('127.0.0.1')
  ) {
    return OFFICIAL_SITE_URL;
  }
  return envUrl.replace(/\/+$/, '');
}

export const DEFAULT_NATIONAL_HASHTAGS =
  '#NationalNews #India #IndiaNews #NewDelhi #Governance #KJCPL #LatestNews';

export const DEFAULT_INTERNATIONAL_HASHTAGS =
  '#WorldNews #GlobalNews #International #BreakingNews #KJCPL #GlobalWire';

export const DEFAULT_INSTAGRAM_HASHTAGS =
  '#JammuKashmir #ChenabValley #PirPanjal #KashmirNews #BreakingNews #KJCPL #GroundReport #JKNews';

export const DEFAULT_FACEBOOK_HASHTAGS = DEFAULT_LOCAL_HASHTAGS;

/**
 * Resolves contextually accurate hashtags based on article category and title,
 * ensuring National and International articles never receive local J&K district tags.
 */
export function resolveScopeHashtags(
  category?: string | null,
  title?: string | null,
  customHashtags?: string | null
): string {
  // If user configured custom hashtags different from defaults, preserve them
  if (
    customHashtags &&
    customHashtags.trim() &&
    customHashtags !== DEFAULT_FACEBOOK_HASHTAGS &&
    customHashtags !== DEFAULT_INSTAGRAM_HASHTAGS
  ) {
    return customHashtags.trim();
  }

  const cat = (category || '').toLowerCase();
  const t = (title || '').toLowerCase();

  if (
    cat === 'international' ||
    cat.includes('international') ||
    cat.includes('world') ||
    cat.includes('global') ||
    t.startsWith('international report') ||
    t.includes('global wire') ||
    /\b(israel|gaza|palestine|hamas|white house|pentagon|united nations|biden|trump|putin|ukraine|russia|tehran|iran)\b/i.test(t)
  ) {
    return DEFAULT_INTERNATIONAL_HASHTAGS;
  }

  if (
    cat === 'national' ||
    cat.includes('national') ||
    t.startsWith('national report') ||
    t.startsWith('delhi dispatch') ||
    /\b(union cabinet|parliament|lok sabha|rajya sabha|supreme court of india|pmo|new delhi)\b/i.test(t)
  ) {
    return DEFAULT_NATIONAL_HASHTAGS;
  }

  return DEFAULT_LOCAL_HASHTAGS;
}
