import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSocialStoryContent, getOrUploadSocialCard } from './card-generator';
import { DEFAULT_INSTAGRAM_HASHTAGS } from './constants';
import { resolveEditorialScopeAndDateline } from './dateline-helper';
import { selectThematicSocialImage } from './thematic-images';

export { DEFAULT_INSTAGRAM_HASHTAGS };

export interface InstagramSettings {
  account_id: string;
  access_token: string;
  auto_post_enabled: boolean;
  default_hashtags: string;
  include_link_in_caption: boolean;
  last_tested_at?: string | null;
  account_username?: string | null;
  force?: boolean;
}

export interface InstagramPostResult {
  success: boolean;
  postId?: string;
  permalink?: string;
  skipped?: boolean;
  error?: string;
}

export function resolvePublicImageUrl(
  rawUrl?: string | null,
  context?: { title?: string; category?: string | null; district?: string | null; id?: string }
): string {
  // If no URL or if it was the generic typewriter photo, dynamically resolve a topic-specific editorial photo
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.includes('photo-1585829365295')) {
    return selectThematicSocialImage(context);
  }
  let url = rawUrl.trim();

  // Relative path -> prefix with public site domain
  if (url.startsWith('/')) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.kjcpl.site').replace(/\/+$/, '');
    url = `${siteUrl}${url}`;
  }

  // Localhost / 127.0.0.1 -> Meta servers cannot reach local ports, map to public site or fallback
  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.kjcpl.site').replace(/\/+$/, '');
    try {
      const parsed = new URL(url);
      url = `${siteUrl}${parsed.pathname}${parsed.search}`;
    } catch {
      url = selectThematicSocialImage(context);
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
    include_link_in_caption: false,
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
  is_never_expiring?: boolean;
  expires_in_hours?: number | null;
  warning?: string;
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
      const rawMsg = data.error?.message || `Meta Graph API returned HTTP ${res.status}`;
      if (rawMsg.toLowerCase().includes('expired') || rawMsg.toLowerCase().includes('session has expired')) {
        return {
          success: false,
          error: 'This Meta Access Token has EXPIRED. Please generate a Never-Expiring Token (see guide in Settings).',
        };
      }
      return {
        success: false,
        error: rawMsg,
      };
    }

    // Inspect token expiration via Meta debug_token
    let isNeverExpiring = false;
    let expiresInHours: number | null = null;
    let warning: string | undefined = undefined;

    try {
      const debugRes = await fetch(
        `https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(cleanToken)}&access_token=${encodeURIComponent(cleanToken)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (debugRes.ok) {
        const debugData = await debugRes.json();
        const expiresAt = debugData?.data?.expires_at;
        if (expiresAt === 0) {
          isNeverExpiring = true;
        } else if (typeof expiresAt === 'number' && expiresAt > 0) {
          const diffMs = expiresAt * 1000 - Date.now();
          expiresInHours = Math.max(0, Math.round(diffMs / (1000 * 60 * 60)));
          if (expiresInHours <= 48) {
            warning = `⚠️ Temporary Token: This token will expire in approximately ${expiresInHours} hour(s). For unattended 24/7 publishing, please generate a Never-Expiring Token.`;
          }
        }
      }
    } catch {
      // debug_token check is non-fatal
    }

    return {
      success: true,
      username: data.username,
      name: data.name,
      profile_picture_url: data.profile_picture_url,
      followers_count: data.followers_count,
      is_never_expiring: isNeverExpiring,
      expires_in_hours: expiresInHours,
      warning,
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

  // Duplicate prevention guard: if this article is already live on Instagram, skip!
  if (!config.force && article.id) {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'social_broadcast_registry')
        .maybeSingle();

      if (data?.value?.[article.id]?.instagram?.live && data?.value?.[article.id]?.instagram?.postId) {
        console.log(`[Instagram Publisher] Article "${article.title}" is already live on Instagram (Post ID: ${data.value[article.id].instagram.postId}). Skipping duplicate.`);
        return {
          success: true,
          postId: data.value[article.id].instagram.postId,
          skipped: true,
        };
      }
    } catch {
      // Continue if registry lookup fails
    }
  }

  // Generate KJCPL Branded News Card Image (with Headline, Branding & Urgency Theme stamped on image)
  const cardImageUrl = await getOrUploadSocialCard(supabase, article);

  // Format scope-aware dateline, hashtags, and clean journalistic body content
  const editorial = resolveEditorialScopeAndDateline({
    title: article.title,
    category: article.category,
    district: article.district,
    content: article.content,
    customHashtags: config.default_hashtags,
  });

  const storyBody = formatSocialStoryContent(article.content, article.excerpt, 1100, true);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.kjcpl.site';
  const articleUrl = article.slug ? `${siteUrl}/articles/${article.slug}` : siteUrl;

  const captionParts = [
    `🚨 ${article.title.trim()}`,
    ``,
    editorial.dateline,
    ``,
    storyBody,
    ``,
    config.include_link_in_caption ? `📖 Read full verified dispatch on KJCPL broadsheet:\n🔗 ${articleUrl}` : '',
    ``,
    editorial.hashtags,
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
      let errMsg = containerData.error?.message || `Failed to create media container (status ${containerRes.status})`;
      if (errMsg.toLowerCase().includes('expired') || errMsg.toLowerCase().includes('session has expired')) {
        errMsg = 'Meta Access Token has EXPIRED. Please generate a Never-Expiring Token in Settings ➔ Instagram.';
      }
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

/**
 * Deletes media from the Instagram account using Meta Graph API.
 */
export async function deleteInstagramPost(
  supabase: SupabaseClient,
  mediaId: string,
  overrideSettings?: Partial<InstagramSettings>
): Promise<{ success: boolean; error?: string }> {
  const cleanMediaId = (mediaId || '').trim();
  if (!cleanMediaId) return { success: false, error: 'Media ID is required' };

  const config = {
    ...(await getInstagramSettings(supabase)),
    ...overrideSettings,
  };

  if (!config.account_id || !config.access_token) {
    return { success: false, error: 'Instagram credentials not configured' };
  }

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanMediaId)}?access_token=${encodeURIComponent(config.access_token)}`;
    const res = await fetch(url, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));

    // If HTTP 200 with { success: true } or code 100/33 (already deleted/not found)
    if (res.ok || data.success || data.error?.code === 100 || data.error?.code === 33) {
      console.log(`[Instagram Publisher] Successfully deleted media ${cleanMediaId} from Instagram`);
      return { success: true };
    }

    return {
      success: false,
      error: data.error?.message || `Failed to delete Instagram media (HTTP ${res.status})`,
    };
  } catch (err: any) {
    console.warn(`[Instagram Publisher] Error deleting media ${cleanMediaId}:`, err?.message);
    return { success: false, error: err?.message || 'Network error deleting Instagram media' };
  }
}
