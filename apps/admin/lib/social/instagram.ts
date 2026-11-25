import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSocialStoryContent, getOrUploadSocialCard } from './card-generator';

export interface InstagramSettings {
  account_id: string;
  access_token: string;
  auto_post_enabled: boolean;
  default_hashtags: string;
  include_link_in_caption: boolean;
  last_tested_at?: string | null;
  account_username?: string | null;
}

export interface InstagramPostResult {
  success: boolean;
  postId?: string;
  permalink?: string;
  error?: string;
}

export const DEFAULT_INSTAGRAM_HASHTAGS =
  '#JammuKashmir #ChenabValley #PirPanjal #KashmirNews #BreakingNews #KJCPL #GroundReport';

export function resolvePublicImageUrl(rawUrl?: string | null): string {
  const fallback = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=1200&q=80';
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallback;
  }
  let url = rawUrl.trim();

  // Relative path -> prefix with public site domain
  if (url.startsWith('/')) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://kjcpl.com').replace(/\/+$/, '');
    url = `${siteUrl}${url}`;
  }

  // Localhost / 127.0.0.1 -> Meta servers cannot reach local ports, map to public site or fallback
  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://kjcpl.com').replace(/\/+$/, '');
    try {
      const parsed = new URL(url);
      url = `${siteUrl}${parsed.pathname}${parsed.search}`;
    } catch {
      url = fallback;
    }
  }

  // Meta Graph API requires HTTPS
  if (url.startsWith('http://')) {
    url = url.replace('http://', 'https://');
  }

  return url;
}

export async function getInstagramSettings(supabase: SupabaseClient): Promise<InstagramSettings> {
  let settings: InstagramSettings = {
    account_id: process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || '',
    access_token: process.env.INSTAGRAM_ACCESS_TOKEN || '',
    auto_post_enabled: process.env.INSTAGRAM_AUTO_POST === 'true',
    default_hashtags: DEFAULT_INSTAGRAM_HASHTAGS,
    include_link_in_caption: true,
    last_tested_at: null,
    account_username: null,
  };

  try {
    const { data } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'instagram_settings')
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      settings = {
        ...settings,
        ...data.value,
        account_id: data.value.account_id || settings.account_id,
        access_token: data.value.access_token || settings.access_token,
      };
    }
  } catch (err) {
    console.warn('[Instagram] Could not query site_settings:', err);
  }

  return settings;
}

export async function testInstagramConnection(accountId: string, token: string): Promise<{
  success: boolean;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  error?: string;
}> {
  const cleanId = (accountId || '').trim();
  const cleanToken = (token || '').trim();

  if (!cleanId || !cleanToken) {
    return { success: false, error: 'Both Instagram Business Account ID and Access Token are required.' };
  }

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanId)}?fields=id,username,name,profile_picture_url,followers_count&access_token=${encodeURIComponent(cleanToken)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await res.json();

    if (!res.ok || data.error) {
      return {
        success: false,
        error: data.error?.message || `Meta Graph API returned HTTP ${res.status}`,
      };
    }

    return {
      success: true,
      username: data.username,
      name: data.name,
      profile_picture_url: data.profile_picture_url,
      followers_count: data.followers_count,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network timeout while reaching Meta Graph API' };
  }
}

export async function postArticleToInstagram(
  supabase: SupabaseClient,
  article: {
    id: string;
    title: string;
    slug?: string;
    excerpt?: string | null;
    content?: string | null;
    image_url?: string | null;
    district?: string | null;
    category?: string | null;
    published_at?: string | null;
  },
  overrideSettings?: Partial<InstagramSettings>
): Promise<InstagramPostResult> {
  const config = {
    ...(await getInstagramSettings(supabase)),
    ...overrideSettings,
  };

  if (!config.account_id || !config.access_token) {
    return {
      success: false,
      error: 'Instagram credentials not configured. Please add your Account ID and Access Token in Settings ➔ Instagram.',
    };
  }

  // Generate KJCPL Branded News Card Image (with Headline, Branding & Urgency Theme stamped on image)
  const cardImageUrl = await getOrUploadSocialCard(supabase, article);

  // Construct engaging, compliant Instagram caption with story body content
  const dateline = article.district
    ? `📍 ${article.district.toUpperCase()} — KJCPL Ground Desk`
    : '📍 KASHMIR — KJCPL Newsroom';
  const storyBody = formatSocialStoryContent(article.content, article.excerpt, 1100);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://kjcpl.com';
  const articleUrl = article.slug ? `${siteUrl}/articles/${article.slug}` : siteUrl;

  const captionParts = [
    `🚨 ${article.title.trim()}`,
    ``,
    dateline,
    ``,
    storyBody,
    ``,
    config.include_link_in_caption ? `📖 Read full verified dispatch on KJCPL broadsheet:\n🔗 ${articleUrl}` : '',
    ``,
    config.default_hashtags || DEFAULT_INSTAGRAM_HASHTAGS,
  ].filter(Boolean).join('\n');

  try {
    // Step 1: Create Media Container
    const containerUrl = `https://graph.facebook.com/v19.0/${encodeURIComponent(config.account_id)}/media`;
    const containerRes = await fetch(containerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_url: cardImageUrl,
        caption: captionParts,
        access_token: config.access_token,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const containerData = await containerRes.json();
    if (!containerRes.ok || containerData.error) {
      const errMsg = containerData.error?.message || `Failed to create media container (status ${containerRes.status})`;
      console.error('[Instagram Publisher] Container creation error:', errMsg);
      return { success: false, error: errMsg };
    }

    const creationId = containerData.id;

    // Step 2: Publish Media Container
    const publishUrl = `https://graph.facebook.com/v19.0/${encodeURIComponent(config.account_id)}/media_publish`;
    const publishRes = await fetch(publishUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creation_id: creationId,
        access_token: config.access_token,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const publishData = await publishRes.json();
    if (!publishRes.ok || publishData.error) {
      const errMsg = publishData.error?.message || `Failed to publish media (status ${publishRes.status})`;
      console.error('[Instagram Publisher] Media publish error:', errMsg);
      return { success: false, error: errMsg };
    }

    console.log(`[Instagram Publisher] Successfully published "${article.title}" to Instagram (Post ID: ${publishData.id})`);
    return {
      success: true,
      postId: publishData.id,
    };
  } catch (err: any) {
    console.error('[Instagram Publisher] Exception:', err);
    return { success: false, error: err?.message || 'Network exception connecting to Meta Instagram Graph API' };
  }
}
