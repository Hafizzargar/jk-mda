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
