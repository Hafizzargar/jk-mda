import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicImageUrl, DEFAULT_INSTAGRAM_HASHTAGS } from '../lib/social/instagram';
import { DEFAULT_FACEBOOK_HASHTAGS, testFacebookConnection } from '../lib/social/facebook';

describe('Social Media Publishing & Distribution', () => {
  it('resolves relative image URLs to live public site domain', () => {
    const relativeUrl = '/uploads/news/chenab-bridge-1.jpg';
    const resolved = resolvePublicImageUrl(relativeUrl);
    assert.match(resolved, /^https:\/\/.*\/uploads\/news\/chenab-bridge-1\.jpg$/);
    assert.ok(!resolved.includes('localhost'), 'Should not contain localhost');
  });

  it('maps localhost URLs to live domain or fallback so Meta can fetch image', () => {
    const localhostUrl = 'http://localhost:3001/images/doda-cloudburst.jpg';
    const resolved = resolvePublicImageUrl(localhostUrl);
    assert.match(resolved, /^https:\/\//);
    assert.ok(!resolved.includes('localhost'), 'Should have stripped localhost');
  });

  it('provides verified fallback image for missing or blank URLs', () => {
    const fallback = resolvePublicImageUrl(null);
    assert.match(fallback, /^https:\/\/images\.unsplash\.com\//);
  });

  it('validates default regional hashtags contain key J&K focus areas', () => {
    assert.ok(DEFAULT_INSTAGRAM_HASHTAGS.includes('#ChenabValley'));
    assert.ok(DEFAULT_INSTAGRAM_HASHTAGS.includes('#PirPanjal'));
    assert.ok(DEFAULT_FACEBOOK_HASHTAGS.includes('#ChenabValley'));
    assert.ok(DEFAULT_FACEBOOK_HASHTAGS.includes('#PirPanjal'));
  });

  it('fails fast on empty Facebook credentials in test connection', async () => {
    const res = await testFacebookConnection('', '');
    assert.equal(res.success, false);
    assert.match(res.error || '', /required/i);
  });
});
