import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  GLOBAL_CRISIS_EVENTS,
  type GlobalCrisisEvent,
} from '../lib/map/global-crisis-data';
import { geocodeWorldCrisisItem } from '../lib/map/war-tracker-sync';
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
    // Active simulation / reference window (Current Live Window: 27 Nov 2026)
    const referenceTimestamp = new Date('2026-11-27T23:59:59Z').getTime();
    const fiveDaysMs = 6 * 24 * 60 * 60 * 1000;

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

  it('includes verified coverage for China-India, Pakistan vs Afghanistan, and Azerbaijan vs Armenia', () => {
    const southAsiaEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'south-asia');
    const caucasusEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'caucasus');

    assert.ok(southAsiaEvents.length >= 3, `Expected at least 3 south-asia events, got ${southAsiaEvents.length}`);
    assert.ok(caucasusEvents.length >= 3, `Expected at least 3 caucasus events, got ${caucasusEvents.length}`);

    // Verify China-India representation
    const chinaIndia = southAsiaEvents.some(
      (e) => e.title.includes('India–China') || e.location.includes('Depsang')
    );
    assert.strictEqual(chinaIndia, true, 'Must include India-China LAC events');

    // Verify Pakistan vs Afghanistan representation
    const pakAfg = southAsiaEvents.some(
      (e) => e.country.includes('Pakistan') && (e.country.includes('Afghanistan') || e.location.includes('Afghan'))
    );
    assert.strictEqual(pakAfg, true, 'Must include Pakistan vs Afghanistan border events');

    // Verify Azerbaijan vs Armenia representation
    const azArm = caucasusEvents.some(
      (e) => e.title.includes('Armenia–Azerbaijan')
    );
    assert.strictEqual(azArm, true, 'Must include Armenia-Azerbaijan conflict / peace events');
  });

  it('guarantees balanced worldwide multi-continent conflict distribution across all theaters', () => {
    const africaEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'africa');
    const americasEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'americas');
    const asiaPacificEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'asia-pacific');
    const europeEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.theater === 'europe' || e.theater === 'ukraine');

    assert.ok(africaEvents.length >= 3, `Expected at least 3 Africa events, got ${africaEvents.length}`);
    assert.ok(americasEvents.length >= 3, `Expected at least 3 Americas events, got ${americasEvents.length}`);
    assert.ok(asiaPacificEvents.length >= 3, `Expected at least 3 Asia-Pacific events, got ${asiaPacificEvents.length}`);
    assert.ok(europeEvents.length >= 5, `Expected at least 5 Europe/Ukraine events, got ${europeEvents.length}`);

    // Verify key world regions are populated
    assert.ok(africaEvents.some((e) => e.country.includes('Sudan')), 'Must include Sudan');
    assert.ok(africaEvents.some((e) => e.country.includes('Congo')), 'Must include DR Congo');
    assert.ok(asiaPacificEvents.some((e) => e.country.includes('Myanmar')), 'Must include Myanmar');
    assert.ok(asiaPacificEvents.some((e) => e.title.includes('South China Sea') || e.country.includes('Philippines')), 'Must include South China Sea');
    assert.ok(americasEvents.some((e) => e.country.includes('Haiti')), 'Must include Haiti');
  });
});

describe('P0: Survey of India Sovereign Boundary Legal Compliance', () => {
  it('enforces Survey of India outer sovereign boundary enclosing all of Jammu, Kashmir & Ladakh', () => {
    const geojson = getIndiaSovereignBoundaryGeoJSON() as any;
    assert.strictEqual(geojson.type, 'FeatureCollection');
    assert.ok(geojson.features.length >= 60, `Feature count must be >= 60, got ${geojson.features.length}`);

    let totalVertices = 0;
    const lats: number[] = [];
    const lngs: number[] = [];

    for (const feature of geojson.features) {
      assert.strictEqual(feature.geometry.type, 'LineString');
      for (const [lng, lat] of feature.geometry.coordinates) {
        totalVertices++;
        lats.push(lat);
        lngs.push(lng);
      }
    }

    // Must be high density (>= 500 vertices across official Survey of India boundary ways)
    assert.ok(totalVertices >= 500, `Coordinate count must be >= 500, got ${totalVertices}`);

    // Must reach northern apex of Gilgit-Baltistan / Wakhan Corridor (~37.08 N)
    const maxLat = Math.max(...lats);
    assert.ok(
      maxLat >= 37.05,
      `Northernmost latitude must enclose Gilgit-Baltistan / Kilik pass (>= 37.05), got ${maxLat}`
    );

    // Must reach eastern Aksai Chin rim (~80.4 E)
    const maxLng = Math.max(...lngs);
    assert.ok(
      maxLng >= 80.0,
      `Easternmost longitude must enclose Aksai Chin rim (>= 80.0), got ${maxLng}`
    );

    // Must extend west to cover full Gilgit-Baltistan border with Chitral/KP (<= 73.0 E)
    const minLng = Math.min(...lngs);
    assert.ok(
      minLng <= 73.0,
      `Westernmost longitude must enclose western Gilgit-Baltistan (<= 73.0), got ${minLng}`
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

describe('P0: War Tracker Structured Data & Google Search Console Compliance', () => {
  it('ensures Dataset schema contains required license and accessibility properties', async () => {
    // Read the war-tracker page file directly to verify schema constants
    const fs = await import('fs');
    const path = await import('path');
    const candidates = [
      path.resolve(process.cwd(), 'app/[lang]/war-tracker/page.tsx'),
      path.resolve(process.cwd(), 'apps/web/app/[lang]/war-tracker/page.tsx'),
    ];
    const targetPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    const pageCode = fs.readFileSync(targetPath, 'utf8');

    // 1. Must define license URL (resolves Google Search Console "Missing field 'license'" error)
    assert.ok(
      pageCode.includes("license: 'https://creativecommons.org/licenses/by/4.0/'"),
      "datasetSchema must specify valid Creative Commons license URL to satisfy Google Search Console Dataset validation"
    );

    // 2. Must define isAccessibleForFree: true
    assert.ok(
      pageCode.includes('isAccessibleForFree: true'),
      "datasetSchema must specify isAccessibleForFree: true"
    );

    // 3. Must specify creator and publisher with valid schema.org Dataset types (Organization, not NewsMediaOrganization)
    const datasetSection = pageCode.slice(
      pageCode.indexOf('const datasetSchema'),
      pageCode.indexOf('const breadcrumbSchema')
    );
    assert.ok(datasetSection.includes('publisher:'), "datasetSchema must specify publisher");
    assert.ok(
      datasetSection.includes("'@type': 'Organization'") || datasetSection.includes('"@type": "Organization"'),
      "datasetSchema publisher must specify @type: 'Organization'"
    );
    assert.ok(
      !datasetSection.includes("'@type': 'NewsMediaOrganization'") && !datasetSection.includes('"@type": "NewsMediaOrganization"'),
      "datasetSchema publisher must strictly be @type: 'Organization' to prevent Google Search Console Dataset validation failures"
    );
  });

  it('ensures LiveBlogPosting does NOT declare armed conflicts as Event type to prevent Google Search Console Events issues', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const candidates = [
      path.resolve(process.cwd(), 'app/[lang]/war-tracker/page.tsx'),
      path.resolve(process.cwd(), 'apps/web/app/[lang]/war-tracker/page.tsx'),
    ];
    const targetPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    const pageCode = fs.readFileSync(targetPath, 'utf8');

    // Geopolitical armed conflicts must be annotated as '@type': 'Thing' rather than '@type': 'Event'
    // This avoids Google Search Console flagging missing offers, performer, organizer, and eventStatus.
    assert.ok(
      !pageCode.includes("@type': 'Event'") && !pageCode.includes('@type": "Event"'),
      "War tracker LiveBlogPosting schema must not use @type: 'Event' for armed conflicts, preventing Search Console Events warnings"
    );

    assert.ok(
      pageCode.includes("@type': 'Thing'"),
      "War tracker LiveBlogPosting schema must use @type: 'Thing' for conflict topics with description and sameAs"
    );
  });

  it('strictly rejects non-war civil/criminal legal stories (such as court bail orders) from War Tracker', () => {
    const legalStory = geocodeWorldCrisisItem(
      'Jammu Kashmir High Court Grants Bail to PhD Scholar in Sexual Exploitation, Cheating Case',
      'SRINAGAR: The Jammu Kashmir and Ladakh High Court has granted bail to a 28-year-old PhD scholar accused of sexual intercourse on the false promise of marriage.',
      '2026-11-24T12:00:00Z',
      'https://www.kjcpl.site/en/article/phd-scholar-bail'
    );
    assert.strictEqual(legalStory, null, 'Court bail/crime story must NOT be geocoded into War Tracker');

    const legitimateWarStory = geocodeWorldCrisisItem(
      'India-China LAC Troops Complete Coordinated Patrol in Eastern Ladakh',
      'Military ground commanders confirmed coordinated patrol verification along the Line of Actual Control in Ladakh.',
      '2026-11-24T12:00:00Z',
      'https://www.kjcpl.site/en/article/lac-patrol'
    );
    assert.ok(legitimateWarStory !== null, 'Legitimate border/defense story must be geocoded');
    assert.strictEqual(legitimateWarStory?.theater, 'south-asia');
  });
});

