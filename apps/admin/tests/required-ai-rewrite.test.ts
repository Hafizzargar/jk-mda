import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteNewsWithGemini } from '../lib/newsroom/required-ai-rewrite.ts';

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
