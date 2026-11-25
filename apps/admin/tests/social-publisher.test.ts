import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicImageUrl, DEFAULT_INSTAGRAM_HASHTAGS } from '../lib/social/instagram';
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
      title: "Srinagar Civic Dispatch: J&K Resident Doctors' Stipend Protest Intensifies",
      category: 'Healthcare',
      district: 'Srinagar',
      id: 'art-doctors-1',
    });
    assert.ok(!medicalPhoto.includes('photo-1585829365295'), 'Should not use typewriter photo');
    assert.match(medicalPhoto, /^https:\/\/images\.unsplash\.com\//);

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
      assert.ok(str.includes('kjcpl.site'), 'Card must contain official website link');
      assert.ok(str.includes('READ FULL STORY'), 'Card must contain prominent call to action');
      assert.ok(str.includes('logo-img') || str.includes('kjcpl-emblem'), 'Card must contain official emblem logo');
    });

    it('supports dynamic background color variations and random palettes', () => {
      const elementViolet = renderSocialCardElement({
        title: 'Special Report on Pahalgam Winter Tourism Rush',
        category: 'Culture',
        colorTheme: 'violet',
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
  });
});
