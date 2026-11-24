import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAutomaticAiChecks } from '../lib/newsroom/ai-checks';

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
});
