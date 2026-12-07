import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyNewsGeographicalScope,
  classifyLocalSubCategory,
  formatPrimaryCategoryOptions,
} from '../lib/taxonomy-options';

describe('3-Tier Geographic Scope Classifier (Local vs National vs International)', () => {
  it('correctly classifies J&K districts as Local News', () => {
    // Srinagar
    const r1 = classifyNewsGeographicalScope('Traffic advisory issued for Dal Lake stretch in Srinagar');
    assert.equal(r1.scope, 'Local News');
    assert.equal(r1.category, 'Local News');
    assert.equal(r1.district, 'srinagar');
    assert.equal(r1.dateline, 'SRINAGAR —');

    // Jammu
    const r2 = classifyNewsGeographicalScope('Jammu administration reviews winter preparation in city');
    assert.equal(r2.scope, 'Local News');
    assert.equal(r2.category, 'Local News');
    assert.equal(r2.district, 'jammu');
    assert.equal(r2.dateline, 'JAMMU —');

    // Doda
    const r3 = classifyNewsGeographicalScope('New bridge commissioned in Doda district');
    assert.equal(r3.scope, 'Local News');
    assert.equal(r3.district, 'doda');
    assert.equal(r3.dateline, 'DODA —');

    // Kishtwar
    const r4 = classifyNewsGeographicalScope('Power project inspection underway in Kishtwar');
    assert.equal(r4.scope, 'Local News');
    assert.equal(r4.district, 'kishtwar');
    assert.equal(r4.dateline, 'KISHTWAR —');

    // Bhaderwah / Bhadwerah
    const r5 = classifyNewsGeographicalScope('Heavy snowfall recorded across Bhaderwah valley');
    assert.equal(r5.scope, 'Local News');
    assert.equal(r5.district, 'doda');
    assert.equal(r5.dateline, 'BHADERWAH —');

    const r5b = classifyNewsGeographicalScope('Road clearance starts in bhadwerah town');
    assert.equal(r5b.scope, 'Local News');
    assert.equal(r5b.district, 'doda');

    // Broad J&K
    const r6 = classifyNewsGeographicalScope('Jammu and Kashmir government announces holiday');
    assert.equal(r6.scope, 'Local News');
    assert.equal(r6.category, 'Local News');
  });

  it('routes Day-1 J&K stories (including civic issues) to Local News and Ladakh to Leh News', () => {
    const r = classifyNewsGeographicalScope('Villagers protest severe water supply disruption in Doda');
    assert.equal(r.scope, 'Local News');
    assert.equal(r.category, 'Local News');
    assert.equal(r.district, 'doda');

    const lehStory = classifyNewsGeographicalScope('New winter air connectivity announced for Leh and Kargil');
    assert.equal(lehStory.scope, 'Local News');
    assert.equal(lehStory.category, 'Leh News');
    assert.equal(lehStory.district, 'leh');

    const primary = formatPrimaryCategoryOptions().map((c) => c.value);
    assert.deepEqual(primary, ['Local News', 'Leh News', 'National', 'International']);
  });

  it('classifies expired Day-2 Local News into the 9 editorial sub-categories', () => {
    assert.equal(classifyLocalSubCategory('Villagers protest severe water supply disruption in Doda'), 'Problems');
    assert.equal(classifyLocalSubCategory('Cabinet approves new governance policy in Assembly'), 'Politics');
    assert.equal(classifyLocalSubCategory('Kashmir apple horticulture trade sees record budget boost'), 'Economy');
    assert.equal(classifyLocalSubCategory('Traditional Sufi music and heritage festival begins in Srinagar'), 'Culture');
    assert.equal(classifyLocalSubCategory('JKBOSE announces Class 12 exam schedule for schools'), 'Education');
    assert.equal(classifyLocalSubCategory('ACB raids office in vigilance corruption probe'), 'Investigation');
    assert.equal(classifyLocalSubCategory('Editorial analysis: perspective on regional connectivity'), 'Opinion');
    assert.equal(classifyLocalSubCategory('New AI and digital 5G research hub inaugurated'), 'Science & Technology');
    assert.equal(classifyLocalSubCategory('District administration holds weekly review meeting'), 'General');
  });

  it('correctly classifies Indian news outside J&K as National News', () => {
    const r1 = classifyNewsGeographicalScope('Parliament winter session begins in New Delhi');
    assert.equal(r1.scope, 'National');
    assert.equal(r1.category, 'National');
    assert.equal(r1.district, null);
    assert.equal(r1.dateline, 'NEW DELHI —');

    const r2 = classifyNewsGeographicalScope('Supreme Court hears petition on electoral reforms');
    assert.equal(r2.scope, 'National');
    assert.equal(r2.category, 'National');

    const r3 = classifyNewsGeographicalScope('Tamil Nadu unveils new renewable energy policy');
    assert.equal(r3.scope, 'National');
    assert.equal(r3.category, 'National');

    // Goa / IFFI story from regional Chenab Valley wire feed must NEVER be tagged as Doda/J&K
    const rGoa = classifyNewsGeographicalScope(
      'Major Boost for Inclusive Cinema: Cinedubs Partners with IFFI Goa 2026',
      'CHENAB VALLEY — The International Film Festival of India (IFFI) 2026 in Goa is set to significantly enhance its accessibility features, announcing a strategic partnership with the Cinedubs mobile application.',
      'Chenab Valley Ground & Social Wire',
      'Local News'
    );
    assert.equal(rGoa.scope, 'National');
    assert.equal(rGoa.category, 'National');
    assert.equal(rGoa.district, null, 'Must have district null (never Doda)');
    assert.equal(rGoa.dateline, 'PANAJI —');

    // Rahul Gandhi / Israel story from regional Chenab Valley wire feed must NEVER be tagged as Doda/J&K
    const rRahul = classifyNewsGeographicalScope(
      "Rahul Gandhi's Israel Stance Ignites Opposition Rift, Draws Sharp Rebuke from Allies",
      "CHENAB VALLEY — Opposition leader Rahul Gandhi's mid-November remarks on India's relationship with Israel have sparked a significant political controversy, drawing sharp criticism from within his own alliance.",
      'The Chenab Times',
      'Local News'
    );
    assert.equal(rRahul.scope, 'National');
    assert.equal(rRahul.category, 'National');
    assert.equal(rRahul.district, null, 'Must have district null (never Doda)');
    assert.equal(rRahul.dateline, 'NEW DELHI —');
  });

  it('correctly classifies news outside India as International News', () => {
    const r1 = classifyNewsGeographicalScope('What strike on Russian ship in Libya says about spread of Ukraine war');
    assert.equal(r1.scope, 'International');
    assert.equal(r1.category, 'International');
    assert.equal(r1.district, null);
    assert.equal(r1.dateline, 'GLOBAL DESK —');

    const r2 = classifyNewsGeographicalScope('Ceasefire negotiations continue in Gaza and Lebanon');
    assert.equal(r2.scope, 'International');
    assert.equal(r2.category, 'International');

    const r3 = classifyNewsGeographicalScope('US presidential administration announces new trade tariffs');
    assert.equal(r3.scope, 'International');
    assert.equal(r3.category, 'International');
  });
});
