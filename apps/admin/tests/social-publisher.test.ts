import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicImageUrl, DEFAULT_INSTAGRAM_HASHTAGS } from '../lib/social/instagram';
import { getThematicCatalog, selectThematicSocialImage } from '../lib/social/thematic-images';
import { DEFAULT_FACEBOOK_HASHTAGS, testFacebookConnection } from '../lib/social/facebook';
import {
  DEFAULT_NATIONAL_HASHTAGS,
  DEFAULT_INTERNATIONAL_HASHTAGS,
  resolveScopeHashtags,
  getOfficialSiteUrl,
  OFFICIAL_SITE_URL,
  OFFICIAL_SITE_DOMAIN,
} from '../lib/social/constants';
import { resolveEditorialScopeAndDateline } from '../lib/social/dateline-helper';
import {
  detectNewsCardTemplate,
  formatSocialStoryContent,
  renderSocialCardElement,
  generateSocialCardResponse,
  formatDateline,
} from '../lib/social/card-generator';

describe('Social Media Publishing & Distribution', () => {
  it('resolves relative image URLs to live public site domain', () => {
    const relativeUrl = '/uploads/news/chenab-bridge-1.jpg';
    const resolved = resolvePublicImageUrl(relativeUrl);
    assert.match(resolved, /^https:\/\/.*\/uploads\/news\/chenab-bridge-1\.jpg$/);
    assert.ok(!resolved.includes('localhost'), 'Should not contain localhost');
  });

  it('maps localhost URLs to live domain or fallback so Meta can fetch image', () => {
    const localhostUrl = 'http://localhost:3001/images/doda-cloudburst.jpg';
    const resolved = resolvePublicImageUrl(localhostUrl);
    assert.match(resolved, /^https:\/\//);
    assert.ok(!resolved.includes('localhost'), 'Should have stripped localhost');
  });

  it('guarantees only kjcpl.site official domain is used and blocks vercel.app or temp links', () => {
    // Normal resolution
    assert.equal(getOfficialSiteUrl(), 'https://www.kjcpl.site');
    assert.equal(OFFICIAL_SITE_DOMAIN, 'kjcpl.site');

    // Even if NEXT_PUBLIC_SITE_URL was set to vercel.app or localhost in env, it MUST reject it
    const origEnv = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = 'https://jk-mda.vercel.app';
      assert.equal(getOfficialSiteUrl(), 'https://www.kjcpl.site', 'Must filter out vercel.app domain');

      process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
      assert.equal(getOfficialSiteUrl(), 'https://www.kjcpl.site', 'Must filter out localhost');
    } finally {
      process.env.NEXT_PUBLIC_SITE_URL = origEnv;
    }
  });

  it('provides verified fallback image for missing or blank URLs', () => {
    const fallback = resolvePublicImageUrl(null);
    assert.match(fallback, /^https:\/\/images\.unsplash\.com\//);
  });

  it('selects unique, thematic editorial images based on article context and does not repeat typewriter', () => {
    const medicalPhoto = resolvePublicImageUrl(null, {
      title: "J&K Resident Doctors' Stipend Protest Intensifies at GMC",
      category: 'Healthcare',
      district: 'Srinagar',
      id: 'art-doctors-1',
    });
    assert.ok(!medicalPhoto.includes('photo-1585829365295'), 'Should not use typewriter photo');
    assert.ok(
      medicalPhoto.includes('/images/healthcare/') || medicalPhoto.startsWith('https://images.unsplash.com/'),
      'Medical photo must be a curated local healthcare image or Unsplash photo'
    );

    const militancyPhoto = resolvePublicImageUrl(null, {
      title: '30 Reasi Individuals Exfiltrated, Trained to Revive J&K Militancy',
      category: 'Security',
      district: 'Reasi',
      id: 'art-reasi-1',
    });
    assert.ok(!militancyPhoto.includes('photo-1585829365295'), 'Should not use typewriter photo');
    assert.notEqual(medicalPhoto, militancyPhoto, 'Different topics must have different photos');

    const cabinetPhoto = resolvePublicImageUrl(null, {
      title: 'National Report: Union Cabinet Greenlights Rs 1,491 Crore Plan',
      category: 'National',
      id: 'art-cabinet-1',
    });
    assert.notEqual(cabinetPhoto, medicalPhoto, 'Cabinet story must differ from medical');
    assert.notEqual(cabinetPhoto, militancyPhoto, 'Cabinet story must differ from militancy');
  });

  it('accurately resolves domain-specific thematic images for Crime, Health, Environment, Government, Fatalities, and Accidents', () => {
    // 1. Crime & Police: Police patrol lights or checkpoint perimeter
    const crimePhoto = resolvePublicImageUrl(null, {
      title: 'Police Arrests 3 Kingpins in Massive Narcotics Smuggling Raid, Arms Seized',
      category: 'Crime',
      district: 'Baramulla',
      id: 'art-crime-1',
    });
    assert.ok(
      crimePhoto.includes('/images/crime/') ||
      crimePhoto.includes('photo-1563245372') ||
      crimePhoto.includes('photo-1573068111') ||
      crimePhoto.includes('photo-1497633762') ||
      crimePhoto.includes('photo-1676181739') ||
      crimePhoto.includes('photo-1579783900882') ||
      crimePhoto.includes('photo-1508614589041') ||
      crimePhoto.includes('photo-1589829545856'),
      'Crime story must pick crime/police/law enforcement pool'
    );

    // 2. Fatalities & Mourning: Dignified vigil candle, silent misty mountain pines
    const demisePhoto = resolvePublicImageUrl(null, {
      title: 'Tourist Passes Away on Dal Lake Houseboat, Valley Mourns Sudden Demise',
      category: 'Local News',
      district: 'Srinagar',
      id: 'art-demise-1',
    });
    assert.ok(
      demisePhoto.includes('photo-1603574670812') ||
      demisePhoto.includes('photo-1516431883659') ||
      demisePhoto.includes('photo-1518495973542') ||
      demisePhoto.includes('photo-1464822759023') ||
      demisePhoto.includes('photo-1448375240586'),
      'Demise and mourning story must pick solemn fatalities/mourning pool'
    );

    // 3. Accidents & Collisions: User-provided authentic accident photos
    const accidentPhoto = resolvePublicImageUrl(null, {
      title: 'Tragic Road Accident: Overturned Vehicle on Mountain Curve Leaves Passengers Injured',
      category: 'Transit',
      district: 'Ramban',
      id: 'art-accident-1',
    });
    assert.ok(
      accidentPhoto.includes('accident/accident-') ||
      accidentPhoto.includes('accident-1') ||
      accidentPhoto.includes('accident-2') ||
      accidentPhoto.includes('accident-3') ||
      accidentPhoto.includes('accident-4') ||
      accidentPhoto.includes('accident-5'),
      'Accident story must pick user-provided authentic accident imagery'
    );

    // 3b. Fire Emergencies: Gutted building, blaze, cylinder blast
    const firePhoto = resolvePublicImageUrl(null, {
      title: 'Devastating Fire Gutted Multi-Story Commercial Complex in Main Market Following Cylinder Blast',
      category: 'Local News',
      district: 'Srinagar',
      id: 'art-fire-1',
    });
    assert.ok(
      firePhoto.includes('fire/fire-') ||
      firePhoto.includes('fire-1') ||
      firePhoto.includes('fire-2') ||
      firePhoto.includes('fire-3') ||
      firePhoto.includes('fire-4') ||
      firePhoto.includes('fire-5') ||
      firePhoto.includes('fire-6'),
      'Fire story must pick user-provided authentic fire incident imagery'
    );

    // 3c. War, Defense & Line of Control: Frontier conflict, missile defense, army operations
    const warPhoto = resolvePublicImageUrl(null, {
      title: 'Army Steps Up Surveillance Along Line of Control Following Cross-Border Ceasefire Violations and Artillery Shelling',
      category: 'Defense',
      district: 'Poonch',
      id: 'art-war-1',
    });
    assert.ok(
      warPhoto.includes('war/war-') ||
      warPhoto.includes('war-1') ||
      warPhoto.includes('war-2') ||
      warPhoto.includes('war-3') ||
      warPhoto.includes('war-4') ||
      warPhoto.includes('war-5') ||
      warPhoto.includes('war-6') ||
      warPhoto.includes('war-7') ||
      warPhoto.includes('war-8') ||
      warPhoto.includes('war-9'),
      'War and defense story must pick user-provided authentic military imagery'
    );

    // 4. Government & Administration: Secretariat pillars, administrative conference desk
    const govtPhoto = resolvePublicImageUrl(null, {
      title: 'Civil Secretariat Issues Comprehensive Administrative Notification to All Deputy Commissioners',
      category: 'Governance',
      district: 'Srinagar',
      id: 'art-govt-1',
    });
    assert.ok(
      govtPhoto.includes('photo-1555848962') ||
      govtPhoto.includes('photo-1486406146926') ||
      govtPhoto.includes('photo-1497366216548') ||
      govtPhoto.includes('photo-1517048676732') ||
      govtPhoto.includes('photo-1526304640581'),
      'Government circular/order story must pick government administration pool'
    );

    // 5. Environment & Ecology: Natural river basin, forest canopy, wetland reserve
    const envPhoto = resolvePublicImageUrl(null, {
      title: 'Tribunal Mandates Inspection of Pampore Dump Amid Pollution and Environmental Neglect Claims',
      category: 'Environment',
      district: 'Pulwama',
      id: 'art-env-1',
    });
    assert.ok(
      envPhoto.includes('/images/environment/') ||
      envPhoto.includes('photo-1506744038136') ||
      envPhoto.includes('photo-1473448912268') ||
      envPhoto.includes('photo-1598091383021') ||
      envPhoto.includes('photo-1589829545856'),
      'Environment & dump inspection story must pick environmental ecology pool'
    );

    // 6. Healthcare & Medical: Modern hospital corridor, stethoscope, lab research
    const healthPhoto = resolvePublicImageUrl(null, {
      title: 'SKIMS Medical Staff and Doctors Roll Out New Specialized Healthcare Treatment Protocol',
      category: 'Health',
      district: 'Srinagar',
      id: 'art-health-1',
    });
    assert.ok(
      healthPhoto.includes('/images/healthcare/') ||
      healthPhoto.includes('photo-1519494026892') ||
      healthPhoto.includes('photo-1576091160399') ||
      healthPhoto.includes('photo-1538108149393') ||
      healthPhoto.includes('photo-1582719478250'),
      'Health & hospital story must pick healthcare pool'
    );

    // 7. War, Defense & Frontline Conflict (already verified in 3c above)

    // 8. Diplomatic Talks & Peace Summits: Formal negotiation round table, summit microphones
    const talksPhoto = resolvePublicImageUrl(null, {
      title: 'High-Level Bilateral Talks and Peace Summit Delegation Concludes Comprehensive Accord in Geneva',
      category: 'International',
      id: 'art-talks-1',
    });
    assert.ok(
      talksPhoto.includes('/images/diplomacy/') ||
      talksPhoto.includes('photo-1517048676732') ||
      talksPhoto.includes('photo-1497366216548') ||
      talksPhoto.includes('photo-1555848962') ||
      talksPhoto.includes('photo-1526304640581') ||
      talksPhoto.includes('photo-1486406146926'),
      'Diplomatic peace talks and summit story must pick talks/diplomacy pool'
    );

    // 9b. Ladakh & Leh District Scenery: Must resolve to authentic Ladakh imagery
    const ladakhPhoto = resolvePublicImageUrl(null, {
      title: 'Heritage Preservation and Youth Cultural Centers Inaugurated Across Leh and Zanskar',
      category: 'Regional',
      district: 'Leh',
      id: 'art-ladakh-1',
    });
    assert.ok(
      ladakhPhoto.includes('ladakh/ladakh-') ||
      ladakhPhoto.includes('ladakh-1') ||
      ladakhPhoto.includes('ladakh-2') ||
      ladakhPhoto.includes('ladakh-3') ||
      ladakhPhoto.includes('ladakh-4') ||
      ladakhPhoto.includes('ladakh-5') ||
      ladakhPhoto.includes('ladakh-6') ||
      ladakhPhoto.includes('ladakh-7') ||
      ladakhPhoto.includes('ladakh-8') ||
      ladakhPhoto.includes('ladakh-9'),
      'Ladakh and Leh story must pick authentic Ladakh district scenery'
    );
    // 9c. Doda & Chenab Valley District Scenery: Must resolve to authentic Doda / Bhaderwah imagery
    const dodaPhoto = resolvePublicImageUrl(null, {
      title: 'Community Assembly and Cultural Heritage Festivities Organized Across Bhaderwah and Gandoh',
      category: 'Regional',
      district: 'Doda',
      id: 'art-doda-1',
    });
    assert.ok(
      dodaPhoto.includes('doda/doda-') ||
      dodaPhoto.includes('doda-1') ||
      dodaPhoto.includes('doda-2') ||
      dodaPhoto.includes('doda-3') ||
      dodaPhoto.includes('doda-4') ||
      dodaPhoto.includes('doda-5') ||
      dodaPhoto.includes('doda-6') ||
      dodaPhoto.includes('doda-7') ||
      dodaPhoto.includes('doda-8') ||
      dodaPhoto.includes('doda-9') ||
      dodaPhoto.includes('doda-10') ||
      dodaPhoto.includes('doda-11') ||
      dodaPhoto.includes('doda-12') ||
      dodaPhoto.includes('doda-13') ||
      dodaPhoto.includes('doda-14') ||
      dodaPhoto.includes('doda-15'),
      'Doda and Chenab Valley story must pick authentic Doda district scenery'
    );

    const jkLocalPhoto = resolvePublicImageUrl(null, {
      title: 'Civil Society Across Jammu and Kashmir Welcomes Public Cultural Initiative',
      category: 'Local News',
      id: 'art-jk-local-1',
    });
    assert.ok(
      jkLocalPhoto.includes('photo-1595815771614') ||
      jkLocalPhoto.includes('photo-1598091383021') ||
      jkLocalPhoto.includes('doda/doda-') ||
      jkLocalPhoto.includes('doda-1') ||
      jkLocalPhoto.includes('doda-2') ||
      jkLocalPhoto.includes('jammu/jammu-') ||
      jkLocalPhoto.includes('jammu-') ||
      jkLocalPhoto.includes('kishtwar/kishtwar-') ||
      jkLocalPhoto.includes('kishtwar-') ||
      jkLocalPhoto.includes('photo-1506744038136') ||
      jkLocalPhoto.includes('photo-1544735716') ||
      jkLocalPhoto.includes('photo-1596176530529') ||
      jkLocalPhoto.includes('photo-1582510003544') ||
      jkLocalPhoto.includes('photo-1500382017468') ||
      jkLocalPhoto.includes('photo-1464822759023') ||
      jkLocalPhoto.includes('photo-1560493676') ||
      jkLocalPhoto.includes('photo-1516431883659') ||
      jkLocalPhoto.includes('photo-1502877338535') ||
      jkLocalPhoto.includes('photo-1491002052546'),
      'Jammu & Kashmir news story must strictly pick inside J&K authentic scenery'
    );

    // 10. Title-First Accident Priority: Any title mentioning "accident" strictly picks from the uploaded accident photos
    const accidentTitleSample = resolvePublicImageUrl(null, {
      title: 'Two die in road accident on Mysuru-Bengaluru highway',
      category: 'National',
      id: 'art-accident-title-check',
    });
    assert.ok(
      accidentTitleSample.includes('accident/accident-'),
      'Any title mentioning "accident" must strictly resolve to one of the user-provided accident photos'
    );
  });

  it('provides full thematic catalog and prioritizes custom admin overrides', () => {
    // 1. Default catalog contains all topics and districts
    const defaultCatalog = getThematicCatalog();
    assert.ok(defaultCatalog.length >= 23, 'Must have at least 23 categories (18 topics + 5 combined districts)');
    const accidentCat = defaultCatalog.find((c: any) => c.id === 'accidents_collisions');
    assert.ok(accidentCat, 'Must contain accidents_collisions');
    assert.ok(accidentCat.images.length > 0);

    // 2. Custom override is reflected in catalog
    const customPhoto = { url: 'https://images.unsplash.com/custom-police-car.jpg', label: 'Custom Patrol' };
    const overriddenCatalog = getThematicCatalog({
      topics: {
        crime_police: [customPhoto],
      },
    });
    const overriddenCrime = overriddenCatalog.find((c: any) => c.id === 'crime_police');
    assert.ok(overriddenCrime, 'overriddenCrime must be defined');
    assert.equal(overriddenCrime.images.length, 1);
    assert.equal(overriddenCrime.images[0].url, customPhoto.url);

    // 3. selectThematicSocialImage respects custom overrides
    const selected = selectThematicSocialImage({
      title: 'Police Arrests Gang in Major Breakthrough',
      category: 'Crime',
      id: 'test-crime-override',
      customOverrides: {
        topics: {
          crime_police: [customPhoto],
        },
      },
    });
    assert.equal(selected, customPhoto.url, 'Must use custom admin image override');
  });

  it('validates default regional hashtags contain key J&K focus areas', () => {
    assert.ok(DEFAULT_INSTAGRAM_HASHTAGS.includes('#ChenabValley'));
    assert.ok(DEFAULT_INSTAGRAM_HASHTAGS.includes('#PirPanjal'));
    assert.ok(DEFAULT_FACEBOOK_HASHTAGS.includes('#ChenabValley'));
    assert.ok(DEFAULT_FACEBOOK_HASHTAGS.includes('#PirPanjal'));
  });

  it('correctly resolves scope-aware datelines and hashtags without Chenab Valley for National/International', () => {
    // 1. International story (Rahul Gandhi Israel controversy) - MUST NOT say Chenab Valley or Kashmir!
    const intl = resolveEditorialScopeAndDateline({
      title: "International Report: Rahul Gandhi's Israel Stance Ignites Opposition Rift, Draws Sharp Rebuke from Allies",
      category: 'International',
      district: 'Chenab Valley', // even if erroneously present in db!
      content: "Opposition leader Rahul Gandhi's mid-November remarks on India's relationship with Israel...",
    });
    assert.equal(intl.scope, 'International');
    assert.ok(!intl.dateline.includes('CHENAB VALLEY'), 'Dateline must not say Chenab Valley');
    assert.ok(!intl.dateline.includes('KASHMIR'), 'Dateline must not say Kashmir');
    assert.ok(intl.dateline.includes('JERUSALEM') || intl.dateline.includes('GLOBAL WIRE'), 'Must use logical international dateline');
    assert.equal(intl.cardTagline, 'GLOBAL NEWS WIRE');
    assert.ok(!intl.hashtags.includes('#ChenabValley'), 'Hashtags must not include Chenab Valley');
    assert.ok(intl.hashtags.includes('#WorldNews') || intl.hashtags.includes('#International'));

    // 2. National story (Union Cabinet) - MUST NOT say Chenab Valley or Kashmir!
    const nat = resolveEditorialScopeAndDateline({
      title: 'National Report: Union Cabinet Greenlights Rs 1,491 Crore Plan to Revitalize India Post Infrastructure',
      category: 'National',
      district: 'Chenab Valley', // even if erroneously present in db!
      content: 'The Union Cabinet chaired by Prime Minister Narendra Modi approved a comprehensive plan...',
    });
    assert.equal(nat.scope, 'National');
    assert.ok(!nat.dateline.includes('CHENAB VALLEY'), 'National story must not say Chenab Valley');
    assert.ok(!nat.dateline.includes('KASHMIR'), 'National story must not say Kashmir');
    assert.ok(nat.dateline.includes('NEW DELHI'), 'National story must use New Delhi dateline');
    assert.equal(nat.cardTagline, 'NATIONAL NEWS WIRE');
    assert.ok(!nat.hashtags.includes('#ChenabValley'), 'National story hashtags must not include Chenab Valley');
    assert.ok(nat.hashtags.includes('#NationalNews') || nat.hashtags.includes('#India'));

    // 3. Local J&K story (Doda Cloudburst / Srinagar Civic) - MUST preserve local district
    const local = resolveEditorialScopeAndDateline({
      title: 'Cloudburst Strikes Doda Higher Reaches, Flash Flood Warning Issued',
      category: 'Local News',
      district: 'Doda',
      content: 'Local authorities in Doda district have mobilized SDRF personnel...',
    });
    assert.equal(local.scope, 'Local');
    assert.ok(local.dateline.includes('DODA'), 'Local story must keep Doda dateline');
    assert.equal(local.cardDistrict, 'DODA');
    assert.equal(local.cardTagline, 'JAMMU & KASHMIR BROADSHEET');
    assert.ok(local.hashtags.includes('#ChenabValley'), 'Local story includes Chenab Valley hashtag');

    // 4. Headline-detected District (Null district in DB, but Title explicitly names Doda road)
    const dodaRoad = resolveEditorialScopeAndDateline({
      title: "Doda's Isolation Shattered: Sheikh Mehboob Iqbal Inaugurates Lifeline Road to Remote Laddu Kansar, Ending Decades of Waiting",
      category: 'Local News',
      district: null, // was null in database!
      content: 'Local residents and leaders in Doda celebrated the inauguration of the long-awaited road...',
    });
    assert.equal(dodaRoad.scope, 'Local');
    assert.equal(dodaRoad.cardDistrict, 'DODA', 'Must detect DODA from title, not default to KASHMIR');
    assert.ok(dodaRoad.dateline.includes('DODA'), 'Must carry DODA dateline');
    assert.ok(!dodaRoad.dateline.includes('KASHMIR'), 'Must never label Doda as KASHMIR');

    // 5. State Administration story (JKAS Accounts Officers reshuffle)
    const stateAdmin = resolveEditorialScopeAndDateline({
      title: 'J&K Finance Department Initiates Major Reshuffle, Transfers 29 JKAS Accounts Officers',
      category: 'Local News',
      district: null,
      content: 'The government ordered the immediate transfer and posting of 29 JKAS accounts officers...',
    });
    assert.equal(stateAdmin.scope, 'Local');
    assert.equal(stateAdmin.cardDistrict, 'JAMMU & KASHMIR');
    assert.ok(stateAdmin.dateline.includes('STATE DESK') || stateAdmin.dateline.includes('SRINAGAR / JAMMU'));
  });

  it('guarantees authentic district imagery and eliminates foreign skyscrapers and coastal roads', () => {
    // 1. Doda road inauguration must pick authentic Doda landscape/bridge, NEVER coastal ocean road
    const dodaImg = resolvePublicImageUrl(null, {
      title: "Doda's Isolation Shattered: Sheikh Mehboob Iqbal Inaugurates Lifeline Road to Remote Laddu Kansar, Ending Decades of Waiting",
      category: 'Local News',
      district: null,
      id: 'doda-road-real-world',
    });
    assert.ok(dodaImg.includes('doda/doda-') || dodaImg.includes('doda-'), 'Must pick authentic Doda imagery');
    assert.ok(!dodaImg.includes('photo-1509316975850'), 'Must never pick coastal sea road');

    // 2. Finance Department reshuffle must NEVER pick American skyscraper
    const financeImg = resolvePublicImageUrl(null, {
      title: 'J&K Finance Department Initiates Major Reshuffle, Transfers 29 JKAS Accounts Officers',
      category: 'Local News',
      id: 'finance-reshuffle-real-world',
    });
    assert.ok(!financeImg.includes('photo-1486406146926'), 'Must never pick American skyscrapers');
  });

  it('strips legacy leading datelines from social story bodies', () => {
    const rawContent = 'CHENAB VALLEY — Opposition leader Rahul Gandhi mid-November remarks on India-Israel ties sparked controversy.';
    const formatted = formatSocialStoryContent(rawContent, null, 500, true);
    assert.ok(!formatted.startsWith('CHENAB VALLEY —'), 'Leading dateline must be stripped');
    assert.ok(formatted.startsWith('Opposition leader Rahul Gandhi'), 'Story text must begin cleanly');

    const pinContent = '📍 SRINAGAR — High Court rejects plea in civic corruption probe.';
    const pinFormatted = formatSocialStoryContent(pinContent, null, 500, true);
    assert.ok(!pinFormatted.startsWith('📍 SRINAGAR —'), 'Leading pin dateline must be stripped');
    assert.ok(pinFormatted.startsWith('High Court rejects plea'), 'Story text must begin cleanly');
  });

  it('fails fast on empty Facebook credentials in test connection', async () => {
    const res = await testFacebookConnection('', '');
    assert.equal(res.success, false);
    assert.match(res.error || '', /required/i);
  });

  describe('Adaptive News Card Template Engine (Gen-Z & Broadsheet Styles)', () => {
    it('accurately identifies Warning/Advisory events from title & category', () => {
      assert.equal(
        detectNewsCardTemplate('High Avalanche Warning Issued for Higher Reaches of Gurez', 'Weather'),
        'warning'
      );
      assert.equal(
        detectNewsCardTemplate('Heavy Rain & Flash Flood Alert in Doda & Kishtwar', 'Disaster Management'),
        'warning'
      );
      assert.equal(
        detectNewsCardTemplate('Jammu-Srinagar National Highway Blocked Due to Shooting Stones', 'Transit'),
        'warning'
      );
    });

    it('accurately identifies Breaking news triggers', () => {
      assert.equal(
        detectNewsCardTemplate('Massive Fire Breaks Out in Batamaloo Commercial Complex', 'Breaking News'),
        'breaking'
      );
      assert.equal(
        detectNewsCardTemplate('4 Injured as Vehicle Plunges into Gorge in Ramban', 'Accident'),
        'breaking'
      );
    });

    it('accurately identifies Civic and Regional governance dispatches', () => {
      assert.equal(
        detectNewsCardTemplate('Kathua DC Bows at Dashmesh Nagar Gurpurab Congregation', 'Local News'),
        'civic'
      );
      assert.equal(
        detectNewsCardTemplate('J&K Resident Doctors Stipend Protest Intensifies at GMC', 'Civic Dispatch'),
        'civic'
      );
    });

    it('falls back to standard broadsheet for general reports', () => {
      assert.equal(
        detectNewsCardTemplate('Heritage Saffron Harvest Underway in Pampore Fields', 'Agriculture'),
        'standard'
      );
    });

    it('formats clean journalistic story body from rich HTML content', () => {
      const rawHtml = `
        <p>SRINAGAR — The administration on Wednesday issued a comprehensive circular.</p>
        <p>All emergency responders have been placed on <b>high alert</b> across the valley.<br />Helpline numbers have been activated.</p>
        <div>For more details contact district control rooms &amp; officials.</div>
      `;
      const cleaned = formatSocialStoryContent(rawHtml, null, 500);

      assert.ok(!cleaned.includes('<p>'));
      assert.ok(!cleaned.includes('<b>'));
      assert.ok(!cleaned.includes('&amp;'));
      assert.ok(cleaned.includes('SRINAGAR — The administration'));
      assert.ok(cleaned.includes('high alert'));
      assert.ok(cleaned.includes('& officials'));
    });

    it('formats broadsheet dateline with default or provided ISO date', () => {
      const dateline = formatDateline('2026-11-25T14:30:00Z');
      assert.match(dateline, /25\s+NOV\s+2026/i);

      const fallback = formatDateline(null);
      assert.ok(fallback.length > 5);
    });

    it('renders valid Satori React element tree for warning template with hazard indicator', () => {
      const element = renderSocialCardElement({
        title: 'High Avalanche Warning Issued for Higher Reaches of Gurez',
        category: 'Weather Alert',
        district: 'Bandipora',
        templateType: 'warning',
      });

      assert.ok(element);
      assert.equal(typeof element, 'object');
      assert.equal(element.type, 'div');
    });

    it('renders card with official logo and website link', () => {
      const element = renderSocialCardElement({
        title: 'Digital Highway Surveillance Project Launched in Ramban',
        category: 'Infrastructure',
        district: 'Ramban',
        websiteDomain: 'kjcpl.site',
      });

      assert.ok(element);
      const str = JSON.stringify(element);
      assert.ok(str.includes('kjcpl.site') || str.includes('KJCPL.SITE'), 'Card must contain official website link');
      assert.ok(str.includes('READ ON KJCPL.SITE') || str.includes('READ FULL STORY'), 'Card must contain prominent call to action');
      assert.ok(str.includes('logo-img') || str.includes('kjcpl-emblem') || str.includes('KJCPL NEWS'), 'Card must contain official emblem logo');
    });

    it('supports dynamic background color variations and random palettes', () => {
      const elementViolet = renderSocialCardElement({
        title: 'Special Report on Pahalgam Winter Tourism Rush',
        category: 'Culture',
        colorTheme: 'violet',
        imageUrl: '/test-image.jpg',
      });
      const elementEmerald = renderSocialCardElement({
        title: 'Special Report on Pahalgam Winter Tourism Rush',
        category: 'Culture',
        colorTheme: 'emerald',
      });
      const elementRandom = renderSocialCardElement({
        title: 'Special Report on Pahalgam Winter Tourism Rush',
        category: 'Culture',
        colorTheme: 'random',
      });

      assert.ok(elementViolet);
      assert.ok(elementEmerald);
      assert.ok(elementRandom);
      assert.notEqual(JSON.stringify(elementViolet), JSON.stringify(elementEmerald));
    });

    it('generates a valid ImageResponse with image/png content type', async () => {
      const response = await generateSocialCardResponse({
        title: 'Kathua DC Bows at Dashmesh Nagar Gurpurab Congregation',
        category: 'Local News',
        district: 'Kathua',
        templateType: 'civic',
      });

      assert.ok(response);
      assert.equal(response.headers.get('Content-Type'), 'image/png');
      assert.ok(response.headers.get('Cache-Control')?.includes('public'));
    });
  });

  describe('Social Broadcast De-duplication & Automated Deletion', () => {
    it('fails fast on empty post ID when calling deleteFacebookPost', async () => {
      const { deleteFacebookPost } = await import('../lib/social/facebook');
      const fakeSupabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } as any;
      const res = await deleteFacebookPost(fakeSupabase, '');
      assert.equal(res.success, false);
      assert.match(res.error || '', /required/i);
    });

    it('fails fast on empty media ID when calling deleteInstagramPost', async () => {
      const { deleteInstagramPost } = await import('../lib/social/instagram');
      const fakeSupabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } as any;
      const res = await deleteInstagramPost(fakeSupabase, '');
      assert.equal(res.success, false);
      assert.match(res.error || '', /required/i);
    });

    it('accurately identifies already-broadcasted articles to prevent duplicate posts', async () => {
      const { isAlreadyBroadcasted, recordSocialBroadcast, removeSocialBroadcast } = await import('../lib/social/registry');
      
      const mockStorage: Record<string, any> = {
        'art-dup-1': {
          facebook: { live: true, postId: 'fb-post-123', publishedAt: new Date().toISOString() },
        },
      };

      const mockSupabase = {
        from: (table: string) => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { value: mockStorage } }),
            }),
            in: () => ({
              order: () => ({
                limit: async () => ({ data: [] }),
              }),
            }),
          }),
          upsert: async ({ value }: any) => {
            Object.assign(mockStorage, value);
            return { error: null };
          },
        }),
      } as any;

      const isLiveFb = await isAlreadyBroadcasted(mockSupabase, 'art-dup-1', 'facebook');
      const isLiveIg = await isAlreadyBroadcasted(mockSupabase, 'art-dup-1', 'instagram');

      assert.equal(isLiveFb, true, 'Article 1 should be recognized as live on Facebook');
      assert.equal(isLiveIg, false, 'Article 1 should not be live on Instagram');

      // Test removal on inactivate
      await removeSocialBroadcast(mockSupabase, { articleId: 'art-dup-1', platform: 'facebook' });
      const afterRemoval = await isAlreadyBroadcasted(mockSupabase, 'art-dup-1', 'facebook');
      assert.equal(afterRemoval, false, 'Article 1 should be inactive after removal');
    });

    it('allows re-publishing to Facebook after an article has been unpublished', async () => {
      const { postArticleToFacebook } = await import('../lib/social/facebook');

      const mockRegistry: Record<string, any> = {
        'art-repub-1': {
          facebook: { live: false, postId: 'fb-old-1', unpublishedAt: new Date().toISOString() },
        },
      };
      const mockAuditLogs: any[] = [
        {
          action: 'social.facebook.unbroadcasted',
          target_id: 'art-repub-1',
          reason: 'Article "Chief Secretary Reviews Major Road and Flyover" removed from Facebook',
          details: null,
        },
        {
          action: 'social.facebook.published',
          target_id: 'art-repub-1',
          reason: 'Article "Chief Secretary Reviews Major Road and Flyover" published to Facebook Page (Post ID: fb-old-1)',
          details: null,
        },
      ];

      const mockSupabase = {
        from: (table: string) => ({
          select: () => ({
            eq: (_col: string, key: string) => ({
              maybeSingle: async () => ({
                data: table === 'site_settings' && key === 'social_broadcast_registry' ? { value: mockRegistry } : null,
              }),
            }),
            in: () => ({
              order: () => ({
                limit: async () => ({ data: mockAuditLogs }),
              }),
            }),
          }),
        }),
      } as any;

      const originalFetch = globalThis.fetch;
      let graphPublishCalls = 0;
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('fields=access_token')) {
          return new Response(JSON.stringify({ access_token: 'page-tok-1' }), { status: 200 });
        }
        if (url.includes('/photos')) {
          graphPublishCalls += 1;
          return new Response(JSON.stringify({ id: 'photo_999', post_id: 'page_new_post_999' }), { status: 200 });
        }
        if (url.includes('/feed')) {
          graphPublishCalls += 1;
          return new Response(JSON.stringify({ id: 'page_new_post_999' }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as typeof fetch;

      try {
        const res = await postArticleToFacebook(
          mockSupabase,
          {
            id: 'art-repub-1',
            title: 'Chief Secretary Reviews Major Road and Flyover Expansion Plans',
            slug: 'chief-secretary-reviews-major-road',
          },
          { page_id: '1425986433936931', access_token: 'user-tok-1' }
        );

        assert.equal(res.success, true);
        assert.notEqual(res.skipped, true, 'Re-publishing after unpublish must not be skipped as duplicate');
        assert.equal(res.postId, 'page_new_post_999');
        assert.equal(graphPublishCalls, 1, 'Facebook Graph API /feed endpoint should be called');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('calculates scaled image dimensions and formats KB sizes cleanly for web performance', async () => {
      const { calculateScaledDimensions, formatKilobytes } = await import('../lib/social/image-optimizer');

      const largeLandscape = calculateScaledDimensions(4000, 3000, 1200);
      assert.deepEqual(largeLandscape, { width: 1200, height: 900, resized: true });

      const largePortrait = calculateScaledDimensions(2400, 3600, 1200);
      assert.deepEqual(largePortrait, { width: 800, height: 1200, resized: true });

      const alreadySmall = calculateScaledDimensions(1080, 1080, 1200);
      assert.deepEqual(alreadySmall, { width: 1080, height: 1080, resized: false });

      assert.equal(formatKilobytes(150 * 1024), '150 KB');
      assert.equal(formatKilobytes(5 * 1024 + 512), '5.5 KB');
      assert.equal(formatKilobytes(0), '0 KB');
    });

    it('uses only admin-portal images and classic full-bleed card structure when article imageUrl is missing', async () => {
      const { isAdminPortalImageUrl } = await import('../lib/social/thematic-images');

      const portalUrl = selectThematicSocialImage({
        title: 'Chief Secretary Reviews Major Road and Flyover Expansion Plans in Jammu',
        category: 'Local News',
        district: 'Jammu',
        adminPortalOnly: true,
        customOverrides: {
          districts: {
            jammu: [
              {
                url: 'https://ygpnnktddojcthenrsmm.supabase.co/storage/v1/object/public/article-images/jammu/jammu-1.jpg',
                label: 'Jammu Flyover Corridor',
              },
            ],
          },
        },
      });
      assert.equal(isAdminPortalImageUrl(portalUrl), true);
      assert.ok(!portalUrl.includes('unsplash.com'), 'Must never pick external Unsplash URL in adminPortalOnly mode');

      const cardTree = renderSocialCardElement({
        title: 'Chief Secretary Reviews Major Road and Flyover Expansion Plans in Jammu',
        category: 'Local News',
        district: 'Jammu',
        imageUrl: null,
      });
      const serialized = JSON.stringify(cardTree);
      assert.ok(!serialized.includes('#FAF8F5'), 'Must not render the removed white/orange-circle dual-tone card');
      assert.ok(serialized.includes('supabase.co/storage/'), 'Card background must come from admin-portal storage');
    });
  });
});
