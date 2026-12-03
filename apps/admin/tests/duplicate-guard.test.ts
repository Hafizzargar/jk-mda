import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  areStoriesDuplicate,
  canonicalizeSourceUrl,
  stripHeadlineBoilerplate,
} from '../lib/newsroom/duplicate-guard.ts';
import {
  DuplicateTopicError,
  rewriteNewsWithGemini,
} from '../lib/newsroom/required-ai-rewrite.ts';

test('canonicalizeSourceUrl normalizes tracking parameters, hashes, www, and trailing slashes', () => {
  const urlA = 'https://www.greaterkashmir.com/kashmir/story-123/?utm_source=rss&fbclid=xyz#section';
  const urlB = 'https://greaterkashmir.com/kashmir/story-123';
  assert.equal(canonicalizeSourceUrl(urlA), 'https://greaterkashmir.com/kashmir/story-123');
  assert.equal(canonicalizeSourceUrl(urlA), canonicalizeSourceUrl(urlB));
});

test('stripHeadlineBoilerplate removes desk update prefixes, datelines, and publication tails', () => {
  assert.equal(
    stripHeadlineBoilerplate('Srinagar Civic Dispatch: Winter readiness review - Greater Kashmir'),
    'Winter readiness review'
  );
  assert.equal(
    stripHeadlineBoilerplate('Indian Football League: Samaleswari SC Secure 2-1 Away Win'),
    'Samaleswari SC Secure 2-1 Away Win'
  );
});

test('areStoriesDuplicate blocks tracking-param URLs, prefixed headline variants, and identical 5-gram bodies', () => {
  const existing = [
    {
      id: 'art-1',
      source: 'article' as const,
      title: 'Indian Football League: Samaleswari SC Secure 2-1 Away Win Against Real Kashmir FC',
      sourceUrl: 'https://kashmir.example/football-2-1',
      body: '<p>SRINAGAR — Samaleswari SC defeated Real Kashmir FC in a tight 2-1 match at TRC Turf Ground.</p>',
    },
    {
      id: 'art-2',
      source: 'article' as const,
      title: 'Digital Evolution in Broadcasting: How Gulistan News is Redefining Viewership',
      body: '<p>SRINAGAR — Gulistan News has expanded regional programming across cable and digital streaming platforms.</p>',
    },
    {
      id: 'draft-rejected-1',
      source: 'draft' as const,
      status: 'rejected',
      title: 'Rejected Old Wire Item on Highway Disruption',
      sourceUrl: 'https://wire.example/nh44-update?utm_medium=feed',
      body: '<p>NH44 closed for maintenance works between Ramban and Banihal sectors on Tuesday.</p>',
    },
  ];

  // Tracking param URL match against rejected draft blocks re-queuing
  const urlDup = areStoriesDuplicate(
    {
      title: 'Completely Reworded Headline About Traffic',
      sourceUrl: 'https://www.wire.example/nh44-update/',
    },
    existing
  );
  assert.equal(urlDup.duplicate, true);
  assert.equal(urlDup.reason, 'source_url');

  // Prefixed & reworded match
  const prefixDup = areStoriesDuplicate(
    {
      title: 'Samaleswari SC Secures 2-1 Away Triumph Against Real Kashmir FC',
    },
    existing
  );
  assert.equal(prefixDup.duplicate, true);

  // Prefix-stripped Gulistan News broadcast variant
  const gulistanDup = areStoriesDuplicate(
    {
      title: 'Digital Broadcast Revolution: How Gulistan News Expands Its Reach',
    },
    existing
  );
  assert.equal(gulistanDup.duplicate, true);

  // Cross-headline exact factual 5-gram body match
  const bodyText =
    'NEW DELHI — Union finance officials unveiled a specialized winter relief credit window covering forty-two hill districts across the Himalayan belt on Wednesday morning.';
  const bodyDup = areStoriesDuplicate(
    {
      title: 'Completely Different Headline Framing on Economic Policy',
      body: `<p>${bodyText}</p>`,
    },
    [
      {
        id: 'art-3',
        source: 'article' as const,
        title: 'Himalayan Belt Gets New Seasonal Liquidity Facility',
        body: `<p>${bodyText}</p>`,
      },
    ]
  );
  assert.equal(bodyDup.duplicate, true);
  assert.equal(bodyDup.reason, 'body_fact_overlap');
});

test('areStoriesDuplicate does not falsely flag unrelated events sharing generic place names or old boilerplate', () => {
  const genericBoilerplate =
    'Verified dispatches indicate significant developments regarding this case. Ground dispatches confirm that regulatory frameworks and designated oversight bureaus are monitoring the developments closely. Official bulletins indicate that field committees and technical inspectors have been tasked with submitting detailed status reports within prescribed deadlines.';

  const check = areStoriesDuplicate(
    {
      title: 'Marwah Residents Welcome Solar VSAT Connectivity Rollout',
      body: `<p>KISHTWAR — Engineers commissioned high-speed satellite links in snowbound Marwah block. ${genericBoilerplate}</p>`,
    },
    [
      {
        id: 'art-4',
        source: 'article' as const,
        title: 'Winter Food Grain Stocking Completed Across Snowbound Marwah',
        body: `<p>KISHTWAR — Food supplies arrived cleanly ahead of peak winter closure. ${genericBoilerplate}</p>`,
      },
    ]
  );
  assert.equal(check.duplicate, false);
});

test('rewriteNewsWithGemini trains prompt with recent titles and throws DuplicateTopicError when Gemini flags duplicateTopic', async () => {
  const originalEnvKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  let capturedPrompt = '';
  let callCount = 0;

  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    callCount++;
    const body = JSON.parse(String(init?.body || '{}'));
    capturedPrompt = body.contents?.[0]?.parts?.[0]?.text || '';
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    duplicateTopic: true,
                    duplicateOf: 'Indian Football League: Samaleswari SC Secure 2-1 Away Win Against Real Kashmir FC',
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        rewriteNewsWithGemini({
          title: 'Samaleswari edge past Real Kashmir 2-1 in Srinagar',
          excerpt: 'Samaleswari beat Real Kashmir FC in I-League action.',
          content: 'Samaleswari scored twice away from home to beat Real Kashmir.',
          existingRecentTitles: [
            'Indian Football League: Samaleswari SC Secure 2-1 Away Win Against Real Kashmir FC',
          ],
        }),
      (err: unknown) =>
        err instanceof DuplicateTopicError &&
        err.message.includes('Samaleswari SC Secure 2-1')
    );

    assert.ok(capturedPrompt.includes('ALREADY PUBLISHED / QUEUED STORIES (DO NOT DUPLICATE)'));
    assert.ok(capturedPrompt.includes('Samaleswari SC Secure 2-1 Away Win Against Real Kashmir FC'));
    assert.equal(callCount, 1, 'DuplicateTopicError must stop immediately without wasting backup keys');
  } finally {
    process.env.GEMINI_API_KEY = originalEnvKey;
    globalThis.fetch = originalFetch;
  }
});
