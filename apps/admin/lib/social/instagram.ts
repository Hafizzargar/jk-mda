import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSocialStoryContent, getOrUploadSocialCard } from './card-generator';
import { DEFAULT_INSTAGRAM_HASHTAGS, getOfficialSiteUrl, OFFICIAL_SITE_DOMAIN } from './constants';
import { resolveEditorialScopeAndDateline } from './dateline-helper';
import { recordSocialBroadcast } from './registry';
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
  context?: {
    title?: string;
    category?: string | null;
    district?: string | null;
    id?: string;
    content?: string | null;
    excerpt?: string | null;
  }
): string {
  let url = rawUrl && typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : '';

  // Strictly enforce 100% PEOPLE-FREE / NO HUMAN / NO STOCK MISMATCH policy.
  // If it contains any known human faces, hands, politicians (e.g. Obama), or mismatched photos:
  const isBannedStockPhoto =
    url.includes('photo-1585829365295') || // vintage typewriter
    url.includes('photo-1529107386315') || // Obama on telephone with people behind him
    url.includes('photo-1579783900882') || // vase of flowers painting
    url.includes('photo-1508614589041') || // toy drone
    url.includes('photo-1469854523086') || // yellow VW camper van in Utah
    url.includes('photo-1519003722824') || // blue BMW sports coupe
    url.includes('photo-1523240795612') || // college students / human faces
    url.includes('photo-1540910419892') || // human hand inserting ballot
    url.includes('photo-1532187863486') || // human lab scientists
    url.includes('photo-1589829545856') || // Lady Justice statue
    url.includes('photo-1464226184884');   // human hand picking strawberries

  if (!url || isBannedStockPhoto) {
    url = selectThematicSocialImage(context);
  }

  // Relative path -> prefix with public site domain
  if (url.startsWith('/')) {
    const siteUrl = getOfficialSiteUrl();
    url = `${siteUrl}${url}`;
  }

  // Localhost / 127.0.0.1 -> Meta servers cannot reach local ports, map to public site or fallback
  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    const siteUrl = getOfficialSiteUrl();
    try {
      const parsed = new URL(url);
      url = `${siteUrl}${parsed.pathname}${parsed.search}`;
    } catch {
      url = selectThematicSocialImage(context);
      if (url.startsWith('/')) {
        url = `${siteUrl}${url}`;
      }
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

export interface InstagramTestResult {
  success: boolean;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  is_never_expiring?: boolean;
  expires_in_hours?: number | null;
  publishing_quota?: { total: number; used: number; remaining: number };
  warning?: string;
  error?: string;
}

export function formatMetaInstagramError(errorObj: any, status: number): string {
  const rawMsg = errorObj?.message || `Meta Graph API error (status ${status})`;
  const code = errorObj?.code;
  const subcode = errorObj?.error_subcode;

  if (
    code === 4 ||
    code === 32 ||
    code === 613 ||
    subcode === 2207001 ||
    rawMsg.toLowerCase().includes('request limit') ||
    rawMsg.toLowerCase().includes('rate limit')
  ) {
    return 'Meta Instagram publishing limit reached: Meta enforces a strict daily limit of 25 posts per 24 hours per Instagram account and an hourly API request limit. Your Facebook page is unaffected because Facebook uses separate, higher limits. Please wait for Meta\'s rate limit window to reset (typically 30–60 minutes for call spikes, or rolling 24h for post quota).';
  }

  if (
    rawMsg.toLowerCase().includes('application has been deleted') ||
    rawMsg.toLowerCase().includes('error validating application')
  ) {
    return 'Meta Developer App Deleted or Invalid: The Meta Developer App linked to this token was deleted or unlinked on Meta for Developers. Please generate a fresh Access Token at developers.facebook.com and update it in Settings ➔ Instagram.';
  }

  if (rawMsg.toLowerCase().includes('expired') || rawMsg.toLowerCase().includes('session has expired') || code === 190) {
    return 'Meta Access Token has EXPIRED. Please generate a Never-Expiring Token in Settings ➔ Instagram.';
  }

  return rawMsg;
}

export async function testInstagramConnection(accountId: string, token: string): Promise<InstagramTestResult> {
  const cleanId = (accountId || '').trim();
  const cleanToken = (token || '').trim();

  if (!cleanId || !cleanToken) {
    return { success: false, error: 'Both Instagram Business Account ID and Access Token are required.' };
  }

  // Detect accidental Facebook Page ID in Instagram Account ID field
  if (cleanId === '1425986433936931') {
    return {
      success: false,
      error: 'ID 1425986433936931 is your Facebook Page ID (KJCPL news Network). Please enter your Instagram Business Account ID (17841429352837766) for @kjcpl.network.',
    };
  }

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanId)}?fields=id,username,name,followers_count&access_token=${encodeURIComponent(cleanToken)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const data = await res.json();

    if (!res.ok || data.error) {
      const rawMsg = data.error?.message || `Meta Graph API returned HTTP ${res.status}`;
      if (rawMsg.toLowerCase().includes('application has been deleted') || rawMsg.toLowerCase().includes('error validating application')) {
        return {
          success: false,
          error: 'Meta Developer App Deleted or Invalid: The Meta App associated with this Access Token was deleted or unlinked on Meta for Developers. Please generate a fresh Access Token and paste it in Settings ➔ Instagram.',
        };
      }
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

    // Inspect publishing quota via Meta content_publishing_limit
    let publishingQuota: { total: number; used: number; remaining: number } | undefined = undefined;
    try {
      const quotaRes = await fetch(
        `https://graph.facebook.com/v19.0/${encodeURIComponent(cleanId)}/content_publishing_limit?fields=config,quota_usage&access_token=${encodeURIComponent(cleanToken)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (quotaRes.ok) {
        const quotaData = await quotaRes.json();
        const firstEntry = quotaData?.data?.[0];
        if (firstEntry) {
          const total = firstEntry.config?.quota_total ?? 25;
          const used = firstEntry.quota_usage ?? 0;
          publishingQuota = {
            total,
            used,
            remaining: Math.max(0, total - used),
          };
          if (used >= total) {
            warning = `⚠️ Daily Post Limit Reached: You have published ${used}/${total} posts in the last 24 hours (Meta hard limit is ${total} posts/day). Meta will block new Instagram posts until the 24-hour window rolls over.`;
          }
        }
      }
    } catch {
      // quota check is non-fatal
    }

    return {
      success: true,
      username: data.username,
      name: data.name,
      profile_picture_url: data.profile_picture_url,
      followers_count: data.followers_count,
      is_never_expiring: isNeverExpiring,
      expires_in_hours: expiresInHours,
      publishing_quota: publishingQuota,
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

  // Duplicate prevention guard: if this article or identical title is already live on Instagram, skip!
  if (!config.force) {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'social_broadcast_registry')
        .maybeSingle();

      const registry = data?.value;
      if (article.id && registry?.[article.id]?.instagram?.live && registry?.[article.id]?.instagram?.postId) {
        console.log(`[Instagram Publisher] Article "${article.title}" is already live on Instagram (Post ID: ${registry[article.id].instagram.postId}). Skipping duplicate.`);
        return {
          success: true,
          postId: registry[article.id].instagram.postId,
          skipped: true,
        };
      }

      // Check recent audit logs for duplicate broadcast by headline similarity
      const { data: recentLogs } = await supabase
        .from('audit_logs')
        .select('target_id, details, reason')
        .eq('action', 'social.instagram.published')
        .order('created_at', { ascending: false })
        .limit(30);

      const normalizedCurrent = (article.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const duplicateLog = recentLogs?.find((log: any) => {
        const loggedTitle = (log.details?.title || log.reason || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return loggedTitle && (loggedTitle === normalizedCurrent || (loggedTitle.length > 20 && normalizedCurrent.length > 20 && (loggedTitle.includes(normalizedCurrent) || normalizedCurrent.includes(loggedTitle))));
      });

      if (duplicateLog) {
        console.log(`[Instagram Publisher] Article with matching headline was recently published to Instagram. Skipping duplicate.`);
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

  const captionParts = [
    `🚨 ${article.title.trim()}`,
    ``,
    editorial.dateline,
    ``,
    storyBody,
    ``,
    config.include_link_in_caption ? `🌐 Broadsheet: ${OFFICIAL_SITE_DOMAIN}` : '',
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
      const errMsg = formatMetaInstagramError(containerData.error, containerRes.status);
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
      const errMsg = formatMetaInstagramError(publishData.error, publishRes.status);
      console.error('[Instagram Publisher] Media publish error:', errMsg);
      return { success: false, error: errMsg };
    }

    console.log(`[Instagram Publisher] Successfully published "${article.title}" to Instagram (Post ID: ${publishData.id})`);

    // Record to broadcast registry so future queries detect this post immediately
    if (article.id) {
      await recordSocialBroadcast(supabase, {
        articleId: article.id,
        platform: 'instagram',
        postId: publishData.id,
      }).catch((recErr) => console.warn('[Instagram Publisher] Registry recording warning:', recErr));
    }

    // Record audit log for title-level deduplication
    try {
      await supabase.from('audit_logs').insert({
        action: 'social.instagram.published',
        target_type: 'article',
        target_id: article.id || null,
        result: 'success',
        reason: `Published to Instagram: ${article.title} (Post ID: ${publishData.id})`,
        details: {
          title: article.title,
          postId: publishData.id,
        },
      });
    } catch {
      // Non-blocking audit log
    }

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
