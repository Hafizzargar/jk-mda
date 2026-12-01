import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findSimilarNewsHeadline,
  hasSimilarNewsHeadline,
  isRetryableNewsDraft,
} from '../lib/newsroom/auto-news-latest.ts';

test('auto News Latest rejects a headline similar to a recent story', () => {
  assert.equal(
    hasSimilarNewsHeadline(
      'Doda administration announces major road closure across the Chenab Valley',
      ['Doda administration announces major road closure in Chenab Valley']
    ),
    true
  );
});

test('auto News Latest accepts a headline distinct from recent stories', () => {
  assert.equal(
    hasSimilarNewsHeadline(
      'Kashmir University researchers launch a new cold-resistant crop trial',
      ['Doda administration announces a major road closure in Chenab Valley']
    ),
    false
  );
});

test('auto News Latest detects similar Urdu headlines', () => {
  assert.equal(
    hasSimilarNewsHeadline(
      'ڈوڈہ انتظامیہ نے چناب ویلی میں سڑک کی بندش کا اعلان کیا',
      ['ڈوڈہ انتظامیہ نے چناب ویلی میں سڑک بند ہونے کا اعلان کیا']
    ),
    true
  );
});

test('a rejected News Latest draft can be retried, but an active draft cannot', () => {
  assert.equal(isRetryableNewsDraft('rejected'), true);
  assert.equal(isRetryableNewsDraft('pending'), false);
  assert.equal(isRetryableNewsDraft('approved'), false);
});

test('duplicate detection returns the matched headline for the queue warning', () => {
  const knownHeadline = 'Doda GMC employees launch hunger strike over unresolved demands';
  assert.equal(
    findSimilarNewsHeadline(
      'Doda GMC employees announce hunger strike over unresolved demands',
      [knownHeadline]
    ),
    knownHeadline
  );
});
