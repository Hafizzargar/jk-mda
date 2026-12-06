import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAutomaticAiChecks, detectEditorialPriority } from '../lib/newsroom/ai-checks';
import { OFFICIAL_NEWS_FEEDS } from '../lib/newsroom/news-intel';

describe('Automatic AI Checks & Dual-Track Decision Engine', () => {
  it('approves compliant news draft meeting quality, copyright, and relevance checks', () => {
    const report = runAutomaticAiChecks({
      headline: 'Srinagar Smart City Completes Modern Heritage Footpath Expansion in Downtown',
      summary: 'SRINAGAR — Urban authorities announced the completion of 12 kilometers of cobblestone pedestrian corridors across historic neighborhoods in downtown Srinagar. The initiative aims to enhance pedestrian safety, preserve architectural aesthetics, and alleviate vehicular congestion.',
      category: 'Civic Infrastructure',
      district: 'srinagar',
      claims: [
        '12 kilometers of cobblestone pedestrian corridors completed in downtown Srinagar',
        'Project aims to improve pedestrian safety and architectural preservation'
      ],
      sourceUrl: 'https://news.google.com/rss/articles/srinagar-footpath',
    });

    assert.equal(report.passed, true);
    assert.equal(report.decision, 'auto_approved');
    assert.equal(report.checks.quality.passed, true);
    assert.equal(report.checks.copyright.passed, true);
    assert.equal(report.checks.relevance.passed, true);
    assert.equal(report.reasons.length, 0);
  });

  it('routes to manual editor review when competitor media attribution is detected', () => {
    const report = runAutomaticAiChecks({
      headline: 'Doda Administration Inspects Rural Water Supply Scheme',
      summary: 'DODA — Local officials visited several villages according to reports in Greater Kashmir yesterday to review drinking water access.',
      category: 'Development',
      district: 'doda',
      claims: ['Officials inspected water schemes'],
    });

    assert.equal(report.passed, false);
    assert.equal(report.decision, 'manual_review_required');
    assert.equal(report.checks.copyright.passed, false);
    assert.ok(report.checks.copyright.details.includes('Greater Kashmir'));
    assert.ok(report.reasons.some((r) => r.includes('Greater Kashmir')));
  });

  it('routes to manual editor review when headline is in all-caps or content is too short', () => {
    const report = runAutomaticAiChecks({
      headline: 'BREAKING NEWS POLICE ARREST SUSPECT IN DODA',
      summary: 'Police arrested one person today.',
      category: 'Crime',
      district: 'doda',
    });

    assert.equal(report.passed, false);
    assert.equal(report.decision, 'manual_review_required');
    assert.equal(report.checks.quality.passed, false);
    assert.ok(report.reasons.some((r) => r.toLowerCase().includes('all-caps') || r.toLowerCase().includes('insufficient')));
  });

  it('routes to manual editor review when promotional spam keywords are detected', () => {
    const report = runAutomaticAiChecks({
      headline: 'Exciting New Real Estate Offers in Jammu Buy Now With Discount Code',
      summary: 'JAMMU — Special offers available for residential plots across Jammu city, click here to buy and claim your discount coupon code today.',
      category: 'Business',
      district: 'jammu',
    });

    assert.equal(report.passed, false);
    assert.equal(report.decision, 'manual_review_required');
    assert.equal(report.checks.relevance.passed, false);
    assert.ok(report.reasons.some((r) => r.includes('promotional / commercial spam')));
  });

  describe('4-Tier Strategic Editorial Priority Hierarchy', () => {
    it('classifies Jammu & Kashmir local and regional news as Priority 1 (highest importance)', () => {
      const jkLocal = detectEditorialPriority(
        'Cloudburst Strikes Doda Higher Reaches, Flash Flood Warning Issued for Chenab Valley',
        'DODA — Heavy precipitation triggered cloudburst conditions across higher reaches of Doda district. SDRF personnel deployed.',
        'Local News',
        'doda'
      );
      assert.equal(jkLocal.priority, 'P1_JAMMU_KASHMIR');
      assert.equal(jkLocal.priorityScore, 100);
      assert.ok(jkLocal.priorityLabel.includes('Priority 1'));

      const srinagarCivic = detectEditorialPriority(
        'Srinagar Administration Deploys Snow Clearance Machines Along Boulevard and Lal Chowk',
        'SRINAGAR — SMC teams mobilized snow cutters and mechanical sweepers across Srinagar city.',
        'Problems',
        'srinagar'
      );
      assert.equal(srinagarCivic.priority, 'P1_JAMMU_KASHMIR');
    });

    it('classifies National Breaking Accidents, Emergencies & Public Safety as Priority 2', () => {
      const nationalAccident = detectEditorialPriority(
        'National Report: Bus Plunges into Gorge on Himachal Expressway, 14 Injured in Massive Rescue Operation',
        'SHIMLA — A private tourist bus plunged into a 200-foot gorge along the highway. Emergency rescue teams deployed.',
        'National',
        null
      );
      assert.equal(nationalAccident.priority, 'P2_NATIONAL_ACCIDENTS');
      assert.equal(nationalAccident.priorityScore, 90);
      assert.ok(nationalAccident.priorityLabel.includes('Priority 2'));

      const trainDerailment = detectEditorialPriority(
        'National Wire: Goods Train Derails Near Nagpur, Central Railway Suspends 6 Express Trains',
        'NAGPUR — Four wagons of a freight train derailed early Thursday, blocking major transport tracks.',
        'National',
        null
      );
      assert.equal(trainDerailment.priority, 'P2_NATIONAL_ACCIDENTS');
    });

    it('classifies India-China Border, LAC & Strategic Frontier developments as Priority 3', () => {
      const indiaChina = detectEditorialPriority(
        'Strategic Frontier: India-China Complete Troop Disengagement at Demchok and Depsang Along LAC',
        'NEW DELHI — Indian and Chinese military commanders confirmed the completion of coordinated patrol disengagement along Eastern Ladakh LAC.',
        'National',
        null
      );
      assert.equal(indiaChina.priority, 'P3_STRATEGIC_INDIA_CHINA');
      assert.equal(indiaChina.priorityScore, 85);
      assert.ok(indiaChina.priorityLabel.includes('Priority 3'));
      assert.ok(indiaChina.priorityLabel.includes('India-China'));
    });

    it('classifies major World Wire and Global news as Priority 4', () => {
      const intl = detectEditorialPriority(
        'International Report: United Nations Security Council Convenes Emergency Session on Gaza Ceasefire Protocol',
        'JERUSALEM — Delegates convened at the UN headquarters following overnight diplomatic negotiations.',
        'International',
        null
      );
      assert.equal(intl.priority, 'P4_INTERNATIONAL');
      assert.equal(intl.priorityScore, 70);
      assert.ok(intl.priorityLabel.includes('Priority 4'));
    });

    it('verifies OFFICIAL_NEWS_FEEDS strictly prioritizes Tier 1 (J&K) before National & International', () => {
      const tier1Feeds = OFFICIAL_NEWS_FEEDS.filter((f) => f.priorityTier === 1);
      const tier2Feeds = OFFICIAL_NEWS_FEEDS.filter((f) => f.priorityTier === 2);
      const tier3Feeds = OFFICIAL_NEWS_FEEDS.filter((f) => f.priorityTier === 3);
      const tier4Feeds = OFFICIAL_NEWS_FEEDS.filter((f) => f.priorityTier === 4);

      assert.ok(tier1Feeds.length >= 8, 'Must have at least 8 J&K priority feeds');
      assert.ok(tier2Feeds.length >= 4, 'Must have national accident/governance feeds');
      assert.ok(tier3Feeds.length >= 2, 'Must have India-China strategic border feeds');
      assert.ok(tier4Feeds.length >= 3, 'Must have international wire feeds');

      // The first feed in the crawler list must be a Tier 1 (J&K) feed
      assert.equal(OFFICIAL_NEWS_FEEDS[0].priorityTier, 1, 'First search feed must be J&K Priority 1');
    });
  });

  it('blocks headlines that closely mirror the raw wire source headline', async () => {
    const { computeWordSimilarity } = await import('../lib/newsroom/required-ai-rewrite');

    const rawSourceTitle = 'FDA continues Food Safety awareness campaign under Mission Safe Food';
    const nearlyCopiedTitle = 'FDA continues Food Safety awareness campaign under Mission Safe Food Drive';

    assert.ok(computeWordSimilarity(rawSourceTitle, nearlyCopiedTitle) >= 0.78);

    const checkResult = runAutomaticAiChecks({
      headline: nearlyCopiedTitle,
      summary: 'JAMMU — Food safety officials conducted inspections across local markets in Jammu to verify hygiene standards. Traders were briefed on mandatory labeling rules.',
      category: 'Local News',
      district: 'jammu',
      rawSourceTitle,
      isAiRewritten: true,
    });
    assert.equal(checkResult.passed, false, 'Nearly copied source headline must be blocked');
  });
});
