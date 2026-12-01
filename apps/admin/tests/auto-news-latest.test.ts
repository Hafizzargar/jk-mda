import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasSimilarNewsHeadline } from '../lib/newsroom/auto-news-latest.ts';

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
