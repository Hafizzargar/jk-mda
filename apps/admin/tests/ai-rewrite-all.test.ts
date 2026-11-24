import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
} from '../lib/newsroom/source-sanitizer';

test('AI Rewrite All: Output Integrity & Competitor Elimination', () => {
  const rawInput = {
    title: 'High Court Grants Bail in Case — Daily Excelsior',
    excerpt: 'According to Greater Kashmir, the High Court has granted bail after parties settled.',
    content: `<p>According to PTI, the Jammu and Kashmir High Court granted bail to a scholar. The Daily Excelsior reported that the complainant withdrew objections.</p>`,
  };

  // Test sanitization on title
  const cleanTitle = sanitizeHeadline(rawInput.title);
  assert.equal(cleanTitle, 'High Court Grants Bail in Case');
  assert.ok(!cleanTitle.includes('Daily Excelsior'));

  // Test sanitization on excerpt
  const cleanExcerpt = stripExternalSourcesFromText(rawInput.excerpt);
  assert.ok(!cleanExcerpt.includes('Greater Kashmir'));

  // Test sanitization on body
  const cleanContent = stripExternalSourcesFromText(rawInput.content);
  assert.ok(!cleanContent.includes('PTI'));
  assert.ok(!cleanContent.includes('Daily Excelsior'));
});

test('AI Rewrite All: Robust JSON Parsing of AI Outputs', () => {
  // Test code fenced JSON output
  const rawResponse1 = '```json\n{\n  "title": "Clean Story Headline",\n  "excerpt": "Clear summary.",\n  "content": "<p>Content</p>"\n}\n```';
  let cleanJson1 = rawResponse1.trim();
  if (cleanJson1.startsWith('```')) {
    cleanJson1 = cleanJson1.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const parsed1 = JSON.parse(cleanJson1);
  assert.equal(parsed1.title, 'Clean Story Headline');
  assert.equal(parsed1.excerpt, 'Clear summary.');

  // Test output with conversational preamble and trailing notes
  const rawResponse2 = 'Here is the rewritten news story in simple language:\n\n{\n  "title": "Farmers Receive Subsidized Solar Pumps Across Doda",\n  "excerpt": "District authorities have distributed modern irrigation pumps.",\n  "content": "<p><strong>DODA —</strong> Full story.</p>"\n}\n\nHope this helps!';
  let cleanJson2 = rawResponse2.trim();
  const firstBrace = cleanJson2.indexOf('{');
  const lastBrace = cleanJson2.lastIndexOf('}');
  assert.ok(firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace);
  cleanJson2 = cleanJson2.substring(firstBrace, lastBrace + 1);
  const parsed2 = JSON.parse(cleanJson2);
  assert.equal(parsed2.title, 'Farmers Receive Subsidized Solar Pumps Across Doda');
  assert.ok(parsed2.content.includes('DODA —'));
});
