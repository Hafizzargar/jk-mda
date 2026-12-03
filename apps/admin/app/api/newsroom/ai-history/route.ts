import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { buildAiHistoryExport, type AiHistoryExportFormat } from '@/lib/newsroom/ai-history-export';
import {
  normalizeAiHistoryRow,
  type AiHistoryEntry,
  type RawAuditLogRow,
} from '@/lib/newsroom/ai-history-logger';

export const dynamic = 'force-dynamic';

const VALID_EXPORT_FORMATS = new Set<AiHistoryExportFormat>([
  'json',
  'csv',
  'tsv',
  'txt',
  'md',
  'html',
  'doc',
  'xml',
]);

function matchesOutcomeFilter(entry: AiHistoryEntry, outcomeFilter: string): boolean {
  if (!outcomeFilter || outcomeFilter === 'all') return true;
  if (outcomeFilter === 'failed') return entry.outcome === 'failed' || entry.auditResult === 'failure';
  if (outcomeFilter === 'published') return entry.outcome === 'published';
  if (outcomeFilter === 'skipped') {
    return (
      entry.outcome === 'skipped_duplicate' ||
      entry.outcome === 'skipped_fluff' ||
      entry.outcome === 'quota_reached' ||
      entry.outcome === 'source_insufficient' ||
      entry.auditResult === 'denied'
    );
  }
  if (outcomeFilter === 'success') {
    return (
      entry.auditResult === 'success' &&
      entry.outcome !== 'failed'
    );
  }
  return entry.outcome === outcomeFilter;
}

function matchesSearchQuery(entry: AiHistoryEntry, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  const haystack = [
    String(entry.id),
    entry.summary,
    entry.headline,
    entry.originalHeadline,
    entry.excerpt,
    entry.sourceName,
    entry.sourceUrl,
    entry.category,
    entry.district,
    entry.model,
    entry.error,
    entry.actorLabel,
    entry.triggerSource,
    entry.outcome,
    ...entry.highlights,
    ...entry.failures,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service } = auth;
    const url = new URL(request.url);
    const idParam = url.searchParams.get('id');
    const formatParam = (url.searchParams.get('format') || '').toLowerCase() as AiHistoryExportFormat;
    const download = url.searchParams.get('download') === '1';

    if (idParam) {
      const numericId = Number(idParam);
      if (!Number.isFinite(numericId) || numericId <= 0) {
        return Response.json({ error: 'Invalid history record id.' }, { status: 400 });
      }
      const { data: singleRow, error: singleErr } = await service
        .from('audit_logs')
        .select('id, actor_profile_id, action, target_type, target_id, result, reason, details, created_at')
        .eq('id', numericId)
        .or('action.like.ai_newsroom.%,action.eq.ai_draft.approved_and_published')
        .maybeSingle();

      if (singleErr) {
        return Response.json({ error: singleErr.message }, { status: 500 });
      }
      if (!singleRow) {
        return Response.json({ error: 'AI Newsroom History record not found.' }, { status: 404 });
      }

      const entry = normalizeAiHistoryRow(singleRow as RawAuditLogRow);
      if (download && VALID_EXPORT_FORMATS.has(formatParam)) {
        const exported = buildAiHistoryExport(entry, formatParam, `kjcpl-ai-event-${entry.id}`);
        return new Response(exported.content, {
          status: 200,
          headers: {
            'Content-Type': exported.mimeType,
            'Content-Disposition': `attachment; filename="${exported.filename}"`,
          },
        });
      }

      return Response.json({ entry });
    }

    const outcomeFilter = (url.searchParams.get('outcome') || 'all').toLowerCase();
    const triggerFilter = (url.searchParams.get('trigger') || 'all').toLowerCase();
    const rangeFilter = (url.searchParams.get('range') || '7d').toLowerCase();
    const search = (url.searchParams.get('q') || '').trim();
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const limit = Math.min(download ? 1000 : 100, Math.max(10, Number(url.searchParams.get('limit')) || 40));

    let sinceIso: string | null = null;
    const nowMs = Date.now();
    if (rangeFilter === '24h') {
      sinceIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    } else if (rangeFilter === '7d') {
      sinceIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    } else if (rangeFilter === '30d') {
      sinceIso = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();
    }

    let query = service
      .from('audit_logs')
      .select('id, actor_profile_id, action, target_type, target_id, result, reason, details, created_at')
      .or('action.like.ai_newsroom.%,action.eq.ai_draft.approved_and_published')
      .order('created_at', { ascending: false })
      .limit(download ? 1000 : 400);

    if (sinceIso) {
      query = query.gte('created_at', sinceIso);
    }

    const [{ data: rawRows, error: rowsErr }, { data: pilotRow }] = await Promise.all([
      query,
      service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle(),
    ]);

    if (rowsErr) {
      return Response.json({ error: rowsErr.message }, { status: 500 });
    }

    const allEntries = ((rawRows || []) as RawAuditLogRow[]).map(normalizeAiHistoryRow);
    const filtered = allEntries.filter((entry) => {
      if (!matchesOutcomeFilter(entry, outcomeFilter)) return false;
      if (triggerFilter !== 'all' && entry.triggerSource !== triggerFilter) return false;
      if (!matchesSearchQuery(entry, search)) return false;
      return true;
    });

    if (download && VALID_EXPORT_FORMATS.has(formatParam)) {
      const exported = buildAiHistoryExport(filtered, formatParam, 'kjcpl-ai-newsroom-history');
      return new Response(exported.content, {
        status: 200,
        headers: {
          'Content-Type': exported.mimeType,
          'Content-Disposition': `attachment; filename="${exported.filename}"`,
        },
      });
    }

    const cutoff24hMs = nowMs - 24 * 60 * 60 * 1000;
    const recent24h = allEntries.filter((e) => Date.parse(e.createdAt) >= cutoff24hMs);
    const lastCron = allEntries.find(
      (e) => e.triggerSource === 'cron_radar' || e.triggerSource === 'cron_auto_publish',
    );

    const autoPilot = (pilotRow?.value && typeof pilotRow.value === 'object' ? pilotRow.value : {}) as Record<string, unknown>;
    const startIdx = (page - 1) * limit;
    const paginated = filtered.slice(startIdx, startIdx + limit);

    return Response.json({
      entries: paginated,
      totalFiltered: filtered.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      stats: {
        total24h: recent24h.length,
        published24h: recent24h.filter((e) => e.outcome === 'published').length,
        queuedOrRewritten24h: recent24h.filter(
          (e) => e.outcome === 'queued' || e.outcome === 'rewritten' || e.outcome === 'auto_approved',
        ).length,
        skipped24h: recent24h.filter(
          (e) =>
            e.outcome === 'skipped_duplicate' ||
            e.outcome === 'skipped_fluff' ||
            e.outcome === 'quota_reached' ||
            e.outcome === 'source_insufficient',
        ).length,
        failed24h: recent24h.filter((e) => e.outcome === 'failed' || e.auditResult === 'failure').length,
        lastCronRunAt: lastCron?.createdAt || (typeof autoPilot.last_scan_at === 'string' ? autoPilot.last_scan_at : null),
        lastCronIst: lastCron?.istTime || null,
        lastRadarError: typeof autoPilot.last_feed_refresh_error === 'string' ? autoPilot.last_feed_refresh_error : null,
        autoPublishEnabled: autoPilot.auto_publish_enabled === true,
        intervalMinutes: Number(autoPilot.interval_minutes) || 10,
      },
    });
  } catch (err: any) {
    console.error('[AI History API] Error:', err);
    return Response.json({ error: err?.message || 'Failed to load AI Newsroom History.' }, { status: 500 });
  }
}
