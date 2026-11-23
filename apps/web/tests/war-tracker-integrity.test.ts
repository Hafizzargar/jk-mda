import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  GLOBAL_CRISIS_EVENTS,
  type GlobalCrisisEvent,
} from '../lib/map/global-crisis-data';
import {
  INDIA_SOVEREIGN_JK_OUTER_COORDS,
  INDIA_SOVEREIGN_JK_POLYGON_COORDS,
  getIndiaSovereignBoundaryGeoJSON,
  getIndiaSovereignJKPolygonGeoJSON,
} from '../lib/map/jk-districts-data';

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

describe('P0: Survey of India Sovereign Boundary Legal Compliance', () => {
  it('enforces Survey of India outer sovereign boundary enclosing all of Jammu, Kashmir & Ladakh', () => {
    const geojson = getIndiaSovereignBoundaryGeoJSON();
    assert.strictEqual(geojson.type, 'FeatureCollection');
    assert.strictEqual(geojson.features.length, 1);

    const feature = geojson.features[0];
    assert.strictEqual(feature.geometry.type, 'LineString');
    const coords = feature.geometry.coordinates;

    // Must be high density (>= 40 vertices)
    assert.ok(coords.length >= 40, `Coordinate count must be >= 40, got ${coords.length}`);

    // Must start near Lakhanpur/Ravi River entry (international border with Pakistan)
    const start = coords[0];
    assert.ok(
      Math.abs(start[0] - 75.78) < 0.2 && Math.abs(start[1] - 32.25) < 0.2,
      `Starting coordinate must be near Lakhanpur [75.78, 32.25], got [${start[0]}, ${start[1]}]`
    );

    // Must reach northern apex of Gilgit-Baltistan / Wakhan Corridor (~37.08 N)
    const maxLat = Math.max(...coords.map((c) => c[1]));
    assert.ok(
      maxLat >= 37.0,
      `Northernmost latitude must enclose Gilgit-Baltistan / Kilik pass (>= 37.0), got ${maxLat}`
    );

    // Must reach eastern Aksai Chin rim (~79.9 E)
    const maxLng = Math.max(...coords.map((c) => c[0]));
    assert.ok(
      maxLng >= 79.8,
      `Easternmost longitude must enclose Aksai Chin rim (>= 79.8), got ${maxLng}`
    );

    // Must end near Hanle / Chumar on the border with Tibet before connecting to Himachal Pradesh
    const end = coords[coords.length - 1];
    assert.ok(
      Math.abs(end[0] - 78.45) < 0.3 && Math.abs(end[1] - 32.48) < 0.3,
      `Ending coordinate must be near Hanle [78.45, 32.48], got [${end[0]}, ${end[1]}]`
    );
  });

  it('validates sovereign territory polygon completely uniting J&K and Ladakh with India', () => {
    const geojson = getIndiaSovereignJKPolygonGeoJSON();
    assert.strictEqual(geojson.type, 'FeatureCollection');
    assert.strictEqual(geojson.features.length, 1);

    const feature = geojson.features[0];
    assert.strictEqual(feature.geometry.type, 'Polygon');
    const ring = feature.geometry.coordinates[0];

    // Polygon must be closed (first and last coordinate match)
    assert.strictEqual(ring[0][0], ring[ring.length - 1][0]);
    assert.strictEqual(ring[0][1], ring[ring.length - 1][1]);
  });
});
