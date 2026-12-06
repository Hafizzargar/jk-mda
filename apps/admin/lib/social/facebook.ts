import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePublicImageUrl } from './instagram';
import { formatSocialStoryContent, getOrUploadSocialCard } from './card-generator';
import { DEFAULT_FACEBOOK_HASHTAGS, getOfficialSiteUrl } from './constants';
import { resolveEditorialScopeAndDateline } from './dateline-helper';
import { recordSocialBroadcast } from './registry';

export { DEFAULT_FACEBOOK_HASHTAGS };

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

export async function getFacebookSettings(supabase: SupabaseClient): Promise<FacebookSettings> {
  let settings: FacebookSettings = {
    page_id: process.env.FACEBOOK_PAGE_ID || '',
    access_token: process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '',
    auto_post_enabled: process.env.FACEBOOK_AUTO_POST === 'true',
    default_hashtags: DEFAULT_FACEBOOK_HASHTAGS,
    include_link_in_post: false,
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
  expires_at?: number;
  expires_in_hours?: number | null;
  is_never_expiring?: boolean;
  warning?: string;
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
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanId)}?fields=id,name,category&access_token=${encodeURIComponent(cleanToken)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await res.json();

    if (!res.ok || data.error) {
      const rawMsg = data.error?.message || `Meta Graph API returned HTTP ${res.status}`;
      if (rawMsg.toLowerCase().includes('expired') || rawMsg.toLowerCase().includes('session has expired')) {
        return {
          success: false,
          error: 'This Meta Access Token has EXPIRED. Please generate a Never-Expiring Page Access Token (see guide below).',
        };
      }
      if (rawMsg.toLowerCase().includes('application has been deleted') || rawMsg.toLowerCase().includes('error validating application')) {
        return {
          success: false,
          error: 'Meta App Deleted or Invalid: The Meta Developer App associated with this Page Access Token was deleted or unlinked on Meta for Developers (developers.facebook.com). Please generate a fresh Page Access Token in Meta Graph API Explorer and update it in Settings ➔ Facebook Broadcast.',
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
            warning = `⚠️ Temporary Token: This token will expire in approximately ${expiresInHours} hour(s). For unattended 24/7 publishing, please generate a Never-Expiring Page Token.`;
          }
        }
      }
    } catch {
      // debug_token check is non-fatal
    }

    return {
      success: true,
      id: data.id,
      name: data.name,
      category: data.category || 'News & Media',
      picture_url: data.picture?.data?.url,
      followers_count: data.followers_count,
      is_never_expiring: isNeverExpiring,
      expires_in_hours: expiresInHours,
      warning,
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

  // Duplicate prevention guard: if this article or identical title is already live on Facebook Page, skip!
  if (!config.force) {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'social_broadcast_registry')
        .maybeSingle();

      const registry = data?.value;
      if (article.id && registry?.[article.id]?.facebook?.live && registry?.[article.id]?.facebook?.postId) {
        console.log(`[Facebook Publisher] Article "${article.title}" is already live on Facebook (Post ID: ${registry[article.id].facebook.postId}). Skipping duplicate.`);
        return {
          success: true,
          postId: registry[article.id].facebook.postId,
          skipped: true,
        };
      }

      // Check recent audit logs for duplicate broadcast by headline similarity,
      // ignoring articles whose latest state is unbroadcasted or marked live: false in registry.
      const { data: recentLogs } = await supabase
        .from('audit_logs')
        .select('action, target_id, details, reason')
        .in('action', ['social.facebook.published', 'social.facebook.unbroadcasted'])
        .order('created_at', { ascending: false })
        .limit(60);

      const normalizedCurrent = (article.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const resolvedTargets = new Set<string>();
      const duplicateLog = recentLogs?.find((log: any) => {
        const targetId = log.target_id as string | undefined;
        if (targetId) {
          if (resolvedTargets.has(targetId)) {
            return false;
          }
          resolvedTargets.add(targetId);

          if (log.action === 'social.facebook.unbroadcasted') {
            return false;
          }

          if (registry?.[targetId]?.facebook && registry[targetId].facebook.live === false) {
            return false;
          }
        } else if (log.action === 'social.facebook.unbroadcasted') {
          return false;
        }

        const loggedTitle = (log.details?.title || log.reason || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return loggedTitle && (loggedTitle === normalizedCurrent || (loggedTitle.length > 20 && normalizedCurrent.length > 20 && (loggedTitle.includes(normalizedCurrent) || normalizedCurrent.includes(loggedTitle))));
      });

      if (duplicateLog) {
        console.log(`[Facebook Publisher] Article with matching headline was recently published to Facebook Page. Skipping duplicate.`);
        return {
          success: true,
          postId: duplicateLog.details?.postId,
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

  // Format scope-aware dateline, hashtags, and clean journalistic body content
  const editorial = resolveEditorialScopeAndDateline({
    title: article.title,
    category: article.category,
    district: article.district,
    content: article.content,
    customHashtags: config.default_hashtags,
  });

  const storyBody = formatSocialStoryContent(article.content, article.excerpt, 1500, true);
  const siteUrl = getOfficialSiteUrl();

  const messageParts = [
    `🚨 ${article.title.trim()}`,
    ``,
    editorial.dateline,
    ``,
    storyBody,
    ``,
    config.include_link_in_post ? `🌐 Verified Broadsheet: ${siteUrl}` : '',
    ``,
    editorial.hashtags,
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
          link: siteUrl,
          access_token: effectiveToken,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const feedData = await feedRes.json();
      if (!feedRes.ok || feedData.error) {
        let errMsg = feedData.error?.message || photoData.error?.message || `Failed to post to Facebook Page (status ${photoRes.status})`;
        if (errMsg.toLowerCase().includes('expired') || errMsg.toLowerCase().includes('session has expired')) {
          errMsg = 'Meta Access Token has EXPIRED. Please generate a Never-Expiring Page Access Token in Settings ➔ Facebook.';
        } else if (errMsg.toLowerCase().includes('application has been deleted') || errMsg.toLowerCase().includes('error validating application')) {
          errMsg = 'Meta App Deleted or Invalid: The Meta Developer App linked to this token was deleted or unlinked on Meta for Developers. Please generate a fresh Page Access Token at developers.facebook.com and update it in Settings ➔ Facebook Broadcast.';
        } else if (errMsg.toLowerCase().includes('request limit') || errMsg.toLowerCase().includes('rate limit')) {
          errMsg = 'Facebook Page API rate limit reached. Meta temporarily throttles when many requests are made in an hour. Please wait a few minutes before broadcasting again.';
        } else if (errMsg.toLowerCase().includes('pages_read_engagement') || errMsg.toLowerCase().includes('pages_manage_metadata') || errMsg.toLowerCase().includes('impersonating a user') || errMsg.toLowerCase().includes('permission(s) must be granted')) {
          errMsg = 'Meta Page Permissions Missing: The token configured is a personal User token without Page rights. Please generate a Page Access Token with "pages_manage_posts" and "pages_read_engagement" permissions for your Page in Meta Developer tools (Settings ➔ Facebook Broadcast).';
        }
        console.error('[Facebook Publisher] Post error:', errMsg);
        return { success: false, error: errMsg };
      }

      console.log(`[Facebook Publisher] Successfully published "${article.title}" to Facebook Page Feed (Post ID: ${feedData.id})`);
      if (article.id) {
        await recordSocialBroadcast(supabase, {
          articleId: article.id,
          platform: 'facebook',
          postId: feedData.id,
        }).catch((recErr) => console.warn('[Facebook Publisher] Registry warning:', recErr));
      }
      try {
        await supabase.from('audit_logs').insert({
          action: 'social.facebook.published',
          target_type: 'article',
          target_id: article.id || null,
          result: 'success',
          reason: `Published to Facebook Page Feed: ${article.title} (Post ID: ${feedData.id})`,
          details: { title: article.title, postId: feedData.id },
        });
      } catch {
        // Non-blocking audit log
      }

      return {
        success: true,
        postId: feedData.id,
      };
    }

    const effectivePostId = photoData.post_id || photoData.id;
    console.log(`[Facebook Publisher] Successfully published "${article.title}" to Facebook Page Photos (Post ID: ${effectivePostId})`);
    if (article.id) {
      await recordSocialBroadcast(supabase, {
        articleId: article.id,
        platform: 'facebook',
        postId: effectivePostId,
      }).catch((recErr) => console.warn('[Facebook Publisher] Registry warning:', recErr));
    }
    try {
      await supabase.from('audit_logs').insert({
        action: 'social.facebook.published',
        target_type: 'article',
        target_id: article.id || null,
        result: 'success',
        reason: `Published to Facebook Page Photos: ${article.title} (Post ID: ${effectivePostId})`,
        details: { title: article.title, postId: effectivePostId },
      });
    } catch {
      // Non-blocking audit log
    }

    return {
      success: true,
      postId: effectivePostId,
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
