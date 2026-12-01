import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const STORY_UPDATE_EMAIL_COOLDOWN_MINUTES = 24 * 60;

export function createStoryUpdateEmailDedupKey(headline: string, articleId?: string): string {
  const identity = articleId
    ? `article:${articleId}`
    : `headline:${headline.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
  return createHash('sha256').update(identity).digest('hex');
}

export async function claimStoryUpdateEmail(
  service: SupabaseClient,
  dedupeKey: string,
): Promise<boolean> {
  const { data, error } = await service.rpc('claim_newsroom_story_update_email', {
    p_dedupe_key: dedupeKey,
    p_cooldown_minutes: STORY_UPDATE_EMAIL_COOLDOWN_MINUTES,
  });

  if (error) {
    throw new Error(`Could not check story-update email cooldown: ${error.message}`);
  }

  return data === true;
}

export async function releaseStoryUpdateEmailClaim(
  service: SupabaseClient,
  dedupeKey: string,
): Promise<void> {
  const { error } = await service
    .from('newsroom_story_update_email_dedup')
    .delete()
    .eq('dedupe_key', dedupeKey);

  if (error) {
    throw new Error(`Could not release story-update email cooldown: ${error.message}`);
  }
}
