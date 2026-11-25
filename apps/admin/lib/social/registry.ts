import type { SupabaseClient } from '@supabase/supabase-js';

export interface SocialBroadcastRecord {
  live: boolean;
  postId?: string;
  permalink?: string;
  publishedAt: string;
}

export type ArticleSocialStatus = {
  facebook?: SocialBroadcastRecord;
  instagram?: SocialBroadcastRecord;
};

export type SocialRegistry = Record<string, ArticleSocialStatus>;

const SETTINGS_KEY = 'social_broadcast_registry';

/**
 * Returns the full social broadcast registry mapping article UUIDs to their
 * live Facebook and Instagram broadcast status. Automatically merges audit_logs.
 */
export async function getSocialBroadcastRegistry(supabase: SupabaseClient): Promise<SocialRegistry> {
  const registry: SocialRegistry = {};

  try {
    // 1. Fetch persistent registry from site_settings
    const { data } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', SETTINGS_KEY)
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      Object.assign(registry, data.value);
    }

    // 2. Query recent audit_logs for any broadcasts
    const { data: auditData } = await supabase
      .from('audit_logs')
      .select('action, target_id, reason, created_at')
      .in('action', ['social.facebook.published', 'social.instagram.published'])
      .order('created_at', { ascending: false })
      .limit(500);

    if (auditData) {
      for (const log of auditData) {
        if (!log.target_id) continue;
        const articleId = log.target_id;
        const platform = log.action === 'social.facebook.published' ? 'facebook' : 'instagram';
        if (!registry[articleId]) registry[articleId] = {};
        if (!registry[articleId][platform]) {
          const match = log.reason?.match(/Post ID:\s*([^\)]+)/);
          registry[articleId][platform] = {
            live: true,
            postId: match ? match[1].trim() : undefined,
            publishedAt: log.created_at,
          };
        }
      }
    }
  } catch (err) {
    console.warn('[Social Registry] Error loading registry:', err);
  }

  return registry;
}

/**
 * Persists a successful broadcast of an article to Facebook or Instagram
 */
export async function recordSocialBroadcast(
  supabase: SupabaseClient,
  params: {
    articleId: string;
    platform: 'facebook' | 'instagram';
    postId?: string;
    permalink?: string;
  }
): Promise<void> {
  try {
    const { articleId, platform, postId, permalink } = params;
    const existing = await getSocialBroadcastRegistry(supabase);

    if (!existing[articleId]) existing[articleId] = {};
    existing[articleId][platform] = {
      live: true,
      postId,
      permalink,
      publishedAt: new Date().toISOString(),
    };

    await supabase.from('site_settings').upsert({
      key: SETTINGS_KEY,
      value: existing,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Social Registry] Error recording broadcast:', err);
  }
}
