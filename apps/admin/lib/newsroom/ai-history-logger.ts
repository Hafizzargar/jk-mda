import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type AiHistoryOutcome =
  | 'published'
  | 'queued'
  | 'rewritten'
  | 'auto_approved'
  | 'skipped_duplicate'
  | 'skipped_fluff'
  | 'quota_reached'
  | 'source_insufficient'
  | 'cron_run'
  | 'failed';

export type AiHistoryTrigger =
  | 'cron_radar'
  | 'cron_auto_publish'
  | 'auto_approve'
  | 'live_wire_scan'
  | 'famous_person'
  | 'wire_synthesizer'
  | 'social_ingest'
  | 'manual_rewrite'
  | 'ai_queue_action'
  | 'system';

export interface AiHistoryEventInput {
  eventType: string;
  triggerSource: AiHistoryTrigger;
  outcome: AiHistoryOutcome;
  summary: string;
  sourceName?: string | null;
  sourceUrl?: string | null;
  headline?: string | null;
  originalHeadline?: string | null;
  excerpt?: string | null;
  bodyPreview?: string | null;
  highlights?: string[] | null;
  category?: string | null;
  district?: string | null;
  editorialPriority?: string | null;
  priorityScore?: number | null;
  model?: string | null;
  durationMs?: number | null;
  articleId?: string | null;
  draftId?: string | null;
  error?: string | null;
  failures?: string[] | null;
  counts?: Record<string, number> | null;
  rawDetails?: Record<string, unknown> | null;
  actorProfileId?: string | null;
  actorLabel?: string | null;
  service?: SupabaseClient | null;
}

export interface AiHistoryEntry {
  id: number;
  createdAt: string;
  istTime: string;
  action: string;
  eventType: string;
  triggerSource: AiHistoryTrigger;
  outcome: AiHistoryOutcome;
  auditResult: 'success' | 'denied' | 'failure';
  summary: string;
  headline: string;
  originalHeadline: string;
  excerpt: string;
  bodyPreview: string;
  highlights: string[];
  sourceName: string;
  sourceUrl: string;
  category: string;
  district: string;
  editorialPriority: string;
  priorityScore: number | null;
  model: string;
  durationMs: number | null;
  articleId: string | null;
  draftId: string | null;
  error: string;
  failures: string[];
  counts: Record<string, number>;
  actorProfileId: string | null;
  actorLabel: string;
  rawDetails: Record<string, unknown>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function formatIstTimestamp(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate || 'Unknown';
  try {
    return `${new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date)} IST`;
  } catch {
    return date.toISOString();
  }
}

export function toAuditResult(outcome: AiHistoryOutcome): 'success' | 'denied' | 'failure' {
  if (outcome === 'failed') return 'failure';
  if (
    outcome === 'skipped_duplicate' ||
    outcome === 'skipped_fluff' ||
    outcome === 'quota_reached' ||
    outcome === 'source_insufficient'
  ) {
    return 'denied';
  }
  return 'success';
}

function getStandaloneServiceClient(): SupabaseClient | null {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.VITEST ||
    Boolean(process.env.NODE_TEST_CONTEXT)
  ) {
    return null;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return null;
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function cleanString(value: unknown, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function cleanStringArray(value: unknown, maxItems = 25): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(item, 600))
    .filter(Boolean)
    .slice(0, maxItems);
}

/**
 * Persists a single AI / backend automation event into `public.audit_logs`
 * using the Supabase service-role client so events caused by background cron
 * jobs (when the user's PC is offline) are permanently recorded.
 * Never throws so instrumentation cannot break newsroom workflows.
 */
export async function recordAiHistoryEvent(input: AiHistoryEventInput): Promise<void> {
  try {
    const client = input.service ?? getStandaloneServiceClient();
    if (!client) return;

    const nowIso = new Date().toISOString();
    const normalizedAction = input.eventType.startsWith('ai_newsroom.')
      ? input.eventType
      : `ai_newsroom.${input.eventType.replace(/[^a-z0-9._-]+/gi, '_').toLowerCase()}`;

    const targetId = isValidUuid(input.articleId)
      ? input.articleId
      : isValidUuid(input.draftId)
        ? input.draftId
        : null;

    const targetType = isValidUuid(input.articleId)
      ? 'article'
      : isValidUuid(input.draftId)
        ? 'ai_draft'
        : 'ai_newsroom';

    const highlights = cleanStringArray(input.highlights);
    if (highlights.length === 0 && input.excerpt) {
      highlights.push(cleanString(input.excerpt, 500));
    }

    const failures = cleanStringArray(input.failures);
    const errorMsg = cleanString(input.error, 2000);
    if (errorMsg && !failures.includes(errorMsg)) {
      failures.unshift(errorMsg);
    }

    const detailsPayload: Record<string, unknown> = {
      eventType: input.eventType,
      triggerSource: input.triggerSource,
      outcome: input.outcome,
      headline: cleanString(input.headline, 400),
      originalHeadline: cleanString(input.originalHeadline, 400),
      excerpt: cleanString(input.excerpt, 1500),
      bodyPreview: cleanString(input.bodyPreview, 2500),
      highlights,
      sourceName: cleanString(input.sourceName, 200),
      sourceUrl: cleanString(input.sourceUrl, 800),
      category: cleanString(input.category, 120),
      district: cleanString(input.district, 120),
      editorialPriority: cleanString(input.editorialPriority, 60),
      priorityScore: typeof input.priorityScore === 'number' && Number.isFinite(input.priorityScore)
        ? input.priorityScore
        : null,
      model: cleanString(input.model, 120),
      durationMs: typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
        ? Math.max(0, Math.round(input.durationMs))
        : null,
      articleId: isValidUuid(input.articleId) ? input.articleId : cleanString(input.articleId, 120) || null,
      draftId: isValidUuid(input.draftId) ? input.draftId : cleanString(input.draftId, 120) || null,
      error: errorMsg,
      failures,
      counts: input.counts ?? {},
      actorLabel: cleanString(input.actorLabel, 120) || (input.actorProfileId ? 'Newsroom Staff' : 'Backend Worker / Cron (Unattended)'),
      recordedAtIst: formatIstTimestamp(nowIso),
      extra: input.rawDetails ?? {},
    };

    const { error } = await client.from('audit_logs').insert({
      actor_profile_id: isValidUuid(input.actorProfileId) ? input.actorProfileId : null,
      action: normalizedAction,
      target_type: targetType,
      target_id: targetId,
      result: toAuditResult(input.outcome),
      reason: cleanString(input.summary, 600) || normalizedAction,
      details: detailsPayload,
    });

    if (error) {
      console.warn('[AI History] Failed to insert audit_logs entry:', error.message);
    }
  } catch (err) {
    console.warn('[AI History] Logger exception:', err instanceof Error ? err.message : String(err));
  }
}

export interface RawAuditLogRow {
  id: number;
  actor_profile_id?: string | null;
  action: string;
  target_type?: string | null;
  target_id?: string | null;
  result: string;
  reason?: string | null;
  details?: Record<string, unknown> | null;
  created_at: string;
}

export function normalizeAiHistoryRow(row: RawAuditLogRow): AiHistoryEntry {
  const details = (row.details && typeof row.details === 'object' ? row.details : {}) as Record<string, unknown>;
  const createdAt = row.created_at || new Date().toISOString();
  const outcomeRaw = cleanString(details.outcome, 60) as AiHistoryOutcome;
  const auditResult: 'success' | 'denied' | 'failure' =
    row.result === 'failure' || row.result === 'denied' ? row.result : 'success';

  const fallbackOutcome: AiHistoryOutcome =
    auditResult === 'failure' ? 'failed' : auditResult === 'denied' ? 'skipped_duplicate' : 'cron_run';

  const outcome = outcomeRaw || fallbackOutcome;
  const triggerRaw = cleanString(details.triggerSource, 60) as AiHistoryTrigger;
  const triggerSource: AiHistoryTrigger = triggerRaw || 'system';

  const counts: Record<string, number> = {};
  if (details.counts && typeof details.counts === 'object') {
    for (const [k, v] of Object.entries(details.counts as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        counts[k] = v;
      }
    }
  }

  const rawExtra =
    details.extra && typeof details.extra === 'object'
      ? (details.extra as Record<string, unknown>)
      : {};

  return {
    id: row.id,
    createdAt,
    istTime: cleanString(details.recordedAtIst, 80) || formatIstTimestamp(createdAt),
    action: row.action,
    eventType: cleanString(details.eventType, 80) || row.action.replace(/^ai_newsroom\./, ''),
    triggerSource,
    outcome,
    auditResult,
    summary: cleanString(row.reason, 600) || row.action,
    headline: cleanString(details.headline, 400),
    originalHeadline: cleanString(details.originalHeadline, 400),
    excerpt: cleanString(details.excerpt, 1500),
    bodyPreview: cleanString(details.bodyPreview, 2500),
    highlights: cleanStringArray(details.highlights),
    sourceName: cleanString(details.sourceName, 200),
    sourceUrl: cleanString(details.sourceUrl, 800),
    category: cleanString(details.category, 120),
    district: cleanString(details.district, 120),
    editorialPriority: cleanString(details.editorialPriority, 60),
    priorityScore:
      typeof details.priorityScore === 'number' && Number.isFinite(details.priorityScore)
        ? details.priorityScore
        : null,
    model: cleanString(details.model, 120),
    durationMs:
      typeof details.durationMs === 'number' && Number.isFinite(details.durationMs)
        ? details.durationMs
        : null,
    articleId:
      cleanString(details.articleId, 120) || (row.target_type === 'article' ? row.target_id ?? null : null),
    draftId:
      cleanString(details.draftId, 120) || (row.target_type === 'ai_draft' ? row.target_id ?? null : null),
    error: cleanString(details.error, 2000),
    failures: cleanStringArray(details.failures),
    counts,
    actorProfileId: row.actor_profile_id ?? null,
    actorLabel: cleanString(details.actorLabel, 120) || 'Backend Worker',
    rawDetails: Object.keys(rawExtra).length > 0 ? rawExtra : details,
  };
}
