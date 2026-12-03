import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasSpecificTopicOverlap, rewriteNewsWithGemini } from '../lib/newsroom/required-ai-rewrite.ts';
import { extractArticleParagraphsFromHtml } from '../lib/newsroom/source-fetcher.ts';

const keyEnvironmentNames = [
  'GEMINI_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GEMINI_API_KEY_1',
  'GEMINI_API_KEY_2',
  'GEMINI_API_KEY_3',
  'GEMINI_MODEL',
] as const;

test('required rewrite retries a retired configured Gemini model with the supported lite model', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GEMINI_MODEL = 'models/retired-model';

  const rewritten = {
    title: 'Officials revise emergency response plan after review',
    excerpt: 'Officials outlined a revised response after reviewing the verified details.',
    content: '<p>Officials announced a revised response plan after reviewing the verified details. The department said teams will coordinate with local authorities while the next steps are completed. Residents will receive further updates through official channels.</p>',
    suggestedCategory: 'Local News',
    suggestedDistrict: 'srinagar',
  };

  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes('/models/retired-model:')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found.' } }), { status: 404 });
    }
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(rewritten) }] } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await rewriteNewsWithGemini({
      title: 'Emergency response update published after officials review',
      excerpt: 'Officials reviewed the response plan and outlined the next steps for local residents.',
      content: 'Officials reviewed the response plan and outlined the next steps for local residents.',
    });

    assert.equal(result.title, rewritten.title);
    assert.equal(requestedUrls.length, 2);
    assert.ok(requestedUrls[1].includes('/models/gemini-flash-lite-latest:'));
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('required rewrite can preserve the source language', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  const rewritten = {
    title: 'ڈوڈہ انتظامیہ نے سڑک کی بحالی کا نیا منصوبہ پیش کیا',
    excerpt: 'حکام نے بتایا کہ مقامی سڑکوں کی بحالی کے لیے نیا منصوبہ شروع کیا جا رہا ہے۔',
    content: '<p>حکام نے بتایا کہ مقامی سڑکوں کی بحالی کے لیے نیا منصوبہ شروع کیا جا رہا ہے۔ متعلقہ محکمے کام کی نگرانی کریں گے اور شہریوں کو پیش رفت سے آگاہ کیا جائے گا۔ منصوبے کی مزید تفصیلات بعد میں جاری کی جائیں گی۔</p>',
    suggestedCategory: 'Local News',
    suggestedDistrict: 'doda',
  };
  let prompt = '';
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body));
    prompt = request.contents[0].parts[0].text;
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(rewritten) }] } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await rewriteNewsWithGemini({
      title: 'ڈوڈہ انتظامیہ نے سڑک کی بحالی سے متعلق اعلان کیا',
      excerpt: 'حکام نے مقامی سڑکوں کی بحالی کے بارے میں منصوبے کی تفصیلات جاری کیں۔',
      content: 'حکام نے مقامی سڑکوں کی بحالی کے بارے میں منصوبے کی تفصیلات جاری کیں۔',
      preserveSourceLanguage: true,
    });

    assert.match(prompt, /same language as the source report/);
    assert.ok(result.title.includes('ڈوڈہ'));
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('required rewrite retries incomplete model output once with stricter rewrite guidance', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  const completeRewrite = {
    title: 'Officials announce revised emergency response plan',
    excerpt: 'Officials outlined a revised response plan after reviewing verified details from the department.',
    content: '<p>Officials announced a revised response plan after reviewing verified details. The department said teams will coordinate with local authorities while the next steps are completed. Residents will receive further updates through official channels.</p>',
    suggestedCategory: 'Local News',
    suggestedDistrict: 'srinagar',
  };
  const prompts: string[] = [];
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body));
    prompts.push(request.contents[0].parts[0].text);
    const result = prompts.length === 1
      ? {
          title: 'Emergency response update published after officials review',
          excerpt: 'Officials reviewed the response plan.',
          content: '<p>Officials reviewed the response plan.</p>',
        }
      : completeRewrite;
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await rewriteNewsWithGemini({
      title: 'Emergency response update published after officials review',
      excerpt: 'Officials reviewed the response plan and outlined the next steps for local residents.',
      content: 'Officials reviewed the response plan and outlined the next steps for local residents.',
    });

    assert.equal(result.title, completeRewrite.title);
    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /previous response did not pass completeness\/originality checks/i);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('required rewrite reports when source material cannot support a factual rewrite', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              title: '',
              excerpt: '',
              content: '',
              sourceInsufficient: true,
            }),
          }],
        },
      }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );

  try {
    await assert.rejects(
      rewriteNewsWithGemini({ title: 'Short alert' }),
      /source material is insufficient for a factual rewrite/
    );
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('required rewrite recognizes unchanged article text even when Gemini adds HTML tags', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  const sourceContent = 'Officials announced a revised response plan after reviewing verified details. The department said teams will coordinate with local authorities while the next steps are completed. Residents will receive further updates through official channels.';
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              title: 'Officials announce a new emergency response plan',
              excerpt: 'Officials outlined revised steps for the emergency response after a review of the verified details.',
              content: `<p>${sourceContent}</p>`,
            }),
          }],
        },
      }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );

  try {
    await assert.rejects(
      rewriteNewsWithGemini({
        title: 'Emergency response update published after officials review',
        excerpt: 'Officials reviewed the response plan and outlined the next steps for local residents.',
        content: sourceContent,
      }),
      /article body unchanged/
    );
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('required rewrite rejects short <7 sentence body and duplicate excerpt when minSentences is set', async () => {
  const previousEnvironment = keyEnvironmentNames.map((name) => [name, process.env[name]] as const);
  const previousFetch = globalThis.fetch;
  for (const name of keyEnvironmentNames) delete process.env[name];
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  let callCount = 0;
  const eightSentenceBody = [
    '<p><strong>JAMMU —</strong> District officials reviewed winter readiness across key highway corridors on Thursday morning. Maintenance crews deployed clearing equipment along vulnerable mountain stretches before snowfall intensifies.</p>',
    '<p>Engineering teams inspected power substations and backup transformers serving rural hospitals. Authorities confirmed that fuel reserves for emergency generators have been stocked at primary health centres.</p>',
    '<p>Transport regulators issued advisory timings for heavy commercial vehicles moving through high-altitude passes. Traffic police personnel have been stationed at major checkpoints to monitor road conditions.</p>',
    '<p>Control room helplines will remain operational round the clock throughout the cold spell. Residents have been urged to check daily advisories before undertaking overnight inter-district travel.</p>',
  ].join('\n');

  globalThis.fetch = async () => {
    callCount++;
    const payload = callCount === 1
      ? {
          title: 'Authorities review winter preparations across Jammu highland routes',
          excerpt: 'JAMMU — Authorities reviewed winter preparations across Jammu routes. Crews are deployed.',
          content: '<p><strong>JAMMU —</strong> Authorities reviewed winter preparations across Jammu routes. Crews are deployed.</p>',
        }
      : {
          title: 'Authorities bolster winter preparedness across key Jammu highway corridors',
          excerpt: 'Engineering teams and traffic regulators have activated round-the-clock monitoring and emergency generator reserves ahead of winter snowfall.',
          content: eightSentenceBody,
        };
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await rewriteNewsWithGemini({
      title: 'Winter preparedness review held in Jammu divisions',
      excerpt: 'Officials held a meeting on winter readiness.',
      content: 'Officials held a winter readiness review meeting covering highway maintenance, power backup, hospital generators, and traffic advisories.',
      minSentences: 7,
      maxSentences: 15,
    });
    assert.equal(callCount, 2);
    assert.ok(result.content.includes('Control room helplines'));
    assert.ok(!result.excerpt.startsWith('JAMMU —'));
  } finally {
    globalThis.fetch = previousFetch;
    for (const [name, value] of previousEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('extractArticleParagraphsFromHtml extracts clean article paragraphs and drops boilerplate', () => {
  const sampleHtml = `
    <html>
      <body>
        <nav><p>Home Latest News Subscribe Today for unlimited access</p></nav>
        <article>
          <p>Sign up for our daily newsletter to get alerts in your inbox.</p>
          <p>Authorities in Srinagar opened two new traffic regulation booths along the busy Boulevard corridor to ease morning congestion.</p>
          <p>According to PTI reports, commuters experienced delays earlier in the week before signage was upgraded across three junctions.</p>
        </article>
        <script>console.log('tracking');</script>
      </body>
    </html>
  `;
  const extracted = extractArticleParagraphsFromHtml(sampleHtml);
  assert.ok(extracted.includes('Boulevard corridor'));
  assert.ok(!extracted.includes('Subscribe Today'));
  assert.ok(!extracted.includes('PTI'));
});

test('hasSpecificTopicOverlap rejects unrelated Ladakh stories and detects genuine BEML duplicates', () => {
  assert.equal(
    hasSpecificTopicOverlap(
      'In Ladakh Hill Council fray, women hail quota, pitch for roads, jobs, Sixth Schedule',
      'Ladakh: Thoise Airport nears operational readiness, commercial flight services likely to begin soon'
    ),
    false
  );
  assert.equal(
    hasSpecificTopicOverlap(
      'Ministry of Defence issues Rs 767 crore order for self-propelled mine buriers from BEML',
      'BEML Wins Rs 767 Crore Army Contract, Putting Defence PSU Shares In Focus'
    ),
    true
  );
});
