import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePublicImageUrl } from './instagram';
import { formatSocialStoryContent, getOrUploadSocialCard } from './card-generator';

export interface FacebookSettings {
  page_id: string;
  access_token: string;
  auto_post_enabled: boolean;
  default_hashtags: string;
  include_link_in_post: boolean;
  last_tested_at?: string | null;
  page_name?: string | null;
  force?: boolean;
}

export interface FacebookPostResult {
  success: boolean;
  postId?: string;
  permalink?: string;
  skipped?: boolean;
  error?: string;
}

export const DEFAULT_FACEBOOK_HASHTAGS =
  '#JammuKashmir #ChenabValley #PirPanjal #KashmirNews #BreakingNews #KJCPL #GroundReport';

export async function getFacebookSettings(supabase: SupabaseClient): Promise<FacebookSettings> {
  let settings: FacebookSettings = {
    page_id: process.env.FACEBOOK_PAGE_ID || '',
    access_token: process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '',
    auto_post_enabled: process.env.FACEBOOK_AUTO_POST === 'true',
    default_hashtags: DEFAULT_FACEBOOK_HASHTAGS,
    include_link_in_post: true,
    last_tested_at: null,
    page_name: null,
  };

  try {
    const { data } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'facebook_settings')
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      settings = {
        ...settings,
        ...data.value,
        page_id: data.value.page_id || settings.page_id,
        access_token: data.value.access_token || settings.access_token,
      };
    }
  } catch (err) {
    console.warn('[Facebook] Could not query site_settings:', err);
  }

  return settings;
}

export async function testFacebookConnection(pageId: string, token: string): Promise<{
  success: boolean;
  id?: string;
  name?: string;
  category?: string;
  picture_url?: string;
  followers_count?: number;
  error?: string;
}> {
  const cleanId = (pageId || '').trim();
  const cleanToken = (token || '').trim();

  if (!cleanId || !cleanToken) {
    return { success: false, error: 'Both Facebook Page ID and Page Access Token are required.' };
  }

  // Detect accidental Instagram ID in Facebook Page ID field
  if (cleanId === '17841429352837766') {
    return {
      success: false,
      error: 'ID 17841429352837766 is your Instagram account ID (@kjcpl.network). Please enter your Facebook Page ID (1425986433936931) for KJCPL news Network.',
    };
  }

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanId)}?fields=id,name&access_token=${encodeURIComponent(cleanToken)}`;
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
      id: data.id,
      name: data.name,
      category: data.category || 'News & Media',
      picture_url: data.picture?.data?.url,
      followers_count: data.followers_count,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network timeout while reaching Meta Graph API' };
  }
}

export async function postArticleToFacebook(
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
  overrideSettings?: Partial<FacebookSettings>
): Promise<FacebookPostResult> {
  const config = {
    ...(await getFacebookSettings(supabase)),
    ...overrideSettings,
  };

  if (!config.page_id || !config.access_token) {
    return {
      success: false,
      error: 'Facebook credentials not configured. Please add your Page ID and Page Access Token in Settings ➔ Facebook Broadcast.',
    };
  }

  // Duplicate prevention guard: if this article is already live on Facebook Page, skip!
  if (!config.force && article.id) {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'social_broadcast_registry')
        .maybeSingle();

      if (data?.value?.[article.id]?.facebook?.live && data?.value?.[article.id]?.facebook?.postId) {
        console.log(`[Facebook Publisher] Article "${article.title}" is already live on Facebook (Post ID: ${data.value[article.id].facebook.postId}). Skipping duplicate.`);
        return {
          success: true,
          postId: data.value[article.id].facebook.postId,
          skipped: true,
        };
      }
    } catch {
      // Continue if registry lookup fails
    }
  }

  // Automatically resolve the official Page Access Token if a user token was provided
  let effectiveToken = config.access_token;
  try {
    const pageTokenRes = await fetch(
      `https://graph.facebook.com/v19.0/${encodeURIComponent(config.page_id)}?fields=access_token&access_token=${encodeURIComponent(config.access_token)}`
    );
    const pageTokenData = await pageTokenRes.json();
    if (pageTokenData.access_token) {
      effectiveToken = pageTokenData.access_token;
    }
  } catch {
    // Fall back to config.access_token
  }

  // Generate KJCPL Branded News Card Image (with Headline, Branding & Urgency Theme stamped on image)
  const cardImageUrl = await getOrUploadSocialCard(supabase, article);

  // Format dateline and full journalistic body content for post message
  const dateline = article.district
    ? `📍 ${article.district.toUpperCase()} — KJCPL Ground Desk`
    : '📍 KASHMIR — KJCPL Newsroom';
  const storyBody = formatSocialStoryContent(article.content, article.excerpt, 1500);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://kjcpl.com').replace(/\/+$/, '');
  const articleUrl = article.slug ? `${siteUrl}/articles/${article.slug}` : siteUrl;

  const messageParts = [
    `🚨 ${article.title.trim()}`,
    ``,
    dateline,
    ``,
    storyBody,
    ``,
    config.include_link_in_post ? `📖 Read full verified dispatch on KJCPL broadsheet:\n🔗 ${articleUrl}` : '',
    ``,
    config.default_hashtags || DEFAULT_FACEBOOK_HASHTAGS,
  ].filter(Boolean).join('\n');

  try {
    // Post as Photo with Caption
    const postPhotoUrl = `https://graph.facebook.com/v19.0/${encodeURIComponent(config.page_id)}/photos`;
    const photoRes = await fetch(postPhotoUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: cardImageUrl,
        message: messageParts,
        access_token: effectiveToken,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const photoData = await photoRes.json();

    if (!photoRes.ok || photoData.error) {
      // Fallback: Post to /feed with link
      console.warn('[Facebook Publisher] Photo post failed, trying /feed with link:', photoData.error?.message);
      const feedUrl = `https://graph.facebook.com/v19.0/${encodeURIComponent(config.page_id)}/feed`;
      const feedRes = await fetch(feedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageParts,
          link: articleUrl,
          access_token: effectiveToken,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const feedData = await feedRes.json();
      if (!feedRes.ok || feedData.error) {
        const errMsg = feedData.error?.message || photoData.error?.message || `Failed to post to Facebook Page (status ${photoRes.status})`;
        console.error('[Facebook Publisher] Post error:', errMsg);
        return { success: false, error: errMsg };
      }

      console.log(`[Facebook Publisher] Successfully published "${article.title}" to Facebook Page Feed (Post ID: ${feedData.id})`);
      return {
        success: true,
        postId: feedData.id,
      };
    }

    console.log(`[Facebook Publisher] Successfully published "${article.title}" to Facebook Page Photos (Post ID: ${photoData.id || photoData.post_id})`);
    return {
      success: true,
      postId: photoData.post_id || photoData.id,
    };
  } catch (err: any) {
    console.error('[Facebook Publisher] Exception:', err);
    return { success: false, error: err?.message || 'Network exception connecting to Meta Facebook Graph API' };
  }
}

/**
 * Deletes a post from the Facebook Page using Meta Graph API.
 */
export async function deleteFacebookPost(
  supabase: SupabaseClient,
  postId: string,
  overrideSettings?: Partial<FacebookSettings>
): Promise<{ success: boolean; error?: string }> {
  const cleanPostId = (postId || '').trim();
  if (!cleanPostId) return { success: false, error: 'Post ID is required' };

  const config = {
    ...(await getFacebookSettings(supabase)),
    ...overrideSettings,
  };

  if (!config.page_id || !config.access_token) {
    return { success: false, error: 'Facebook credentials not configured' };
  }

  let effectiveToken = config.access_token;
  try {
    const pageTokenRes = await fetch(
      `https://graph.facebook.com/v19.0/${encodeURIComponent(config.page_id)}?fields=access_token&access_token=${encodeURIComponent(config.access_token)}`
    );
    const pageTokenData = await pageTokenRes.json();
    if (pageTokenData.access_token) {
      effectiveToken = pageTokenData.access_token;
    }
  } catch {
    // Fall back to config.access_token
  }

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanPostId)}?access_token=${encodeURIComponent(effectiveToken)}`;
    const res = await fetch(url, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));

    // If HTTP 200 with { success: true } or code 100/33 (already deleted/not found)
    if (res.ok || data.success || data.error?.code === 100 || data.error?.code === 33) {
      console.log(`[Facebook Publisher] Successfully deleted/verified removal of post ${cleanPostId}`);
      return { success: true };
    }

    return {
      success: false,
      error: data.error?.message || `Failed to delete Facebook post (HTTP ${res.status})`,
    };
  } catch (err: any) {
    console.warn(`[Facebook Publisher] Error deleting post ${cleanPostId}:`, err?.message);
    return { success: false, error: err?.message || 'Network error deleting Facebook post' };
  }
}
