import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatIstTimestamp,
  isValidUuid,
  normalizeAiHistoryRow,
  recordAiHistoryEvent,
  toAuditResult,
} from '../lib/newsroom/ai-history-logger';
import {
  buildAiHistoryExport,
  exportAiHistoryAsCsv,
  exportAiHistoryAsHtml,
  exportAiHistoryAsJson,
  exportAiHistoryAsMarkdown,
  exportAiHistoryAsTsv,
  exportAiHistoryAsTxt,
  exportAiHistoryAsXml,
} from '../lib/newsroom/ai-history-export';

describe('AI Newsroom History Logger & Exporters', () => {
  it('safely no-ops recordAiHistoryEvent inside unit test environments without throwing', async () => {
    const res = await recordAiHistoryEvent({
      eventType: 'cron_radar_completed',
      triggerSource: 'cron_radar',
      outcome: 'cron_run',
      summary: 'Backend cron finished',
    });
    assert.equal(res, undefined);
  });

  it('validates UUIDs and maps outcomes to audit_logs CHECK constraint values', () => {
    assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
    assert.equal(isValidUuid('not-a-uuid'), false);
    assert.equal(isValidUuid(null), false);

    assert.equal(toAuditResult('published'), 'success');
    assert.equal(toAuditResult('cron_run'), 'success');
    assert.equal(toAuditResult('skipped_duplicate'), 'denied');
    assert.equal(toAuditResult('skipped_fluff'), 'denied');
    assert.equal(toAuditResult('quota_reached'), 'denied');
    assert.equal(toAuditResult('failed'), 'failure');
  });

  it('formats IST timestamps and normalizes raw audit_logs rows cleanly', () => {
    const ist = formatIstTimestamp('2026-12-03T08:00:00.000Z');
    assert.ok(ist.includes('IST'));

    const normalized = normalizeAiHistoryRow({
      id: 42,
      actor_profile_id: null,
      action: 'ai_newsroom.auto_publish_live',
      target_type: 'article',
      target_id: '550e8400-e29b-41d4-a716-446655440000',
      result: 'success',
      reason: 'Published live on countdown completion',
      created_at: '2026-12-03T08:00:00.000Z',
      details: {
        eventType: 'auto_publish_live',
        triggerSource: 'cron_auto_publish',
        outcome: 'published',
        headline: 'Doda Highway Cleared After Landslide',
        excerpt: 'Traffic movement resumed along NH-244 following overnight clearing work.',
        highlights: ['NH-244 reopened at 6 AM', 'BRO teams deployed'],
        sourceName: 'Greater Kashmir',
        sourceUrl: 'https://example.com/story',
        category: 'Local News',
        district: 'doda',
        model: 'gemini-flash-lite-latest',
        durationMs: 1420,
        actorLabel: 'Backend Worker / Cron (Unattended)',
      },
    });

    assert.equal(normalized.id, 42);
    assert.equal(normalized.outcome, 'published');
    assert.equal(normalized.triggerSource, 'cron_auto_publish');
    assert.equal(normalized.headline, 'Doda Highway Cleared After Landslide');
    assert.deepEqual(normalized.highlights, ['NH-244 reopened at 6 AM', 'BRO teams deployed']);
    assert.equal(normalized.model, 'gemini-flash-lite-latest');
    assert.equal(normalized.durationMs, 1420);
    assert.equal(normalized.articleId, '550e8400-e29b-41d4-a716-446655440000');
  });

  it('exports single and multiple entries cleanly across JSON, CSV, TXT, Markdown, and HTML', () => {
    const sample = normalizeAiHistoryRow({
      id: 101,
      action: 'ai_newsroom.gemini_rewrite_failed',
      result: 'failure',
      reason: 'Gemini failed with "quote" & <script>alert(1)</script>',
      created_at: '2026-12-03T08:15:00.000Z',
      details: {
        triggerSource: 'cron_radar',
        outcome: 'failed',
        headline: 'Headline with, comma and "quotes"',
        sourceName: 'Kashmir Observer',
        error: 'HTTP 429 rate limited',
        failures: ['gemini-flash-lite-latest: 429'],
        highlights: ['Retry scheduled'],
      },
    });

    const jsonOut = exportAiHistoryAsJson(sample);
    const parsedJson = JSON.parse(jsonOut);
    assert.equal(parsedJson.count, 1);
    assert.equal(parsedJson.entries[0].id, 101);
    assert.equal(parsedJson.entries[0].error, 'HTTP 429 rate limited');

    const csvOut = exportAiHistoryAsCsv([sample]);
    assert.equal(csvOut.startsWith('\uFEFF'), true);
    assert.ok(csvOut.includes('"Headline with, comma and ""quotes"""'));
    assert.ok(csvOut.includes('"HTTP 429 rate limited"'));

    const txtOut = exportAiHistoryAsTxt(sample);
    assert.ok(txtOut.includes('RECORD #101'));
    assert.ok(txtOut.includes('ERROR         : HTTP 429 rate limited'));

    const mdOut = exportAiHistoryAsMarkdown(sample);
    assert.ok(mdOut.includes('# AI Newsroom Event #101'));
    assert.ok(mdOut.includes('HTTP 429 rate limited'));

    const htmlOut = exportAiHistoryAsHtml(sample);
    assert.ok(htmlOut.includes('<!DOCTYPE html>'));
    assert.equal(htmlOut.includes('<script>alert(1)</script>'), false);
    assert.ok(htmlOut.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const built = buildAiHistoryExport(sample, 'csv', 'kjcpl-ai-event-101');
    assert.ok(built.mimeType.includes('text/csv'));
    assert.equal(built.extension, 'csv');
    assert.match(built.filename, /^kjcpl-ai-event-101-\d{4}-\d{2}-\d{2}\.csv$/);

    const tsvOut = exportAiHistoryAsTsv(sample);
    assert.ok(tsvOut.includes('Headline with, comma and "quotes"\t'));

    const xmlOut = exportAiHistoryAsXml(sample);
    assert.ok(xmlOut.includes('<event id="101">'));
    assert.ok(xmlOut.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const docBuilt = buildAiHistoryExport(sample, 'doc', 'kjcpl-ai-event-101');
    assert.equal(docBuilt.extension, 'doc');
    assert.ok(docBuilt.mimeType.includes('application/msword'));
  });
});
