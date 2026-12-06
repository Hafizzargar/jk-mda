import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  normalizeSourceName,
  sanitizeDraftItem,
  sanitizeDateline,
  buildPlainTextExcerpt,
  rewriteHeadlineOriginal,
  synthesizeFullOriginalBody,
} from '../lib/newsroom/source-sanitizer';
import { areNewsTitlesDuplicate } from '../lib/newsroom/news-intel';

test('Source Sanitizer: Headline Sanitization', () => {
  // Test stripping trailing and leading badges
  assert.equal(
    sanitizeHeadline('Cloudburst Hits Doda Villages — Greater Kashmir'),
    'Cloudburst Hits Doda Villages'
  );
  assert.equal(
    sanitizeHeadline('Jammu Highway Reopens for One-Way Traffic | Daily Excelsior'),
    'Jammu Highway Reopens for One-Way Traffic'
  );
  assert.equal(
    sanitizeHeadline('[PTI] India, France Conclude Joint Maritime Exercise in Arabian Sea'),
    'India, France Conclude Joint Maritime Exercise in Arabian Sea'
  );
  assert.equal(
    sanitizeHeadline('BBC: Global Oil Prices Surge Following Red Sea Developments'),
    'Global Oil Prices Surge Following Red Sea Developments'
  );
  assert.equal(
    sanitizeHeadline('Chenab Times - Power Restored in Kishtwar Town'),
    'Power Restored in Kishtwar Town'
  );
  assert.equal(
    sanitizeHeadline('Winter Preparedness Reviewed in Srinagar — Kashmir Times'),
    'Winter Preparedness Reviewed in Srinagar'
  );
});

test('Source Sanitizer: Text Body & Attribution Elimination', () => {
  // Test stripping "According to..."
  const text1 = 'According to Greater Kashmir, heavy snowfall disrupted normal life in the higher reaches of Gulmarg on Sunday.';
  const cleaned1 = stripExternalSourcesFromText(text1);
  assert.ok(!cleaned1.includes('Greater Kashmir'));
  assert.ok(cleaned1.includes('Heavy snowfall disrupted normal life in the higher reaches of Gulmarg'));

  // Test stripping "...reported that..."
  const text2 = 'The Daily Excelsior reported that the district administration ordered a magisterial inquiry.';
  const cleaned2 = stripExternalSourcesFromText(text2);
  assert.ok(!cleaned2.includes('Daily Excelsior'));
  assert.ok(/ground reports confirm that/i.test(cleaned2));

  // Test stripping parenthetical wire credits
  const text3 = 'Rescue teams evacuated 45 stranded passengers from Sinthan Top (With inputs from PTI).';
  const cleaned3 = stripExternalSourcesFromText(text3);
  assert.ok(!cleaned3.includes('PTI'));
  assert.equal(cleaned3, 'Rescue teams evacuated 45 stranded passengers from Sinthan Top.');

  // Test stripping trailing footer blocks
  const text4 = `Traffic resumed on the Mughal Road following clearance operations by emergency teams.
---
> **Reported & Filed by:** Daily Excelsior Correspondent
> Source: Daily Excelsior News Desk`;
  const cleaned4 = stripExternalSourcesFromText(text4);
  assert.ok(!cleaned4.includes('Daily Excelsior'));
  assert.ok(!cleaned4.includes('Reported & Filed by'));
  assert.equal(cleaned4, 'Traffic resumed on the Mughal Road following clearance operations by emergency teams.');
});

test('Source Sanitizer: Normalize Source Name to In-House KJCPL Desks', () => {
  assert.equal(normalizeSourceName('Greater Kashmir', 'Local News', 'srinagar'), 'KJCPL Kashmir Desk');
  assert.equal(normalizeSourceName('Daily Excelsior', 'Local News', 'jammu'), 'KJCPL Jammu Desk');
  assert.equal(normalizeSourceName('The Chenab Times (Rural Ground Bureau)', 'Local News', 'doda'), 'KJCPL Chenab Valley Desk');
  assert.equal(normalizeSourceName('BBC World News', 'International', null), 'KJCPL Global Desk');
  assert.equal(normalizeSourceName('PIB National News', 'National', null), 'KJCPL National Wire');
  assert.equal(normalizeSourceName('Rural J&K Facebook Wire', 'Local News', 'ramban'), 'KJCPL Chenab Valley Desk');
  assert.equal(normalizeSourceName('Unknown External Wire', 'General', null), 'KJCPL Ground Bureau');
});

test('Source Sanitizer: sanitizeDraftItem Full Object Cleansing', () => {
  const dirtyDraft = {
    source_title: 'Srinagar Smart City Completes Riverfront Lighting Project - Greater Kashmir',
    summary: 'According to Greater Kashmir, the project illuminates 5 km of the Jhelum bund.',
    source_name: 'Greater Kashmir',
    category: 'Local News',
    district: 'srinagar',
  };

  const sanitized = sanitizeDraftItem(dirtyDraft);
  assert.equal(sanitized.source_title, 'Srinagar Smart City Completes Riverfront Lighting Project');
  assert.ok(!sanitized.summary.includes('Greater Kashmir'));
  assert.equal(sanitized.source_name, 'KJCPL Kashmir Desk');
});

test('Facebook & Website Deduplication: areNewsTitlesDuplicate', () => {
  // Title on our Facebook vs Candidate feed item
  const fbPost = 'High-Speed Rail Project In J&K: Survey Work Begins Between Jammu And Srinagar';
  const candidateStory = 'Survey Begins For High-Speed Rail Corridor Connecting Jammu And Srinagar';
  assert.ok(areNewsTitlesDuplicate(fbPost, candidateStory), 'Should detect duplicate story matching our Facebook post');

  // Distinct stories should not match
  const distinctA = 'Cloudburst Damages Two Houses in Ramban Village';
  const distinctB = 'Kashmir Horticulture Exports Cross Historic 1000 Crore Mark';
  assert.ok(!areNewsTitlesDuplicate(distinctA, distinctB), 'Distinct stories must not be flagged as duplicates');
});

test('AI Body Content: HTML Cleansing & Brand Integrity', () => {
  const dirtyAiBody = `
<p><strong>SRINAGAR —</strong> The Jammu and Kashmir High Court on Monday issued a significant ruling regarding academic bail petitions.</p>

<div class="my-4 rounded-xl border border-cyan-200 bg-cyan-50/70 p-4">
  <p class="font-bold">Key Highlights</p>
  <ul>
    <li>According to Greater Kashmir, the bench examined trial records.</li>
    <li>Bail was granted subject to surety bonds (With inputs from PTI).</li>
  </ul>
</div>

<h2>Case Background</h2>
<p>The Daily Excelsior reported that the dispute was settled amicably between the parties.</p>
`;

  const cleaned = stripExternalSourcesFromText(dirtyAiBody);
  assert.ok(!cleaned.includes('Greater Kashmir'), 'Competitor Greater Kashmir must be removed from body HTML');
  assert.ok(!cleaned.includes('Daily Excelsior'), 'Competitor Daily Excelsior must be removed from body HTML');
  assert.ok(!cleaned.includes('PTI'), 'Agency PTI must be removed from body HTML');
  assert.ok(cleaned.includes('SRINAGAR —'), 'Lead dateline must be preserved');
  assert.ok(cleaned.includes('Key Highlights'), 'Key highlights must be preserved');
});

test('Source Sanitizer: Fixes Telangana dateline from SRINAGAR to HYDERABAD and fixes Kashmir weather category from International to Local News', () => {
  // 1. Telangana story with erroneous SRINAGAR dateline
  const telanganaDraft = {
    source_title: 'Telangana looks to expand stevia cultivation',
    summary: 'SRINAGAR — Telangana looks to expand stevia cultivation. Administrative authorities and local bureaus are reviewing the latest developments.',
    source_name: 'KJCPL National Wire',
    category: 'National',
  };

  const sanitizedTelangana = sanitizeDraftItem(telanganaDraft);
  assert.equal(sanitizedTelangana.category, 'National');
  assert.ok(sanitizedTelangana.summary?.startsWith('HYDERABAD —'), 'Telangana story must have HYDERABAD — dateline, NOT SRINAGAR —');
  assert.ok(!sanitizedTelangana.summary?.includes('SRINAGAR'), 'Telangana story must not mention SRINAGAR in dateline');

  // 2. Kashmir weather story wrongly tagged as International in DB
  const weatherDraft = {
    source_title: 'Kashmir shivers as mercury plunges below freezing, Pahalgam coldest at -4.6°C',
    summary: 'SRINAGAR — Srinagar, Nov 24: Kashmir continued to reel under intense cold conditions across the Valley, with Pahalgam emerging as coldest.',
    source_name: 'Greater Kashmir',
    category: 'International', // wrongly stored in DB
  };

  const sanitizedWeather = sanitizeDraftItem(weatherDraft);
  assert.equal(sanitizedWeather.category, 'Local News', 'Kashmir and Pahalgam freezing weather must be classified as Local News, never International');
  assert.equal(sanitizedWeather.source_name, 'KJCPL Kashmir Desk');
  assert.ok(sanitizedWeather.summary?.includes('SRINAGAR —') || sanitizedWeather.summary?.includes('PAHALGAM —'));

  // 3. Andhra / YSRCP election story
  const ysrcpDraft = {
    source_title: 'YSRCP alleges intimidation of women candidates in local body elections',
    summary: 'SRINAGAR — Party MLC Varudu Kalyani warns officials against acting in favour of the ruling party in Andhra Pradesh.',
    source_name: 'The Hindu National',
    category: 'National',
  };

  const sanitizedYsrcp = sanitizeDraftItem(ysrcpDraft);
  assert.equal(sanitizedYsrcp.category, 'National');
  assert.ok(sanitizedYsrcp.summary?.startsWith('AMARAVATI —'), 'YSRCP/Andhra story must have AMARAVATI — dateline');
  assert.ok(!sanitizedYsrcp.summary?.includes('SRINAGAR'));
});

test('Source Sanitizer: rewriteHeadlineOriginal transforms wire headlines to original broadsheet headlines', () => {
  const original1 = rewriteHeadlineOriginal('Telangana looks to expand stevia cultivation');
  assert.ok(!original1.includes('looks to expand'), 'Should rewrite wire phrase "looks to expand"');
  assert.ok(original1.includes('Announces Strategic Plan to Expand') || original1.includes('Stevia'));

  const original2 = rewriteHeadlineOriginal('Srinagar-Jammu highway reopens after overnight landslide clearance');
  assert.ok(original2.includes('Traffic Flow Restored') || original2.includes('Following'), 'Should rewrite highway reopens phrase');

  const original3 = rewriteHeadlineOriginal('MLC warns officials against bias in Andhra elections');
  assert.ok(original3.includes('Directives'), 'Should rewrite warns officials phrase');

  const indiranagarWire = 'Digital campaign helps Indiranagar residents file 1,200 objections to tree clearance';
  const originalIndiranagar = rewriteHeadlineOriginal(indiranagarWire, 'Environment');
  assert.notEqual(originalIndiranagar.toLowerCase(), indiranagarWire.toLowerCase(), 'Must never be identical to raw wire headline');
  assert.ok(originalIndiranagar.includes('Civic Initiative') || originalIndiranagar.includes('Formal Representations') || originalIndiranagar.includes('Tree Clearance'));
});

test('Source Sanitizer: sanitizeDraftItem correctly identifies Bengaluru dateline from source URL and Indiranagar content', () => {
  const draft = {
    source_title: 'Digital campaign helps Indiranagar residents file 1,200 objections to tree clearance',
    summary: 'Nearly 1,200 objections were received via email, following an initiative by a resident welfare association to encourage local residents to oppose the proposed tree clearance.',
    source_name: 'The Hindu National',
    source_url: 'https://www.thehindu.com/news/cities/bangalore/digital-campaign-helps-indiranagar-residents-file-1200-objections-to-tree-clearance/article71738636.ece',
    category: 'National',
  };

  const sanitized = sanitizeDraftItem(draft);
  assert.equal(sanitized.category, 'National');
  assert.ok(sanitized.summary?.startsWith('BENGALURU —'), `Summary must start with BENGALURU —, got: ${sanitized.summary?.slice(0, 30)}`);
  assert.ok(!sanitized.summary?.includes('NEW DELHI —'), 'Must not have New Delhi dateline for Bangalore story');
  assert.ok(!sanitized.summary?.includes('SRINAGAR —'), 'Must not have Srinagar dateline for Bangalore story');
});

test('Source Sanitizer: sanitizeDraftItem corrects Goa and National wire drafts mislabeled as Doda / Local News', () => {
  const dirtyGoaDraft = {
    source_title: 'Major Boost for Inclusive Cinema: Cinedubs Partners with IFFI Goa 2026',
    summary: 'CHENAB VALLEY — The International Film Festival of India (IFFI) 2026 in Goa is set to significantly enhance its accessibility features, announcing a strategic partnership with the Cinedubs mobile application.',
    source_name: 'The Chenab Times',
    category: 'Local News',
    district: 'doda',
  };

  const cleanGoa = sanitizeDraftItem(dirtyGoaDraft);
  assert.equal(cleanGoa.category, 'National');
  assert.equal(cleanGoa.district, null, 'Must clear district to null');
  assert.equal(cleanGoa.source_name, 'KJCPL National Wire');
  assert.ok(cleanGoa.summary?.startsWith('PANAJI —'), `Summary must start with PANAJI —, got: ${cleanGoa.summary?.slice(0, 30)}`);
  assert.ok(!cleanGoa.summary?.includes('CHENAB VALLEY —'), 'Must strip CHENAB VALLEY dateline');

  const dirtyRahulDraft = {
    source_title: "Rahul Gandhi's Israel Stance Ignites Opposition Rift, Draws Sharp Rebuke from Allies",
    summary: "CHENAB VALLEY — Opposition leader Rahul Gandhi's mid-November remarks on India's relationship with Israel have sparked a significant political controversy, drawing sharp criticism from within his own alliance.",
    source_name: 'The Chenab Times',
    category: 'Local News',
    district: 'doda',
  };

  const cleanRahul = sanitizeDraftItem(dirtyRahulDraft);
  assert.equal(cleanRahul.category, 'National');
  assert.equal(cleanRahul.district, null, 'Must clear district to null');
  assert.equal(cleanRahul.source_name, 'KJCPL National Wire');
  assert.ok(cleanRahul.summary?.startsWith('NEW DELHI —'), `Summary must start with NEW DELHI —, got: ${cleanRahul.summary?.slice(0, 30)}`);
  assert.ok(!cleanRahul.summary?.includes('CHENAB VALLEY —'), 'Must strip CHENAB VALLEY dateline');
});

test('Source Sanitizer: synthesizeFullOriginalBody creates a complete 4-paragraph original report', () => {
  const fullBody = synthesizeFullOriginalBody({
    headline: 'Telangana Announces Strategic Plan to Expand Commercial Stevia Cultivation',
    rawSnippet: 'Telangana looks to expand stevia cultivation. Administrative authorities and local bureaus are reviewing the latest developments.',
    category: 'Economy',
    dateline: 'HYDERABAD —',
    scope: 'National',
  });

  const paragraphs = fullBody.split('\n\n');
  assert.equal(paragraphs.length, 4, 'Must generate exactly 4 well-structured journalistic paragraphs');
  assert.ok(paragraphs[0].startsWith('HYDERABAD —'), 'Lead paragraph must start with dateline');
  assert.ok(paragraphs[1].includes('strategic economic shift') || paragraphs[1].includes('cultivation'), 'Second paragraph must provide factual context');
  assert.ok(paragraphs[2].includes('Official bulletins') || paragraphs[2].includes('committees'), 'Third paragraph must detail official procedures');
  assert.ok(paragraphs[3].includes('Looking ahead'), 'Fourth paragraph must provide civic/future outlook');
  assert.ok(fullBody.split(/\s+/).length > 100, 'Article must have over 100 words (no 1-line wire summaries)');
});

test('Source Sanitizer: sanitizeDateline preserves <p> wrapper without duplicate datelines and buildPlainTextExcerpt strips HTML', () => {
  const htmlBody = 'SRINAGAR — <p>SRINAGAR — Anantnag Police stepped up anti-drug enforcement.</p><p>More than 600 cases were filed.</p>';
  const cleanedHtml = sanitizeDateline(htmlBody, 'ANANTNAG —', 'Local News');
  assert.ok(cleanedHtml.startsWith('<p>ANANTNAG — Anantnag Police'), `Expected dateline inside <p>, got: ${cleanedHtml}`);
  assert.ok(!cleanedHtml.includes('SRINAGAR —'), 'Duplicate Srinagar dateline should be stripped');

  const excerpt = buildPlainTextExcerpt(htmlBody, 320);
  assert.ok(!excerpt.includes('<p>') && !excerpt.includes('</p>'), 'Plain-text excerpt must not contain HTML tags');
  assert.equal(excerpt, 'SRINAGAR — Anantnag Police stepped up anti-drug enforcement. More than 600 cases were filed.');
});

test('Source Sanitizer & AI Checks: strips Jammu Links News and blocks 1-line headline-copy stubs', async () => {
  const { runAutomaticAiChecks } = await import('../lib/newsroom/ai-checks');

  const dirtyHeadline = 'FDA continues Food Safety awareness campaign under Mission Safe Food - Jammu Links News';
  const cleanHeadline = sanitizeHeadline(dirtyHeadline);
  assert.ok(!/Jammu Links News/i.test(cleanHeadline), 'Jammu Links News must be stripped from headline');

  const dirtyBody = '<p>JAMMU — FDA continues Food Safety awareness campaign under ‘Mission Safe Food’ Jammu Links News</p>';
  const cleanBody = stripExternalSourcesFromText(dirtyBody);
  assert.ok(!/Jammu Links News/i.test(cleanBody), 'Jammu Links News must be stripped from body');

  const checkResult = runAutomaticAiChecks({
    headline: 'FDA continues Food Safety awareness campaign under ‘Mission Safe Food’',
    summary: dirtyBody,
    category: 'Local News',
    district: 'jammu',
    rawSourceTitle: 'FDA continues Food Safety awareness campaign under ‘Mission Safe Food’',
    isAiRewritten: true,
  });
  assert.equal(checkResult.passed, false, '1-line stub repeating headline with competitor attribution must fail AI checks');
});


