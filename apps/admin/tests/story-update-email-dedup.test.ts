import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  claimStoryUpdateEmail,
  createStoryUpdateEmailDedupKey,
  STORY_UPDATE_EMAIL_COOLDOWN_MINUTES,
} from '../lib/newsroom/story-update-email-dedup.ts';

describe('story update email deduplication', () => {
  it('uses the same key for equivalent headline casing and punctuation', () => {
    const keyA = createStoryUpdateEmailDedupKey('Rain & Snowfall: Jammu-Kashmir');
    const keyB = createStoryUpdateEmailDedupKey('RAIN snowfall Jammu Kashmir');

    assert.equal(keyA, keyB);
    assert.match(keyA, /^[a-f0-9]{64}$/);
  });

  it('uses article identity so headline wording changes do not bypass the cooldown', () => {
    const keyA = createStoryUpdateEmailDedupKey('Old headline', 'article-123');
    const keyB = createStoryUpdateEmailDedupKey('Rewritten headline', 'article-123');
    const otherArticleKey = createStoryUpdateEmailDedupKey('Old headline', 'article-456');

    assert.equal(keyA, keyB);
    assert.notEqual(keyA, otherArticleKey);
  });

  it('claims a notification once for a headline, category, and scope cooldown', async () => {
    let rpcArgs: Record<string, unknown> | undefined;
    const service = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        assert.equal(name, 'claim_newsroom_story_update_email');
        rpcArgs = args;
        return { data: false, error: null };
      },
    } as any;

    const claimed = await claimStoryUpdateEmail(
      service,
      createStoryUpdateEmailDedupKey('Rain expected in Jammu'),
    );

    assert.equal(claimed, false);
    assert.equal(rpcArgs?.p_cooldown_minutes, STORY_UPDATE_EMAIL_COOLDOWN_MINUTES);
  });

  it('surfaces database errors instead of sending without deduplication', async () => {
    const service = {
      rpc: async () => ({ data: null, error: { message: 'database unavailable' } }),
    } as any;

    await assert.rejects(
      claimStoryUpdateEmail(service, 'a'.repeat(64)),
      /Could not check story-update email cooldown: database unavailable/,
    );
  });
});
