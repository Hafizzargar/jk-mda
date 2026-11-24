import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  normalizeSourceName,
  sanitizeDraftItem,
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
