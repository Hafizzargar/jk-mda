import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  GLOBAL_CRISIS_EVENTS,
  type GlobalCrisisEvent,
} from '../lib/map/global-crisis-data';

describe('P0: War Tracker Editorial Integrity & Strict Source Validation', () => {
  it('ensures every crisis event has a valid sourceUrl, sourceName, and publishedAt', () => {
    assert.ok(GLOBAL_CRISIS_EVENTS.length > 0, 'GLOBAL_CRISIS_EVENTS must not be empty');

    for (const event of GLOBAL_CRISIS_EVENTS) {
      // 1. Mandatory sourceUrl
      assert.ok(
        typeof event.sourceUrl === 'string' && event.sourceUrl.startsWith('http'),
        `Event ${event.id} must have a valid sourceUrl starting with http/https, got: ${event.sourceUrl}`
      );

      // 2. Mandatory sourceName
      assert.ok(
        typeof event.sourceName === 'string' && event.sourceName.trim().length > 0,
        `Event ${event.id} must have a non-empty sourceName, got: ${event.sourceName}`
      );

      // 3. Mandatory publishedAt
      assert.ok(
        typeof event.publishedAt === 'string' && !isNaN(Date.parse(event.publishedAt)),
        `Event ${event.id} must have a valid ISO publishedAt timestamp, got: ${event.publishedAt}`
      );
    }
  });

  it('rejects any event with dates older than 5 days from the active publication window', () => {
    // Active simulation / reference window
    const referenceTimestamp = new Date('2026-11-23T23:59:59Z').getTime();
    const fiveDaysMs = 5 * 24 * 60 * 60 * 1000;

    for (const event of GLOBAL_CRISIS_EVENTS) {
      const eventTime = new Date(event.publishedAt).getTime();
      const ageDiff = referenceTimestamp - eventTime;

      assert.ok(
        ageDiff >= 0 && ageDiff <= fiveDaysMs + 60000, // allow small 1-minute margin
        `Event ${event.id} publishedAt (${event.publishedAt}) is older than 5 days from reference date (${eventTime} vs ${referenceTimestamp})`
      );
    }
  });

  it('strictly excludes historical 2024 natural catastrophes masquerading as current events', () => {
    for (const event of GLOBAL_CRISIS_EVENTS) {
      const text = `${event.id} ${event.title} ${event.description}`.toLowerCase();
      assert.strictEqual(
        text.includes('tropical storm sara'),
        false,
        `Event ${event.id} contains 2024 Tropical Storm Sara`
      );
      assert.strictEqual(
        text.includes('typhoon pepito'),
        false,
        `Event ${event.id} contains 2024 Typhoon Pepito`
      );
      assert.strictEqual(
        text.includes('mount lewotobi'),
        false,
        `Event ${event.id} contains 2024 Mount Lewotobi eruption`
      );
    }
  });

  it('strictly rejects false military tech claims across all crisis dispatches', () => {
    for (const event of GLOBAL_CRISIS_EVENTS) {
      const text = `${event.description} ${event.strategicImpact || ''}`.toLowerCase();
      assert.strictEqual(
        text.includes('satellite thermal anomalies'),
        false,
        `Event ${event.id} makes unsubstantiated claims of satellite thermal anomalies`
      );
      assert.strictEqual(
        text.includes('coastal radar arrays'),
        false,
        `Event ${event.id} makes unsubstantiated claims of coastal radar arrays`
      );
    }
  });
});
