import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { generateSlug } from '@/lib/newsroom/gemini-drafter';
import { getCanonicalCategory, classifyNewsGeographicalScope } from '@/lib/taxonomy-options';
import { getCorrespondentForArticle } from '@/lib/correspondents';
import {
  runNewsIntelCycle,
  processDueAiDrafts,
  areNewsTitlesDuplicate,
  isNewsWithinFreshnessWindow,
  normalizeNewsFreshnessHours,
  type NewsIntelItem,
} from '@/lib/newsroom/news-intel';
import { sendAutoApprovedEmailAlert, sendBatchAutoApprovedDigestEmail } from '@/lib/newsroom/email-notifier';
import { getRecommendedEditorialImage } from '@/lib/newsroom/ai-synthesizer';
import { getOrderedKeyCascade, markKeySuccess, markKeyCooldown } from '@/lib/newsroom/gemini-keys';
import { runAutomaticAiChecks } from '@/lib/newsroom/ai-checks';
import { isGeminiInCooldown, normalizeGeminiCooldownMinutes, resetCircuitBreaker } from '@/lib/newsroom/gemini-circuit-breaker';
import { selectThematicSocialImage } from '@/lib/social/thematic-images';
import { getInstagramSettings, postArticleToInstagram } from '@/lib/social/instagram';
import { getFacebookSettings, postArticleToFacebook } from '@/lib/social/facebook';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  sanitizeDraftItem,
  sanitizeDateline,
  buildPlainTextExcerpt,
  rewriteHeadlineOriginal,
} from '@/lib/newsroom/source-sanitizer';
import { validateSourceUrl } from '@/lib/newsroom/ssrf-guard';
import { DuplicateTopicError, rewriteNewsWithGemini } from '@/lib/newsroom/required-ai-rewrite';
import {
  areStoriesDuplicate,
  canonicalizeSourceUrl,
  loadExistingNewsFingerprintSet,
  type ExistingStoryRecord,
} from '@/lib/newsroom/duplicate-guard';
import { fetchSourceArticleContext } from '@/lib/newsroom/source-fetcher';
import {
  findSimilarNewsHeadline,
  hasSimilarNewsHeadline,
  isRetryableNewsDraft,
  processNewsLatestAutoApproval,
  scanLiveWiresIntoRewriteNews,
} from '@/lib/newsroom/auto-news-latest';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

function countNarrativeSentences(text: string): number {
  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return 0;
  return plain
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12).length;
}

function stripLeadingDateline(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAutoPublishDelayMinutes(settingsValue: unknown): number {
  const value = settingsValue && typeof settingsValue === 'object'
    ? Number((settingsValue as Record<string, unknown>).auto_publish_delay_minutes)
    : NaN;
  return Number.isFinite(value) ? Math.max(1, Math.min(1440, Math.round(value))) : 5;
}

function resolveAutoApproveIntervalMinutes(settingsValue: unknown): number {
  const value = settingsValue && typeof settingsValue === 'object'
    ? Number((settingsValue as Record<string, unknown>).interval_minutes)
    : NaN;
  return Number.isFinite(value) ? Math.max(1, Math.min(1440, Math.round(value))) : 10;
}

async function recordScheduledEmailOutcome(service: any, draftIds: string[], emailSent: boolean): Promise<void> {
  const sentAt = new Date().toISOString();
  for (const id of draftIds) {
    const { data: row } = await service.from('ai_drafts').select('claims').eq('id', id).maybeSingle();
    const curClaims = row?.claims && typeof row.claims === 'object' && !Array.isArray(row.claims) ? row.claims : {};
    await service
      .from('ai_drafts')
      .update({
        claims: {
          ...curClaims,
          auto_approval_email_required: false,
          auto_approval_email_sent: emailSent,
          ...(emailSent ? { auto_approval_email_sent_at: sentAt } : { auto_approval_email_failed: true }),
        },
      })
      .eq('id', id);
  }
}

function isSameLanguageAsSource(sourceText: string, rewrittenText: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const a = norm(sourceText);
  const b = norm(rewrittenText);
  if (!a || !b) return false;
  if (a === b || b.includes(a) || a.includes(b)) return true;
  const wordsA = a.split(' ').filter((w) => w.length > 2);
  const wordsB = b.split(' ').filter((w) => w.length > 2);
  if (wordsA.length < 4 || wordsB.length < 4) return false;
  const setA = new Set(wordsA);
  let overlap = 0;
  for (const w of wordsB) {
    if (setA.has(w)) overlap++;
  }
  const ratio = overlap / Math.max(wordsA.length, wordsB.length);
  return ratio >= 0.72;
}

const SETUP_SQL = `-- Run this in Supabase SQL Editor:
create extension if not exists pg_trgm;

create table if not exists public.ai_drafts (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  source_url text unique not null,
  source_title text not null,
  published_at timestamptz,
  summary text,
  summary_hi text,
  summary_ur text,
  category text,
  district text,
  tags text[],
  claims jsonb,
  status text not null default 'pending',  -- pending | approved | rejected
  reviewed_by text,
  created_at timestamptz default now()
);

create index if not exists ai_drafts_source_title_trgm_idx on public.ai_drafts using gin (source_title gin_trgm_ops);
create index if not exists ai_drafts_status_created_at_idx on public.ai_drafts (status, created_at desc);

alter table public.ai_drafts enable row level security;

create policy if not exists "Service role full access to ai_drafts"
  on public.ai_drafts for all to service_role using (true) with check (true);

create or replace function public.similar_recent(t text)
returns int language sql stable security definer as $$
  select count(*)::int from public.ai_drafts
  where created_at > now() - interval '3 days' and similarity(source_title, t) > 0.6;
$$;`;

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service } = auth;

    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'pending';
    const query = (url.searchParams.get('q') || '').trim().slice(0, 120);
    const category = url.searchParams.get('category');
    const requestedPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '10', 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(1, requestedLimit), 50) : 10;
    const offset = (page - 1) * limit;

    const { data: settingsRow, error: settingsError } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    if (settingsError) {
      return Response.json({ error: `Could not read newsroom settings: ${settingsError.message}` }, { status: 500 });
    }
    const freshnessHours = normalizeNewsFreshnessHours(settingsRow?.value?.freshness_hours);
    const freshnessCutoffIso = new Date(Date.now() - freshnessHours * 60 * 60 * 1000).toISOString();
    const freshnessFilter = `published_at.gte.${freshnessCutoffIso},and(published_at.is.null,created_at.gte.${freshnessCutoffIso})`;

    // Test table existence
    let dbQuery = service.from('ai_drafts').select('*', { count: 'exact' });

    if (status === 'auto_approving') {
      dbQuery = dbQuery.eq('status', 'pending').filter('claims->>auto_approved', 'eq', 'true');
    } else if (status === 'pending') {
      dbQuery = dbQuery
        .in('status', ['pending', 'ready'])
        .or('status.eq.ready,claims->>auto_approved.is.null,claims->>auto_approved.eq.false');
    } else if (status === 'ready') {
      dbQuery = dbQuery.eq('status', 'ready');
    } else if (status !== 'all') {
      dbQuery = dbQuery.eq('status', status);
    }
    if (status === 'pending' || status === 'ready' || status === 'auto_approving') {
      dbQuery = dbQuery.or(freshnessFilter);
    }
    if (query) {
      const safeQuery = query.replace(/[,%*()\\]/g, ' ').trim();
      if (safeQuery) {
        const pattern = `*${safeQuery}*`;
        dbQuery = dbQuery.or(
          `source_title.ilike.${pattern},source_name.ilike.${pattern},summary.ilike.${pattern},district.ilike.${pattern}`
        );
      }
    }
    if (category && category !== 'all') {
      dbQuery = dbQuery.eq('category', category);
    }

    const { data: drafts, count, error } = await dbQuery
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      if (error.code === 'PGRST205') {
        return Response.json({
          tableReady: false,
          drafts: [],
          counts: { pending: 0, approved: 0, rejected: 0, total: 0 },
          migrationSql: SETUP_SQL,
        });
      }
      return Response.json({ error: error.message }, { status: 500 });
    }

    const canReusePendingCount = status === 'pending' && !query && (!category || category === 'all');

    const [
      { count: pendingCount },
      { count: queriedRewriteNewsCount },
      { count: autoApprovingCount },
      { count: readyCount },
      { count: approvedCount },
      { count: rejectedCount },
      fbSettings,
      breaker,
    ] = await Promise.all([
      service.from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .or('claims->>auto_approved.is.null,claims->>auto_approved.eq.false')
        .or(freshnessFilter),
      canReusePendingCount
        ? Promise.resolve({ count })
        : service.from('ai_drafts')
            .select('id', { count: 'exact', head: true })
            .in('status', ['pending', 'ready'])
            .or('status.eq.ready,claims->>auto_approved.is.null,claims->>auto_approved.eq.false')
            .or(freshnessFilter),
      service.from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .filter('claims->>auto_approved', 'eq', 'true')
        .or(freshnessFilter),
      service.from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'ready')
        .or(freshnessFilter),
      service.from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'approved'),
      service.from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'rejected'),
      getFacebookSettings(service),
      isGeminiInCooldown(service),
    ]);
    const rewriteNewsCount = queriedRewriteNewsCount;

    const autoApprovalEnabled = Boolean(settingsRow?.value?.auto_publish_enabled);
    const autoApproveIntervalMinutes = resolveAutoApproveIntervalMinutes(settingsRow?.value);
    const autoApproveDelayMinutes = resolveAutoPublishDelayMinutes(settingsRow?.value);
    const lastAutoScanAt =
      (typeof settingsRow?.value?.last_scan_at === 'string' && settingsRow.value.last_scan_at) ||
      (typeof settingsRow?.value?.last_news_latest_refresh_at === 'string' && settingsRow.value.last_news_latest_refresh_at) ||
      null;
    const rawNextScanAt = typeof settingsRow?.value?.next_scan_at === 'string' ? settingsRow.value.next_scan_at : null;
    const nextAutoScanAt = rawNextScanAt && Number.isFinite(Date.parse(rawNextScanAt))
      ? rawNextScanAt
      : lastAutoScanAt && Number.isFinite(Date.parse(lastAutoScanAt))
      ? new Date(Date.parse(lastAutoScanAt) + autoApproveIntervalMinutes * 60 * 1000).toISOString()
      : null;
    const autoFbEnabled = Boolean(fbSettings.auto_post_enabled);

    // Compute live Gemini AI status and circuit breaker telemetry
    const keys = getOrderedKeyCascade();
    const hasKeys = keys.length > 0;
    const isWorking = hasKeys && !breaker.inCooldown;
    const geminiCooldownMinutes = normalizeGeminiCooldownMinutes(settingsRow?.value?.gemini_cooldown_minutes);
    const geminiStatus = {
      isWorking,
      inCooldown: breaker.inCooldown,
      cooldownUntil: breaker.cooldownUntil,
      remainingMinutes: breaker.remainingMinutes,
      cooldownMinutes: geminiCooldownMinutes,
      failureReason: breaker.failureReason || (!hasKeys ? 'No API key configured' : null),
      engineName: isWorking ? 'Google Gemini 2.5 Flash' : 'AI rewrite unavailable',
      message: isWorking
        ? 'Gemini AI operational'
        : breaker.inCooldown
      ? `Gemini AI in cooldown (${breaker.remainingMinutes}m remaining). Approval and publication are blocked.`
      : 'Gemini AI quota reached or offline. Approval and publication are blocked.',
    };

    const approvedDrafts = (drafts || []).filter((d) => d.status === 'approved');
    const sourceUrls = Array.from(
      new Set(
        approvedDrafts
          .map((d) => (typeof d.source_url === 'string' ? d.source_url.trim() : ''))
          .filter(Boolean)
      )
    );
    const normalizeMatchKey = (value: unknown) =>
      String(value || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '');

    const articleByUrl = new Map<string, any>();
    const articleByTitle = new Map<string, any>();
    if (approvedDrafts.length > 0) {
      const { data: urlMatched } = sourceUrls.length > 0
        ? await service
            .from('articles')
            .select('id, title, slug, status, category, district, featured_image_url, author_display_name, published_at, created_at, updated_at, source_url')
            .in('source_url', sourceUrls)
        : { data: [] as any[] };

      const matchedUrlSet = new Set(
        (urlMatched || []).map((art: any) => (typeof art.source_url === 'string' ? art.source_url.trim() : '')).filter(Boolean)
      );
      const hasUnmatchedByUrl = approvedDrafts.some(
        (d) => !d.source_url || !matchedUrlSet.has(String(d.source_url).trim())
      );

      const { data: recentMatched } = hasUnmatchedByUrl
        ? await service
            .from('articles')
            .select('id, title, slug, status, category, district, featured_image_url, author_display_name, published_at, created_at, updated_at, source_url')
            .order('created_at', { ascending: false })
            .limit(60)
        : { data: [] as any[] };

      for (const art of [...(urlMatched || []), ...(recentMatched || [])]) {
        if (typeof art.source_url === 'string' && art.source_url.trim() && !articleByUrl.has(art.source_url.trim())) {
          articleByUrl.set(art.source_url.trim(), art);
        }
        const key = normalizeMatchKey(art.title);
        if (key && !articleByTitle.has(key)) {
          articleByTitle.set(key, art);
        }
      }
    }

    const enrichedDrafts = (drafts || []).map((d) => {
      const sanitized = sanitizeDraftItem(d);
      if (d.status !== 'approved') {
        return { ...sanitized, linked_article: null };
      }
      const byUrl = typeof d.source_url === 'string' ? articleByUrl.get(d.source_url.trim()) : undefined;
      const byTitle = articleByTitle.get(normalizeMatchKey(sanitized.source_title || d.source_title));
      const matched = byUrl || byTitle || null;
      return {
        ...sanitized,
        linked_article: matched
          ? {
              id: matched.id,
              title: matched.title,
              slug: matched.slug,
              status: matched.status,
              category: matched.category,
              district: matched.district,
              featured_image_url: matched.featured_image_url,
              author_display_name: matched.author_display_name,
              published_at: matched.published_at,
              created_at: matched.created_at,
              updated_at: matched.updated_at,
            }
          : null,
      };
    });

    return Response.json({
      tableReady: true,
      autoApprovalEnabled,
      autoApproveIntervalMinutes,
      autoApproveDelayMinutes,
      lastAutoScanAt,
      nextAutoScanAt,
      autoFbEnabled,
      geminiStatus,
      drafts: enrichedDrafts,
      total: count || 0,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil((count || 0) / limit)),
      counts: {
        pending: pendingCount || 0,
        rewrite_news: rewriteNewsCount || 0,
        auto_approving: autoApprovingCount || 0,
        ready: readyCount || 0,
        approved: approvedCount || 0,
        rejected: rejectedCount || 0,
        total: count || 0,
      },
    });
  } catch (err) {
    console.error('Error fetching AI drafts:', err);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service, profile, user } = auth;
    const body = await request.json().catch(() => ({}));
    const { action } = body;

    if (action === 'queue_rewritten_feed_item') {
      const sourceName = typeof body.sourceName === 'string' ? body.sourceName.trim().slice(0, 200) : '';
      const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
      const sourceTitle = typeof body.title === 'string' ? sanitizeHeadline(body.title).slice(0, 300) : '';
      const summary = typeof body.summary === 'string'
        ? stripExternalSourcesFromText(body.summary)
            .replace(/<\/(?:p|h[1-6]|li|div|blockquote)>/gi, '\n\n')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/[ \t]+/g, ' ')
            .replace(/\n[ \t]+/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
            .slice(0, 20_000)
        : '';
      const category = typeof body.category === 'string' ? body.category.trim().slice(0, 100) : '';
      const district = typeof body.district === 'string' ? body.district.trim().slice(0, 100).toLowerCase() : null;
      const publishedAt = body.publishedAt ? new Date(body.publishedAt) : new Date();

      if (!sourceName || !sourceTitle || !summary) {
        return Response.json({ error: 'Source name, rewritten title, and summary are required.' }, { status: 400 });
      }
      if (Number.isNaN(publishedAt.getTime())) {
        return Response.json({ error: 'The source publication date is invalid.' }, { status: 400 });
      }

      const sourceUrlCheck = validateSourceUrl(sourceUrl);
      if (!sourceUrlCheck.isValid) {
        return Response.json({ error: `Invalid source URL: ${sourceUrlCheck.error}` }, { status: 400 });
      }

      const { data: settingsRow } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      const freshnessHours = normalizeNewsFreshnessHours(settingsRow?.value?.freshness_hours);
      if (!isNewsWithinFreshnessWindow(publishedAt, freshnessHours)) {
        return Response.json({
          error: `This story is outside the current ${freshnessHours}-hour freshness window and cannot be added to Rewrite News.`,
        }, { status: 409 });
      }
      const autoApprovalEnabled = Boolean(settingsRow?.value?.auto_publish_enabled);
      const delayMinutes = resolveAutoPublishDelayMinutes(settingsRow?.value);
      const aiEvaluation = runAutomaticAiChecks({
        headline: sourceTitle,
        summary,
        category: category || 'Local News',
        district,
        claims: [],
        sourceUrl: sourceUrlCheck.normalizedUrl,
        rawSourceTitle: typeof body.rawTitle === 'string' ? body.rawTitle : sourceTitle,
        isAiRewritten: true,
      });
      const scheduledLiveAt =
        autoApprovalEnabled && aiEvaluation.passed
          ? new Date(Date.now() + delayMinutes * 60 * 1000)
          : null;

      const rawSourceTitle = typeof body.rawTitle === 'string' ? body.rawTitle : '';
      const rawSourceSummary = typeof body.rawSummary === 'string' ? body.rawSummary : '';
      const fingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: true,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const dupCheck = areStoriesDuplicate(
        {
          title: sourceTitle,
          rawTitle: rawSourceTitle,
          body: `${summary} ${rawSourceSummary}`,
          sourceUrl: sourceUrlCheck.normalizedUrl,
        },
        fingerprints.records,
        fingerprints.urls
      );
      if (dupCheck.duplicate) {
        const label = dupCheck.matchedSource === 'draft' ? 'queued or rejected' : 'published';
        return Response.json({
          error: `Duplicate blocked: this story matches an already ${label} story ("${String(dupCheck.matchedTitle || '').slice(0, 180)}").`,
          duplicate: { title: dupCheck.matchedTitle || sourceTitle, location: label, reason: dupCheck.reason },
        }, { status: 409 });
      }

      const claims = {
        gemini_rewritten: true,
        ai_converted: true,
        ai_rewrite_success: true,
        engine_used: 'gemini_required_rewrite',
        ...(typeof body.excerpt === 'string' && body.excerpt.trim()
          ? { excerpt: buildPlainTextExcerpt(stripLeadingDateline(stripExternalSourcesFromText(body.excerpt)), 320) }
          : {}),
        raw_source_title: typeof body.rawTitle === 'string' ? body.rawTitle.slice(0, 300) : null,
        raw_source_summary: typeof body.rawSummary === 'string' ? body.rawSummary.slice(0, 5000) : null,
        ai_evaluation: aiEvaluation,
        auto_approved: Boolean(scheduledLiveAt),
        scheduled_live_at: scheduledLiveAt?.toISOString() || null,
        delay_minutes: scheduledLiveAt ? delayMinutes : null,
        manual_review_required: !scheduledLiveAt,
        ...(scheduledLiveAt ? {
          auto_approval_email_required: true,
          auto_approval_email_sent: false,
        } : {}),
      };
      const draftPayload = {
        source_name: sourceName,
        source_url: sourceUrlCheck.normalizedUrl,
        source_title: sourceTitle,
        published_at: publishedAt.toISOString(),
        summary,
        category: category || 'Local News',
        district,
        tags: [],
        claims,
        status: scheduledLiveAt ? 'pending' : 'ready',
      };
      const { data: draft, error: insertError } = await service
        .from('ai_drafts')
        .insert(draftPayload)
        .select('id')
        .single();

      if (insertError) {
        console.error('Error adding rewritten feed item to queue:', insertError);
        if (insertError.code === '23505') {
          return Response.json({ error: 'This story is already in Rewrite News.' }, { status: 409 });
        }
        return Response.json({ error: 'Failed to add rewritten story to Rewrite News.' }, { status: 500 });
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.created_from_feed',
        target_type: 'ai_draft',
        target_id: draft.id,
        result: 'success',
        reason: 'Story rewritten with Gemini from News Latest',
        ...auth.auditContext,
      });

      let approvalEmailSent = false;
      if (scheduledLiveAt) {
        try {
          approvalEmailSent = await sendAutoApprovedEmailAlert({
            articleId: draft.id,
            headline: sourceTitle,
            summary: summary.slice(0, 1000),
            category: category || 'Local News',
            scope: district ? 'Regional' : category.toLowerCase().includes('international') ? 'International' : 'National',
            division: district ? 'Jammu & Kashmir' : 'National',
            district,
            platform: 'News Latest — Gemini Rewrite',
            sourceName,
            sourceUrl: sourceUrlCheck.normalizedUrl,
            scheduledLiveAt,
            delayMinutes,
            dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
          }, { service });
        } catch (emailError) {
          console.error('Failed to send scheduled auto-publish email alert:', emailError);
        }

        const nextClaims = {
          ...claims,
          auto_approval_email_required: false,
          auto_approval_email_sent: approvalEmailSent,
          ...(approvalEmailSent
            ? { auto_approval_email_sent_at: new Date().toISOString() }
            : { auto_approval_email_failed: true }),
        };
        const { error: emailStateError } = await service
          .from('ai_drafts')
          .update({ claims: nextClaims })
          .eq('id', draft.id);
        if (emailStateError) {
          console.warn('Could not record auto-approval email state:', emailStateError);
        }
      }

      return Response.json({
        success: true,
        draftId: draft.id,
        autoApproved: Boolean(scheduledLiveAt),
        approvalEmailSent: scheduledLiveAt ? approvalEmailSent : null,
        scheduledLiveAt: scheduledLiveAt?.toISOString() || null,
        message: scheduledLiveAt
          ? approvalEmailSent
            ? `Gemini rewrite scheduled for auto-publish in ${delayMinutes} minute${delayMinutes === 1 ? '' : 's'}. Review/cancel email sent.`
            : `Gemini rewrite scheduled for auto-publish in ${delayMinutes} minute${delayMinutes === 1 ? '' : 's'} (email alert could not be sent).`
          : 'Gemini rewrite added to Rewrite News (Gemini Done) for editorial review.',
      }, { status: 201 });
    }

    // Sub-action: Scan Live Wires into News Latest & Gemini-rewrite fresh stories into Rewrite News (Gemini Done) / Auto-approving
    if (action === 'sync') {
      const requestedLimit = Number(body.limit);
      const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(10, requestedLimit) : 5;
      const scanResult = await scanLiveWiresIntoRewriteNews(service, limit);
      return Response.json({
        success: true,
        message: scanResult.messages[0] || `Gemini-rewrote ${scanResult.queuedToRewrite} fresh stories.`,
        result: {
          made: scanResult.queuedToRewrite,
          autoApproved: scanResult.autoApproved,
          heldForReview: scanResult.heldForReview,
          failed: scanResult.failed,
          skipped: scanResult.skippedDuplicate + scanResult.skippedStale,
          errors: scanResult.feedErrors,
          refreshedCount: scanResult.refreshedCount,
        },
        scanResult,
      });
    }

    if (action === 'process_news_latest_auto_approval') {
      const result = await processNewsLatestAutoApproval(service, 1);
      return Response.json({ success: true, ...result });
    }

    // Resolve Reviewer Name
    const { data: profileRecord } = await service
      .from('profiles')
      .select('display_name')
      .eq('id', profile.id)
      .maybeSingle();

    const reviewerName =
      profileRecord?.display_name?.trim() || user.email?.split('@')[0] || 'KJCPL Editor';

    // Sub-action: Toggle Auto-Post to Facebook on AI publish
    if (action === 'toggle_auto_fb') {
      const enabled = Boolean(body.enabled);
      const { data: existingFb } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'facebook_settings')
        .maybeSingle();

      const mergedFb = {
        ...(existingFb?.value && typeof existingFb.value === 'object' ? existingFb.value : {}),
        auto_post_enabled: enabled,
      };

      await service.from('site_settings').upsert({
        key: 'facebook_settings',
        value: mergedFb,
        updated_at: new Date().toISOString(),
        updated_by: profile.id,
      });

      return Response.json({
        success: true,
        enabled,
        message: enabled
          ? '📘 Auto-Post to Facebook ENABLED: AI-published stories will automatically post to your Facebook Page!'
          : '📘 Auto-Post to Facebook DISABLED.',
      });
    }

    // Sub-action: Toggle Offline Auto-Approval Mode in site_settings
    if (action === 'toggle_auto_approval') {
      const enabled = Boolean(body.enabled);
      const { data: existing, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Could not read newsroom auto-approval settings:', settingsError);
        return Response.json({ error: 'Could not load auto-approval settings.' }, { status: 500 });
      }

      const rawInterval = Number(body.intervalMinutes ?? body.interval_minutes);
      const intervalMinutes = Number.isFinite(rawInterval)
        ? Math.max(1, Math.min(1440, Math.round(rawInterval)))
        : resolveAutoApproveIntervalMinutes(existing?.value);
      const rawDelay = Number(body.delayMinutes ?? body.auto_publish_delay_minutes);
      const delayMinutes = Number.isFinite(rawDelay)
        ? Math.max(1, Math.min(1440, Math.round(rawDelay)))
        : resolveAutoPublishDelayMinutes(existing?.value);

      const mergedValue = {
        ...(existing?.value || {}),
        auto_publish_enabled: enabled,
        interval_minutes: intervalMinutes,
        auto_publish_delay_minutes: delayMinutes,
      };

      const { error: saveError } = await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: mergedValue,
        description: 'Newsroom YouTube Autonomous Surveillance Auto-Pilot schedule configuration, beat quotas and auto-publish',
        updated_at: new Date().toISOString(),
        updated_by: profile.id,
      });
      if (saveError) {
        console.error('Could not save newsroom auto-approval setting:', saveError);
        return Response.json({ error: 'Could not save auto-approval mode.' }, { status: 500 });
      }

      const { error: auditError } = await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: enabled ? 'ai_drafts.auto_approval_enabled' : 'ai_drafts.auto_approval_disabled',
        target_type: 'site_settings',
        result: 'success',
        details: { reviewer_name: reviewerName, enabled, intervalMinutes, delayMinutes },
        ...auth.auditContext,
      });
      if (auditError) {
        console.warn('Auto-approval changed but its audit event could not be saved:', auditError);
      }

      return Response.json({
        success: true,
        enabled,
        intervalMinutes,
        delayMinutes,
        message: enabled
          ? `⚡ Autonomous Auto-Approval ENABLED (scans every ${intervalMinutes}m, publishes after ${delayMinutes}m safety countdown).`
          : '✋ Manual Review Mode ENABLED: Stories wait in Rewrite News (Gemini Done) for your manual review and approval.',
      });
    }

    // Sub-action: Update User-Controlled Auto-Approve Timing (Take Interval & Countdown Wait)
    if (action === 'update_auto_approve_schedule') {
      const { data: existing, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        return Response.json({ error: 'Could not load auto-approval schedule.' }, { status: 500 });
      }

      const rawInterval = body.intervalMinutes !== undefined || body.interval_minutes !== undefined
        ? Number(body.intervalMinutes ?? body.interval_minutes)
        : undefined;
      if (rawInterval !== undefined && (!Number.isFinite(rawInterval) || rawInterval < 1 || rawInterval > 1440)) {
        return Response.json({ error: 'Scan & take interval must be between 1 and 1440 minutes.' }, { status: 400 });
      }

      const rawDelay = body.delayMinutes !== undefined || body.auto_publish_delay_minutes !== undefined
        ? Number(body.delayMinutes ?? body.auto_publish_delay_minutes)
        : undefined;
      if (rawDelay !== undefined && (!Number.isFinite(rawDelay) || rawDelay < 1 || rawDelay > 1440)) {
        return Response.json({ error: 'Auto-approve countdown delay must be between 1 and 1440 minutes.' }, { status: 400 });
      }

      const intervalMinutes = rawInterval !== undefined
        ? Math.round(rawInterval)
        : resolveAutoApproveIntervalMinutes(existing?.value);
      const delayMinutes = rawDelay !== undefined
        ? Math.round(rawDelay)
        : resolveAutoPublishDelayMinutes(existing?.value);

      const baseScanIso =
        (typeof existing?.value?.last_scan_at === 'string' && Number.isFinite(Date.parse(existing.value.last_scan_at))
          ? existing.value.last_scan_at
          : null) ||
        new Date().toISOString();
      const computedNextIso = new Date(Date.parse(baseScanIso) + intervalMinutes * 60 * 1000).toISOString();

      const mergedValue = {
        ...(existing?.value || {}),
        interval_minutes: intervalMinutes,
        auto_publish_delay_minutes: delayMinutes,
        last_scan_at: baseScanIso,
        next_scan_at: computedNextIso,
      };

      const { error: saveError } = await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: mergedValue,
        description: 'Newsroom YouTube Autonomous Surveillance Auto-Pilot schedule configuration, beat quotas and auto-publish',
        updated_at: new Date().toISOString(),
        updated_by: profile.id,
      });
      if (saveError) {
        return Response.json({ error: 'Could not save auto-approval timing.' }, { status: 500 });
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_drafts.auto_approval_schedule_updated',
        target_type: 'site_settings',
        result: 'success',
        details: { reviewer_name: reviewerName, intervalMinutes, delayMinutes },
        ...auth.auditContext,
      });

      const formatDuration = (mins: number) =>
        mins >= 60 && mins % 60 === 0
          ? `${mins / 60} ${mins === 60 ? 'hour' : 'hours'}`
          : `${mins} min${mins === 1 ? '' : 's'}`;

      return Response.json({
        success: true,
        intervalMinutes,
        delayMinutes,
        lastAutoScanAt: baseScanIso,
        nextAutoScanAt: computedNextIso,
        message: `Auto-approve schedule saved: take live news every ${formatDuration(intervalMinutes)}, publish countdown ${formatDuration(delayMinutes)}.`,
      });
    }

    // Sub-action: Process due Auto-approving stories live to AI History + website, and move unscheduled Rewrite News stories through Gemini -> Auto-approving
    if (action === 'run_auto_approve_batch') {
      const dueDraftsResult = await processDueAiDrafts(service);
      const batchLimit = Math.min(10, Math.max(1, Number(body.limit) || 5));
      const { data: freshnessSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      const freshnessHours = normalizeNewsFreshnessHours(freshnessSettings?.value?.freshness_hours);
      const delayMinutes = resolveAutoPublishDelayMinutes(freshnessSettings?.value);
      const freshnessCutoffIso = new Date(Date.now() - freshnessHours * 60 * 60 * 1000).toISOString();

      const [{ data: readyDrafts }, { data: pend }] = await Promise.all([
        service
          .from('ai_drafts')
          .select('*')
          .eq('status', 'ready')
          .or(`published_at.gte.${freshnessCutoffIso},and(published_at.is.null,created_at.gte.${freshnessCutoffIso})`)
          .order('created_at', { ascending: false })
          .limit(batchLimit),
        service
          .from('ai_drafts')
          .select('*')
          .eq('status', 'pending')
          .or(`published_at.gte.${freshnessCutoffIso},and(published_at.is.null,created_at.gte.${freshnessCutoffIso})`)
          .order('created_at', { ascending: false })
          .limit(Math.min(50, batchLimit * 3)),
      ]);

      const unscheduledPending = (pend || []).filter((draft: any) => {
        const claims = draft.claims;
        if (!claims || typeof claims !== 'object' || Array.isArray(claims)) return true;
        if (claims.manual_review_required || claims.ai_evaluation?.passed === false) return false;
        return !(claims.auto_approved && claims.scheduled_live_at);
      });
      const unscheduledReady = (readyDrafts || []).filter((draft: any) => {
        const claims = draft.claims;
        if (claims?.manual_review_required || claims?.ai_evaluation?.passed === false) return false;
        return !(claims?.auto_approved && claims?.scheduled_live_at);
      });

      const queue = [...unscheduledReady, ...unscheduledPending].slice(0, batchLimit);
      if (queue.length === 0) {
        return Response.json({
          success: true,
          scheduledCount: 0,
          publishedCount: dueDraftsResult.published,
          duePublishedCount: dueDraftsResult.published,
          skippedCount: 0,
          message: dueDraftsResult.published > 0
            ? `⚡ Published ${dueDraftsResult.published} scheduled story/stories live to website.`
            : 'No Rewrite News stories waiting for Auto-approving.',
        });
      }

      const fingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: true,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const knownRecords: ExistingStoryRecord[] = [...fingerprints.records];
      const knownUrls = fingerprints.urls;
      const stagedTitles: string[] = [];

      let scheduledCount = 0;
      let skippedCount = 0;
      const scheduledDraftIds: string[] = [];
      const batchAlertItems: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];
      const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);

      for (const d of queue) {
        try {
          if (!isNewsWithinFreshnessWindow(d.published_at || d.created_at, freshnessHours)) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: `Auto-Skipped (>${freshnessHours}h Freshness Window)` })
              .eq('id', d.id);
            skippedCount++;
            continue;
          }

          const dUrl = typeof d.source_url === 'string' ? d.source_url.trim() : '';
          const canonDUrl = canonicalizeSourceUrl(dUrl);
          const existingClaims = d.claims && typeof d.claims === 'object' && !Array.isArray(d.claims) ? d.claims : {};
          const cleanTitle = sanitizeHeadline((d.source_title || '').trim());
          const recordsExcludingSelf = knownRecords.filter((rec) => rec.id !== d.id);
          const preDup = areStoriesDuplicate(
            {
              title: cleanTitle,
              rawTitle: typeof existingClaims.raw_source_title === 'string' ? existingClaims.raw_source_title : undefined,
              body: d.summary || '',
              sourceUrl: dUrl,
            },
            recordsExcludingSelf,
          );
          if (preDup.duplicate) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            skippedCount++;
            continue;
          }

          let finalTitle = cleanTitle;
          let finalBody = stripExternalSourcesFromText((d.summary || cleanTitle).trim());
          let finalExcerpt = typeof existingClaims.excerpt === 'string'
            ? stripLeadingDateline(stripExternalSourcesFromText(existingClaims.excerpt))
            : '';
          let finalHi = d.summary_hi;
          let finalUr = d.summary_ur;
          let finalCategory = d.category || 'Local News';
          let finalDistrict = d.district || null;

          const bodyWordCount = finalBody.split(/\s+/).filter(Boolean).length;
          const bodySentenceCount = countNarrativeSentences(finalBody);
          const needsEnrichedRewrite =
            existingClaims.ai_rewrite_success !== true ||
            bodyWordCount < 100 ||
            bodySentenceCount < 7 ||
            !finalExcerpt;

          if (needsEnrichedRewrite) {
            const enrichedSource = await fetchSourceArticleContext(d.source_url, finalBody);
            const rewritten = await rewriteNewsWithGemini({
              title: finalTitle,
              excerpt: finalExcerpt || finalBody,
              content: enrichedSource,
              category: finalCategory,
              district: finalDistrict,
              maxDurationMs: 25_000,
              minSentences: 7,
              maxSentences: 15,
              existingRecentTitles: [...fingerprints.recentTitles, ...stagedTitles],
            });
            finalTitle = sanitizeHeadline(rewritten.title);
            finalBody = stripExternalSourcesFromText(rewritten.content);
            finalExcerpt = stripLeadingDateline(stripExternalSourcesFromText(rewritten.excerpt));
            finalCategory = rewritten.suggestedCategory || finalCategory;
            finalDistrict = rewritten.suggestedDistrict || finalDistrict;

            const postDup = areStoriesDuplicate(
              {
                title: finalTitle,
                rawTitle: cleanTitle,
                body: finalBody,
                sourceUrl: dUrl,
              },
              recordsExcludingSelf
            );
            if (postDup.duplicate) {
              await service
                .from('ai_drafts')
                .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
                .eq('id', d.id);
              skippedCount++;
              continue;
            }
          }

          const geoResult = classifyNewsGeographicalScope(
            finalTitle,
            finalBody,
            d.source_name || '',
            finalCategory,
            d.source_url
          );
          const canonicalCat = getCanonicalCategory(geoResult.category);
          const aiEvaluation = runAutomaticAiChecks({
            headline: finalTitle,
            summary: finalBody,
            category: canonicalCat.name,
            district: geoResult.district || finalDistrict,
            claims: [],
            sourceUrl: d.source_url,
            rawSourceTitle: existingClaims.raw_source_title || d.source_title,
            isAiRewritten: true,
          });

          if (!aiEvaluation.passed) {
            await service
              .from('ai_drafts')
              .update({
                source_title: finalTitle,
                summary: finalBody,
                category: canonicalCat.name,
                district: geoResult.district || finalDistrict || null,
                status: 'ready',
                claims: {
                  ...existingClaims,
                  ...(finalExcerpt ? { excerpt: finalExcerpt } : {}),
                  ai_rewrite_success: true,
                  ai_converted: true,
                  manual_review_required: true,
                  ai_evaluation: aiEvaluation,
                },
              })
              .eq('id', d.id);
            skippedCount++;
            continue;
          }

          const nextClaims = {
            ...existingClaims,
            ...(finalExcerpt ? { excerpt: finalExcerpt } : {}),
            ai_converted: true,
            ai_rewrite_success: true,
            engine_used: 'gemini_required_rewrite',
            ai_evaluation: aiEvaluation,
            auto_approved: true,
            scheduled_live_at: scheduledLiveAt.toISOString(),
            delay_minutes: delayMinutes,
            manual_review_required: false,
            auto_approval_email_required: true,
            auto_approval_email_sent: false,
          };

          const { error: schedErr } = await service
            .from('ai_drafts')
            .update({
              source_title: finalTitle,
              summary: finalBody,
              summary_hi: finalHi,
              summary_ur: finalUr,
              category: canonicalCat.name,
              district: (geoResult.district || finalDistrict || null)?.toLowerCase() || null,
              status: 'pending',
              claims: nextClaims,
            })
            .eq('id', d.id);

          if (schedErr) {
            skippedCount++;
            continue;
          }

          if (canonDUrl) knownUrls.add(canonDUrl);
          knownRecords.push({
            id: d.id,
            source: 'staged',
            title: finalTitle,
            rawTitle: cleanTitle,
            body: finalBody,
            sourceUrl: dUrl,
          });
          stagedTitles.push(finalTitle);
          scheduledDraftIds.push(d.id);
          batchAlertItems.push({
            articleId: d.id,
            headline: finalTitle,
            summary: finalBody.slice(0, 1000),
            category: canonicalCat.name,
            scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
            division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
            district: (geoResult.district || finalDistrict || null)?.toLowerCase() || null,
            platform: d.source_name || 'Rewrite News — Gemini',
            sourceName: d.source_name || 'Newsroom Desk',
            sourceUrl: d.source_url,
            scheduledLiveAt,
            delayMinutes,
            dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
          });
          scheduledCount++;
        } catch (err) {
          if (err instanceof DuplicateTopicError) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
          } else {
            console.warn('[AutoApproveBatch] Could not rewrite/schedule draft', d.id, err);
          }
          skippedCount++;
        }
      }

      let emailSent = false;
      if (batchAlertItems.length > 0) {
        emailSent = await sendBatchAutoApprovedDigestEmail({
          articles: batchAlertItems,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
        }).catch((mailErr) => {
          console.warn('[AutoApproveBatch] Batch digest email error:', mailErr);
          return false;
        });

        await recordScheduledEmailOutcome(service, scheduledDraftIds, emailSent);
      }

      const publishedCount = dueDraftsResult.published;
      const effectiveScheduled = scheduledCount;
      return Response.json({
        success: true,
        scheduledCount: effectiveScheduled,
        publishedCount,
        duePublishedCount: publishedCount,
        skippedCount,
        message: publishedCount > 0 || effectiveScheduled > 0
          ? `⚡ ${publishedCount > 0 ? `Published ${publishedCount} live to website` : ''}${publishedCount > 0 && effectiveScheduled > 0 ? '; ' : ''}${effectiveScheduled > 0 ? `Scheduled ${effectiveScheduled} into Auto-approving (${delayMinutes}m countdown)` : ''}${!emailSent && effectiveScheduled > 0 ? ' (email alert failed)' : ''}.`
          : 'No eligible Rewrite News stories were scheduled.',
      });
    }

    // Action: Convert with Gemini (Rewrite, Multilingual, Duplicate Check, Image Mapping -> Ready for approval)
    if (action === 'convert_with_gemini') {
      const draftId = body.draftId;
      if (!draftId) {
        return Response.json({ error: 'draftId is required.' }, { status: 400 });
      }

      const { data: draft, error: fetchErr } = await service
        .from('ai_drafts')
        .select('*')
        .eq('id', draftId)
        .single();

      if (fetchErr || !draft) {
        return Response.json({ error: 'Draft not found.' }, { status: 404 });
      }

      // 1. Check duplicate against articles and drafts in DB
      const dupFingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: true,
        ignoreDraftId: draft.id,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const dupPreCheck = areStoriesDuplicate(
        {
          title: draft.source_title,
          body: draft.summary || '',
          sourceUrl: draft.source_url,
        },
        dupFingerprints.records,
        dupFingerprints.urls
      );
      const isDuplicate = dupPreCheck.duplicate;
      const matchedDuplicateTitle: string | null = dupPreCheck.matchedTitle || null;

      // 2. Determine geographic scope with strict 3-tier classifier
      // - Local News: J&K districts (Srinagar, Jammu, Doda, Kishtwar, Bhaderwah, etc.) and civic problems.
      // - National News: Rest of India outside J&K.
      // - International News: Outside India.
      const geoClassification = classifyNewsGeographicalScope(
        draft.source_title,
        draft.summary || '',
        draft.source_name,
        draft.category
      );
      const isInternational = geoClassification.scope === 'International';
      const isNational = geoClassification.scope === 'National';

      const cleanRawInputSummary = (draft.summary || draft.source_title || '')
        .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/(?:^[A-Z\s&/]+—\s*)?(?:ground reports and official communications indicate that\s*)+/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      // Synthesize & rewrite with Gemini (fresh, simple, authoritative language)
      const prompt = `You are a senior investigative journalist writing for KJCPL Newsroom (Jammu & Kashmir).
Convert and rewrite the following news report into an IN-DEPTH, ORIGINAL, captivating news dispatch.

STRICT EDITORIAL RULES:
1. HEADLINE: Create a fresh, compelling, 100% original English headline in active voice using stronger, sharper journalistic words. Never copy verbatim.
2. ZERO COMPETITOR & ZERO BYLINE INTEGRITY: Look 100% like KJCPL Ground Bureau wrote it. NEVER mention external newspapers or wires (e.g. Greater Kashmir, Daily Excelsior, Tribune, PTI, ANI, BBC) or external journalist bylines (e.g. "writes Frank Gardner"). Attribute directly to primary officials, authorities, or on-ground observers.
3. SEMANTIC RE-IMAGINING & DEEP PARAPHRASING (SAME MEANING, DIFFERENT WORDS):
   - Comprehend the core factual meaning deeply, then express the same facts using completely new sentence structures, elevated vocabulary, and natural journalistic phrasing.
   - Example: If the source wire says "He is going to Jammu", understand the meaning and write: "They may have to travel to Jammu" or "Arrangements are underway for transit to Jammu."
   - Never mirror the grammatical syntax of the input wire. Shift clause order, expand context, and write in clear, authoritative English so everyday readers understand easily.
4. IN-DEPTH 3-TO-4 PARAGRAPH ARTICLE BODY (MINIMUM 250 TO 400 WORDS):
   - You MUST write a rich, multi-paragraph news article (NOT just 1 or 2 lines!).
   - Even if the input wire text is very short (1-2 sentences), expand it thoroughly with the full military, political, or administrative context, background history, statements, and future outlook.
   - Paragraph 1: Start immediately with an ALL-CAPS dateline ("GLOBAL DESK — ...", "NEW DELHI — ...", "SRINAGAR — ...", "JAMMU — ...", "DODA — ..."). State the breaking core event clearly.
   - Paragraph 2: Factual depth, numbers, military/legal provisions, operational details, or ground actions in flowing prose.
   - Paragraph 3: Official statements, geopolitical/civic context, and expert or diplomatic assessments.
   - Paragraph 4: Future outlook, public impact, and strategic implications.
   - Separate paragraphs cleanly with double newlines (\\n\\n).
5. LEAD SUMMARY / EXCERPT:
   - Provide a clean, punchy 2-to-3 sentence lead excerpt (40 to 60 words) highlighting the core development for previews.
6. CATEGORY & SCOPE:
   - If the story is outside India -> category MUST BE "International". Dateline must be "GLOBAL DESK —" or foreign capital.
   - If the story is in India outside Jammu & Kashmir -> category MUST BE "National". Dateline must be "NEW DELHI —" or capital city.
   - If the story is in Jammu & Kashmir or Ladakh -> category MUST BE "Local News". Dateline must be the J&K district (e.g. "SRINAGAR —", "DODA —").
7. MULTILINGUAL OUTPUT:
   - "summary_hi": Full professional Hindi translation of the complete multi-paragraph article in Devanagari script.
   - "summary_ur": Full professional Urdu translation of the complete multi-paragraph article in Nastaliq script.
8. CLAIMS:
   - "claims": Array of 3 to 5 verified factual sentences.

Input Title: ${draft.source_title}
Input Content: ${cleanRawInputSummary || draft.source_title}

Return valid JSON with keys: "headline", "excerpt", "summary", "category", "district", "tags", "claims", "summary_hi", "summary_ur".`;

      const stripHtmlNoise = (val: string) =>
        stripExternalSourcesFromText(
          (val || '')
            .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        );

      let convertedHeadline = draft.source_title;
      let convertedSummary = cleanRawInputSummary || draft.summary;
      let convertedExcerpt = (cleanRawInputSummary || draft.summary || '').slice(0, 200).trim();
      let convertedHi = draft.summary_hi;
      let convertedUr = draft.summary_ur;
      let convertedCategory = geoClassification.category;
      let convertedDistrict = geoClassification.district || draft.district;
      let convertedTags = draft.tags || [];
      let convertedClaims = Array.isArray(draft.claims) ? draft.claims : [];

      const applyParsedAiOutput = (parsed: any) => {
        const aiHeadline = sanitizeHeadline(typeof parsed.headline === 'string' ? parsed.headline : '');
        const aiSummary = stripHtmlNoise(typeof parsed.summary === 'string' ? parsed.summary : '');
        if (
          aiHeadline.length >= 20 &&
          aiSummary.length >= 120 &&
          !isSameLanguageAsSource(draft.source_title || '', aiHeadline) &&
          !isSameLanguageAsSource(cleanRawInputSummary, aiSummary)
        ) {
          convertedHeadline = aiHeadline;
          convertedSummary = aiSummary;
          geminiSucceeded = true;
        }
        if (parsed.excerpt) convertedExcerpt = stripHtmlNoise(parsed.excerpt);
        if (parsed.summary_hi) convertedHi = stripExternalSourcesFromText(parsed.summary_hi);
        if (parsed.summary_ur) convertedUr = stripExternalSourcesFromText(parsed.summary_ur);

        if (parsed.category) {
          const normCat = String(parsed.category).trim().toLowerCase();
          if (normCat.includes('problem') || normCat.includes('civic') || geoClassification.category === 'Problems') {
            convertedCategory = 'Problems';
          } else if (geoClassification.scope === 'Local News') {
            convertedCategory = 'Local News';
          } else if (normCat.includes('internation') || normCat.includes('global') || normCat.includes('world') || isInternational) {
            convertedCategory = 'International';
          } else if (normCat.includes('nation') || isNational) {
            convertedCategory = 'National';
          } else {
            convertedCategory = geoClassification.category;
          }
        }
        if (geoClassification.district) {
          convertedDistrict = geoClassification.district;
        } else if (parsed.district) {
          convertedDistrict = String(parsed.district).toLowerCase();
        }
        if (Array.isArray(parsed.tags)) convertedTags = parsed.tags;
        if (Array.isArray(parsed.claims)) convertedClaims = parsed.claims;
      };

      const keys = getOrderedKeyCascade();
      let geminiSucceeded = false;
      for (const key of keys) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${key}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { responseMimeType: 'application/json' },
              }),
              signal: AbortSignal.timeout(18000),
            }
          );
          if (res.ok) {
            const json = await res.json();
            const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) {
              const parsed = JSON.parse(text.replace(/```json|```/g, '').trim());
              applyParsedAiOutput(parsed);
              markKeySuccess(key);
              break;
            }
          } else if (res.status === 429 || res.status === 503) {
            markKeyCooldown(key);
          }
        } catch {
          // Continue to next key
        }
      }

      // OpenRouter free LLM fallback if Gemini keys are exhausted or unavailable
      const openRouterKey = process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_KEY;
      if (!geminiSucceeded && openRouterKey) {
        const models = (process.env.AI_MODELS || 'google/gemini-2.0-flash-exp:free,meta-llama/llama-3.3-70b-instruct:free')
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean);

        for (const model of models.slice(0, 3)) {
          try {
            const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${openRouterKey}`,
              },
              body: JSON.stringify({
                model,
                messages: [{ role: 'user', content: prompt }],
                response_format: { type: 'json_object' },
              }),
              signal: AbortSignal.timeout(20000),
            });
            if (orRes.ok) {
              const orJson = await orRes.json();
              const orText = orJson.choices?.[0]?.message?.content;
              if (orText) {
                const parsed = JSON.parse(orText.replace(/```json|```/g, '').trim());
                applyParsedAiOutput(parsed);
                if (geminiSucceeded) break;
              }
            }
          } catch {
            // Try next model
          }
        }
      }

      if (!geminiSucceeded) {
        return Response.json(
          { error: 'AI could not rewrite this story. It was not moved to approval or published.' },
          { status: 502 }
        );
      }

      const usedEngine = 'ai';
      const geminiErrorMessage: string | null = null;

      // Enforce 0% same-to-same language vs source headline or body
      if (isSameLanguageAsSource(draft.source_title || '', convertedHeadline)) {
        return Response.json({ error: 'AI headline was not sufficiently rewritten.' }, { status: 502 });
      }
      if (isSameLanguageAsSource(cleanRawInputSummary, convertedSummary) || convertedSummary.length < 120) {
        return Response.json({ error: 'AI article body was not sufficiently rewritten.' }, { status: 502 });
      }

      // 3. Recommended Editorial Image with Authentic District Priority
      const thematicImgUrl = selectThematicSocialImage({
        title: convertedHeadline,
        category: convertedCategory,
        district: convertedDistrict,
        content: convertedSummary,
      });

      const recImg = {
        featuredImage: thematicImgUrl,
        badge: convertedDistrict?.toUpperCase() || 'J&K BROADSHEET',
      };

      // 4. Run Automatic AI Checks (Quality, Copyright, Relevance) + AI Originality Guard
      const aiEvaluation = runAutomaticAiChecks({
        headline: convertedHeadline,
        summary: convertedSummary,
        category: convertedCategory,
        district: convertedDistrict,
        claims: convertedClaims,
        sourceUrl: draft.source_url,
        rawSourceTitle: draft.source_title,
        isAiRewritten: true,
      });

      // 5. Check if Auto-Approve switch is ON
      const { data: settingsRow } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const autoApproveOn = Boolean(settingsRow?.value?.auto_publish_enabled);

      const claimsPayload = {
        ai_converted: true,
        engine_used: usedEngine,
        ai_rewrite_success: true,
        gemini_error: geminiErrorMessage,
        is_duplicate: isDuplicate,
        duplicate_matched_title: matchedDuplicateTitle,
        has_image: false,
        featured_image_url: null,
        ai_evaluation: aiEvaluation,
        original_claims: convertedClaims,
        excerpt: convertedExcerpt,
        converted_at: new Date().toISOString(),
      };

      // In Auto-Approve: if duplicate, skip cleanly; otherwise schedule into Auto-approving countdown (with owner review email).
      if (autoApproveOn && isDuplicate) {
        await service
          .from('ai_drafts')
          .update({
            status: 'rejected',
            reviewed_by: 'Auto-Approve (Duplicate Skipped)',
          })
          .eq('id', draft.id);

        return Response.json({
          success: true,
          status: 'rejected',
          message: '⚡ Duplicate story detected — skipped automatically.',
          draftId: draft.id,
        });
      }

      if (autoApproveOn && !isDuplicate && aiEvaluation.passed) {
        const delayMinutes = resolveAutoPublishDelayMinutes(settingsRow?.value);
        const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);
        const scheduledClaims = {
          ...claimsPayload,
          raw_source_title: draft.source_title,
          auto_approved: true,
          scheduled_live_at: scheduledLiveAt.toISOString(),
          delay_minutes: delayMinutes,
          manual_review_required: false,
          auto_approval_email_required: true,
          auto_approval_email_sent: false,
        };

        await service
          .from('ai_drafts')
          .update({
            source_title: convertedHeadline,
            summary: convertedSummary,
            summary_hi: convertedHi,
            summary_ur: convertedUr,
            category: convertedCategory,
            district: convertedDistrict,
            tags: convertedTags,
            claims: scheduledClaims,
            status: 'pending',
          })
          .eq('id', draft.id);

        let emailSent = false;
        try {
          emailSent = await sendAutoApprovedEmailAlert({
            articleId: draft.id,
            headline: convertedHeadline,
            summary: convertedSummary.slice(0, 1000),
            category: convertedCategory || 'Local News',
            scope: isInternational ? 'International' : isNational ? 'National' : 'Regional',
            division: isInternational ? 'International' : isNational ? 'National' : 'Jammu & Kashmir',
            district: convertedDistrict,
            platform: draft.source_name || 'Rewrite News — Gemini',
            sourceName: draft.source_name || 'Newsroom Desk',
            sourceUrl: draft.source_url,
            scheduledLiveAt,
            delayMinutes,
            dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
          }, { service });
        } catch (emailError) {
          console.warn('[ConvertWithGemini] Auto-approval email failed:', emailError);
        }

        const finalClaims = {
          ...scheduledClaims,
          auto_approval_email_required: false,
          auto_approval_email_sent: emailSent,
          ...(emailSent
            ? { auto_approval_email_sent_at: new Date().toISOString() }
            : { auto_approval_email_failed: true }),
        };

        const { data: updatedDraft } = await service
          .from('ai_drafts')
          .update({
            status: 'pending',
            claims: finalClaims,
          })
          .eq('id', draft.id)
          .select('*')
          .single();

        return Response.json({
          success: true,
          status: 'auto_approving',
          message: emailSent
            ? `⚡ Rewritten with Gemini! Moved to Auto-approving (${delayMinutes}m countdown; review email sent).`
            : `⚡ Rewritten with Gemini! Moved to Auto-approving (${delayMinutes}m countdown; email alert failed).`,
          draftId: draft.id,
          draft: updatedDraft || null,
        });
      }

      // Otherwise, move to Ready for approval
      const { data: updatedDraft } = await service
        .from('ai_drafts')
        .update({
          source_title: convertedHeadline,
          summary: convertedSummary,
          summary_hi: convertedHi,
          summary_ur: convertedUr,
          category: convertedCategory,
          district: convertedDistrict,
          tags: convertedTags,
          claims: claimsPayload,
          status: 'ready',
        })
        .eq('id', draft.id)
        .select('*')
        .single();

      return Response.json({
        success: true,
        status: 'ready',
        engineUsed: usedEngine,
        aiRewriteSucceeded: true,
        geminiMessage: geminiErrorMessage,
        message: geminiSucceeded
          ? '✨ Converted with AI! Story moved to Ready for approval.'
          : 'AI rewrite could not be completed. The story was not moved for approval.',
        draftId: draft.id,
        draft: updatedDraft || null,
      });
    }

    // Action: Reopen rejected story back to Ready for approval
    if (action === 'reopen') {
      const draftId = body.draftId;
      await service
        .from('ai_drafts')
        .update({ status: 'ready', reviewed_by: null })
        .eq('id', draftId);

      return Response.json({ success: true, message: 'Story reopened and moved to Ready for approval.' });
    }

    // Action: Delete an AI draft record permanently from ai_drafts
    if (action === 'delete_draft') {
      const draftId = typeof body.draftId === 'string' ? body.draftId.trim() : '';
      if (!draftId) {
        return Response.json({ error: 'Draft ID is required.' }, { status: 400 });
      }
      const { error: deleteErr } = await service.from('ai_drafts').delete().eq('id', draftId);
      if (deleteErr) {
        return Response.json({ error: deleteErr.message || 'Failed to delete draft.' }, { status: 500 });
      }
      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.deleted',
        target_type: 'ai_draft',
        target_id: draftId,
        result: 'success',
        ...auth.auditContext,
      });
      return Response.json({ success: true, message: 'AI draft entry deleted.' });
    }

    // Sub-action: Auto-Approve Pending Drafts (with 5-minute delayed countdown & email alerts)
    if (action === 'auto_approve_all') {
      const { data: freshnessSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      const configuredFreshnessHours = Number(freshnessSettings?.value?.freshness_hours);
      const freshnessHours = Number.isFinite(configuredFreshnessHours)
        ? Math.max(0.08, Math.min(72, configuredFreshnessHours))
        : 6;

      const immediate = body.immediate === true;
      const { data: pendingDrafts, error: fetchAllErr } = await service
        .from('ai_drafts')
        .select('*')
        .in('status', ['pending', 'ready'])
        .or('status.eq.ready,claims->>auto_approved.is.null,claims->>auto_approved.eq.false')
        .order('created_at', { ascending: false })
        .limit(immediate ? 100 : 50);

      if (fetchAllErr || !pendingDrafts || pendingDrafts.length === 0) {
        return Response.json({
          success: true,
          count: 0,
          message: 'No Rewrite News stories found to approve.',
        });
      }

      const fingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: false,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const knownRecords: ExistingStoryRecord[] = [...fingerprints.records];
      const stagedTitles: string[] = [];

      const batchDelayMinutes = resolveAutoPublishDelayMinutes(freshnessSettings?.value);
      let scheduledCount = 0;
      let publishedCount = 0;
      let staleCount = 0;
      let failedCount = 0;
      let lastError = '';
      const scheduledTime = new Date(Date.now() + batchDelayMinutes * 60 * 1000);
      const batchAlertItems: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];
      const scheduledDraftEntries: Array<{ id: string; updatedClaims: Record<string, unknown> }> = [];

      for (const d of pendingDrafts) {
        try {
          const existingClaimsObj =
            typeof d.claims === 'object' && d.claims !== null && !Array.isArray(d.claims)
              ? (d.claims as Record<string, unknown>)
              : {};
          if (existingClaimsObj.auto_approved === true && existingClaimsObj.scheduled_live_at) {
            continue;
          }

          if (!immediate && !isNewsWithinFreshnessWindow(d.published_at || d.created_at, freshnessHours)) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: `Auto-Skipped (>${freshnessHours}h Freshness Window)` })
              .eq('id', d.id);
            staleCount++;
            continue;
          }

          const recordsExcludingSelf = knownRecords.filter((rec) => rec.id !== d.id && rec.source === 'article' || (rec.id !== d.id && rec.source === 'staged') || (rec.id !== d.id && rec.status === 'approved'));
          const preDup = areStoriesDuplicate(
            {
              title: d.source_title || '',
              rawTitle: typeof existingClaimsObj.raw_source_title === 'string' ? existingClaimsObj.raw_source_title : undefined,
              body: d.summary || '',
              sourceUrl: d.source_url,
            },
            recordsExcludingSelf
          );
          if (preDup.duplicate) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            staleCount++;
            continue;
          }

          let title = sanitizeHeadline((d.source_title || '').trim());
          const hasNonLatin = /[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(title);
          let origTitle: string | null = null;
          if (hasNonLatin) {
            origTitle = title;
            if (d.summary && !/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(d.summary)) {
              const firstSent = d.summary.split(/[.?!]\s+/)[0]?.trim();
              title = firstSent && firstSent.length >= 15 ? sanitizeHeadline(firstSent) : 'National News Dispatch';
            } else {
              title = 'National News Bureau Dispatch';
            }
          }

          let summary = stripExternalSourcesFromText((d.summary || '').trim());
          let leadExcerpt = typeof existingClaimsObj.excerpt === 'string'
            ? stripLeadingDateline(stripExternalSourcesFromText(existingClaimsObj.excerpt))
            : '';
          const wordCount = summary.split(/\s+/).filter(Boolean).length;
          const sentenceCount = countNarrativeSentences(summary);
          const hasGeminiRewrite =
            existingClaimsObj.ai_rewrite_success === true ||
            existingClaimsObj.ai_converted === true ||
            existingClaimsObj.gemini_rewritten === true;
          const alreadyGeminiRewritten =
            hasGeminiRewrite &&
            wordCount >= 100 &&
            sentenceCount >= 7 &&
            leadExcerpt.length >= 20 &&
            Boolean(title);

          if (!alreadyGeminiRewritten) {
            const enrichedSource = await fetchSourceArticleContext(d.source_url, summary || title);
            const rewritten = await rewriteNewsWithGemini({
              title,
              excerpt: leadExcerpt || summary,
              content: enrichedSource,
              category: d.category,
              district: d.district,
              minSentences: 7,
              maxSentences: 15,
              existingRecentTitles: [...fingerprints.recentTitles, ...stagedTitles],
            });
            title = rewritten.title;
            summary = rewritten.content;
            leadExcerpt = stripLeadingDateline(stripExternalSourcesFromText(rewritten.excerpt));
          }

          const postDup = areStoriesDuplicate(
            {
              title,
              rawTitle: d.source_title || undefined,
              body: summary,
              sourceUrl: d.source_url,
            },
            recordsExcludingSelf
          );
          if (postDup.duplicate) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            staleCount++;
            continue;
          }
          const geoResult = classifyNewsGeographicalScope(
            title,
            summary,
            d.source_name,
            d.category
          );
          const rawCat = geoResult.category;
          const canonicalCat = getCanonicalCategory(rawCat);

          if (immediate) {
            const { data: catRecord } = await service
              .from('categories')
              .select('id')
              .eq('slug', canonicalCat.slug)
              .maybeSingle();

            const fullContent = sanitizeDateline(summary.trim(), geoResult.dateline, geoResult.scope);
            const cleanExcerpt = buildPlainTextExcerpt(
              leadExcerpt.length >= 20 ? leadExcerpt : stripLeadingDateline(fullContent),
              320
            );
            const finalDistrict = (geoResult.district || d.district) ? String(geoResult.district || d.district).toLowerCase() : null;
            const slug = `${generateSlug(title)}-${Date.now().toString(36).slice(-4)}-${publishedCount}`;
            const nowIso = new Date().toISOString();

            // 1. Insert article as draft first to satisfy Supabase articles_integrity_trigger
            const { data: newArt, error: insErr } = await service
              .from('articles')
              .insert({
                title: title.slice(0, 250),
                slug,
                excerpt: cleanExcerpt,
                content: fullContent,
                category: canonicalCat.name,
                category_id: catRecord?.id || null,
                district: finalDistrict,
                status: 'draft',
                author_id: profile.id,
                author_display_name: getCorrespondentForArticle({
                  district: finalDistrict,
                  category: canonicalCat.name,
                  title,
                }),
                source_name: null,
                source_url: d.source_url || null,
                ai_assisted: true,
              })
              .select()
              .single();

            if (insErr || !newArt) {
              failedCount++;
              lastError = insErr?.message || 'Failed to insert draft article.';
              console.error('[AutoApproveAll] Article insert failed for draft', d.id, lastError);
              continue;
            }

            // 2. Transition draft -> review -> published
            const { error: revErr } = await service
              .from('articles')
              .update({ status: 'review', updated_at: nowIso })
              .eq('id', newArt.id);
            if (revErr) {
              failedCount++;
              lastError = revErr.message;
              console.error('[AutoApproveAll] Review transition failed for article', newArt.id, lastError);
              continue;
            }

            const { error: pubErr } = await service
              .from('articles')
              .update({
                status: 'published',
                published_at: nowIso,
                published_by: user.id,
                updated_at: nowIso,
              })
              .eq('id', newArt.id);
            if (pubErr) {
              failedCount++;
              lastError = pubErr.message;
              console.error('[AutoApproveAll] Publish transition failed for article', newArt.id, lastError);
              continue;
            }

            await service.from('article_versions').insert({
              article_id: newArt.id,
              version_number: 1,
              title: title.slice(0, 250),
              excerpt: cleanExcerpt,
              content: fullContent,
              edited_by: profile.id,
            });

            if (d.summary_hi) {
              await service.from('article_translations').insert({
                article_id: newArt.id,
                language_code: 'hi',
                title: (origTitle || title).slice(0, 250),
                excerpt: buildPlainTextExcerpt(String(d.summary_hi), 320),
                content: String(d.summary_hi).trim(),
                status: 'published',
                published_at: nowIso,
                published_by: user.id,
              });
            }

            if (d.summary_ur) {
              await service.from('article_translations').insert({
                article_id: newArt.id,
                language_code: 'ur',
                title: title.slice(0, 250),
                excerpt: buildPlainTextExcerpt(String(d.summary_ur), 320),
                content: String(d.summary_ur).trim(),
                status: 'published',
                published_at: nowIso,
                published_by: user.id,
              });
            }

            await service
              .from('ai_drafts')
              .update({
                status: 'approved',
                source_title: title,
                summary: fullContent,
                claims: {
                  ...existingClaimsObj,
                  ai_converted: true,
                  ai_rewrite_success: true,
                  ...(cleanExcerpt ? { excerpt: cleanExcerpt } : {}),
                },
                reviewed_by: reviewerName || 'Autonomous Auto-Approve AI',
              })
              .eq('id', d.id);

            batchAlertItems.push({
              articleId: newArt.id,
              headline: title,
              summary: summary || title,
              category: canonicalCat.name,
              scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
              division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
              district: geoResult.district ? String(geoResult.district).toLowerCase() : null,
              platform: d.source_name || 'Newsroom Auto-Approval',
              sourceName: d.source_name || 'Newsroom Desk',
              sourceUrl: d.source_url,
              scheduledLiveAt: new Date(nowIso),
              delayMinutes: 0,
              dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
            });

            publishedCount++;
            knownRecords.push({
              id: newArt.id,
              source: 'staged',
              title,
              rawTitle: d.source_title,
              body: fullContent,
              sourceUrl: d.source_url,
            });
            stagedTitles.push(title);
          } else {
            // 5-Minute Grace Buffer Mode:
            // Persist rewritten text; hold in Auto-approving only once the owner alert email is confirmed.
            const updatedClaims: Record<string, unknown> = {
              ...(typeof d.claims === 'object' && !Array.isArray(d.claims) ? d.claims : {}),
              ai_converted: true,
              ai_rewrite_success: true,
              ...(leadExcerpt ? { excerpt: buildPlainTextExcerpt(leadExcerpt, 320) } : {}),
              auto_approved: true,
              scheduled_live_at: scheduledTime.toISOString(),
              delay_minutes: batchDelayMinutes,
              manual_review_required: false,
              auto_approval_email_required: true,
              auto_approval_email_sent: false,
              original_claims: Array.isArray(d.claims) ? d.claims : [],
            };

            await service
              .from('ai_drafts')
              .update({
                status: 'pending',
                source_title: title,
                summary,
                category: canonicalCat.name,
                district: geoResult.district || d.district || null,
                claims: updatedClaims,
              })
              .eq('id', d.id);

            scheduledDraftEntries.push({ id: d.id, updatedClaims });

            // Queue for single consolidated batch digest email alert to editor
            batchAlertItems.push({
              articleId: d.id,
              headline: title,
              summary: summary || title,
              category: canonicalCat.name,
              scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
              division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
              district: geoResult.district ? String(geoResult.district).toLowerCase() : null,
              platform: d.source_name || 'Official Wire Surveillance',
              sourceName: d.source_name || 'Wire Dispatch',
              sourceUrl: d.source_url,
              scheduledLiveAt: scheduledTime,
              delayMinutes: batchDelayMinutes,
              dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
            });

            knownRecords.push({
              id: d.id,
              source: 'staged',
              title,
              rawTitle: d.source_title,
              body: summary,
              sourceUrl: d.source_url,
            });
            stagedTitles.push(title);
            scheduledCount++;
          }
        } catch (e) {
          if (e instanceof DuplicateTopicError) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            staleCount++;
          } else {
            failedCount++;
            lastError = e instanceof Error ? e.message : String(e);
            console.error('Failed to auto-approve draft', d.id, e);
          }
        }
      }

      // Dispatch single consolidated digest email if stories were scheduled
      let batchEmailSent = true;
      if (batchAlertItems.length > 0) {
        batchEmailSent = false;
        try {
          batchEmailSent = await sendBatchAutoApprovedDigestEmail({
            articles: batchAlertItems,
            dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
          });
        } catch (mailErr) {
          console.warn('[AutoApproveAll] Batch digest email error:', mailErr);
        }

        if (!immediate && scheduledDraftEntries.length > 0) {
          await recordScheduledEmailOutcome(
            service,
            scheduledDraftEntries.map((entry) => entry.id),
            batchEmailSent
          );
        }
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: immediate ? 'ai_drafts.batch_auto_approved' : 'ai_drafts.batch_scheduled_auto_approve',
        target_type: 'article',
        result: failedCount > 0 && publishedCount === 0 && scheduledCount === 0 ? 'failed' : 'success',
        details: {
          count: immediate ? publishedCount : scheduledCount,
          failedCount,
          lastError: lastError || null,
          reviewer_name: reviewerName,
          immediate,
          batchEmailSent,
        },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        count: immediate ? publishedCount : scheduledCount,
        failedCount,
        lastError: lastError || undefined,
        message: immediate
          ? `Auto-approved and published ${publishedCount} stories live${failedCount ? ` (${failedCount} failed: ${lastError})` : ''}${staleCount ? `; skipped ${staleCount} outside the ${freshnessHours}-hour freshness window` : ''}.`
          : `⚡ Auto-approved ${scheduledCount} stories for publication in ${batchDelayMinutes} minute${batchDelayMinutes === 1 ? '' : 's'}${!batchEmailSent && scheduledDraftEntries.length > 0 ? ' (email alert failed)' : ''}${failedCount ? ` (${failedCount} failed)` : ''}${staleCount ? `; skipped ${staleCount} outside the ${freshnessHours}-hour freshness window` : ''}.`,
      });
    }

    // Sub-action: Convert ALL Rewrite News AI drafts into Draft Articles in one click
    if (action === 'convert_all_to_drafts') {
      const { data: pendingDrafts, error: fetchAllErr } = await service
        .from('ai_drafts')
        .select('*')
        .in('status', ['pending', 'ready'])
        .order('created_at', { ascending: false })
        .limit(50);

      if (fetchAllErr || !pendingDrafts || pendingDrafts.length === 0) {
        return Response.json({
          success: true,
          count: 0,
          message: 'No Rewrite News AI drafts found to convert.',
        });
      }

      let convertedCount = 0;
      for (const d of pendingDrafts) {
        try {
          const existingClaimsObj =
            typeof d.claims === 'object' && d.claims !== null && !Array.isArray(d.claims)
              ? (d.claims as Record<string, unknown>)
              : {};
          if (existingClaimsObj.auto_approved === true && existingClaimsObj.scheduled_live_at) {
            continue;
          }

          let title = sanitizeHeadline((d.source_title || '').trim());
          const hasNonLatin = /[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(title);
          let origTitle: string | null = null;
          if (hasNonLatin) {
            origTitle = title;
            if (d.summary && !/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(d.summary)) {
              const firstSent = d.summary.split(/[.?!]\s+/)[0]?.trim();
              title = firstSent && firstSent.length >= 15 ? sanitizeHeadline(firstSent) : 'National News Dispatch';
            } else {
              title = 'National News Bureau Dispatch';
            }
          }

          let summary = stripExternalSourcesFromText((d.summary || '').trim());
          const geoResult = classifyNewsGeographicalScope(
            title,
            summary,
            d.source_name,
            d.category
          );
          const rawCat = geoResult.category;
          const canonicalCat = getCanonicalCategory(rawCat);

          const { data: catRecord } = await service
            .from('categories')
            .select('id')
            .eq('slug', canonicalCat.slug)
            .maybeSingle();

          const wordCount = summary.split(/\s+/).filter(Boolean).length;
          const sentenceCount = countNarrativeSentences(summary);
          let leadExcerpt = typeof existingClaimsObj.excerpt === 'string'
            ? stripLeadingDateline(stripExternalSourcesFromText(existingClaimsObj.excerpt))
            : '';
          const alreadyGeminiRewritten =
            existingClaimsObj.ai_rewrite_success === true &&
            wordCount >= 100 &&
            sentenceCount >= 7 &&
            leadExcerpt.length >= 20 &&
            Boolean(title);

          let finalTitle = title;
          let fullContent = summary;
          if (!alreadyGeminiRewritten) {
            const enrichedSource = await fetchSourceArticleContext(d.source_url, summary || title);
            const rewritten = await rewriteNewsWithGemini({
              title,
              excerpt: leadExcerpt || summary,
              content: enrichedSource,
              category: canonicalCat.name,
              district: d.district,
              minSentences: 7,
              maxSentences: 15,
            });
            finalTitle = rewritten.title;
            fullContent = rewritten.content;
            leadExcerpt = stripLeadingDateline(stripExternalSourcesFromText(rewritten.excerpt));
          }
          const cleanExcerpt = buildPlainTextExcerpt(
            leadExcerpt || stripLeadingDateline(fullContent),
            320
          );
          const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}-${convertedCount}`;

          const { data: newArt, error: insErr } = await service
            .from('articles')
            .insert({
              title: finalTitle.slice(0, 250),
              slug,
              excerpt: cleanExcerpt,
              content: fullContent,
              category: canonicalCat.name,
              category_id: catRecord?.id || null,
              district: d.district ? String(d.district).toLowerCase() : null,
              status: 'draft',
              author_id: profile.id,
              author_display_name: getCorrespondentForArticle({
                district: d.district ? String(d.district).toLowerCase() : null,
                category: canonicalCat.name,
                title: finalTitle,
              }),
              source_name: null,
              source_url: d.source_url || null,
              ai_assisted: true,
            })
            .select()
            .single();

          if (!insErr && newArt) {
            await service.from('article_versions').insert({
              article_id: newArt.id,
              version_number: 1,
              title: finalTitle.slice(0, 250),
              excerpt: cleanExcerpt,
              content: fullContent,
              edited_by: profile.id,
            });

            await service
              .from('ai_drafts')
              .update({ status: 'approved', reviewed_by: reviewerName })
              .eq('id', d.id);

            convertedCount++;
          }
        } catch (e) {
          console.error('Failed to convert draft', d.id, e);
        }
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_drafts.batch_converted_to_drafts',
        target_type: 'article',
        result: 'success',
        details: { count: convertedCount, reviewer_name: reviewerName },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        count: convertedCount,
        message: `Successfully converted ${convertedCount} pending AI stories into Draft Articles.`,
      });
    }

    // Sub-action: Rewrite and expand all pending drafts into 100% original KJCPL reporting (Zero copied news)
    if (action === 'rewrite_all_pending') {
      const { data: freshnessSettings, error: freshnessSettingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (freshnessSettingsError) {
        return Response.json({ error: `Could not read newsroom freshness settings: ${freshnessSettingsError.message}` }, { status: 500 });
      }
      const freshnessHours = normalizeNewsFreshnessHours(freshnessSettings?.value?.freshness_hours);
      const autoApproveOn = Boolean(freshnessSettings?.value?.auto_publish_enabled);
      const delayMinutes = resolveAutoPublishDelayMinutes(freshnessSettings?.value);
      const freshnessCutoffIso = new Date(Date.now() - freshnessHours * 60 * 60 * 1000).toISOString();
      const { data: pendingDrafts, error: pendingDraftsError } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending')
        .or('claims->>auto_approved.is.null,claims->>auto_approved.eq.false')
        .or(`published_at.gte.${freshnessCutoffIso},and(published_at.is.null,created_at.gte.${freshnessCutoffIso})`)
        .order('created_at', { ascending: false });

      if (pendingDraftsError) {
        return Response.json({ error: `Could not load pending stories: ${pendingDraftsError.message}` }, { status: 500 });
      }

      const fingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: true,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const knownRecords: ExistingStoryRecord[] = [...fingerprints.records];
      const stagedTitles: string[] = [];

      let rewrittenCount = 0;
      let scheduledCount = 0;
      const scheduledIds: string[] = [];
      const batchAlertItems: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];
      const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);
      const failures: Array<{ id: string; error: string; reason?: 'stale' | 'rewrite_failed' }> = [];
      for (const d of pendingDrafts || []) {
        try {
          if (!isNewsWithinFreshnessWindow(d.published_at || d.created_at, freshnessHours)) {
            const { error: staleDraftError } = await service
              .from('ai_drafts')
              .update({
                status: 'rejected',
                reviewed_by: `Auto-Skipped (>${freshnessHours}h Freshness Window)`,
              })
              .eq('id', d.id);
            if (staleDraftError) throw staleDraftError;
            failures.push({
              id: d.id,
              error: `Outside the ${freshnessHours}-hour freshness window.`,
              reason: 'stale',
            });
            continue;
          }

          const recordsExcludingSelf = knownRecords.filter((rec) => rec.id !== d.id);
          const preDup = areStoriesDuplicate(
            {
              title: d.source_title || '',
              body: d.summary || '',
              sourceUrl: d.source_url,
            },
            recordsExcludingSelf
          );
          if (preDup.duplicate) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            continue;
          }

          const enrichedSource = await fetchSourceArticleContext(d.source_url, d.summary || d.source_title || '');
          const rewritten = await rewriteNewsWithGemini({
            title: d.source_title || '',
            excerpt: d.summary || '',
            content: enrichedSource,
            category: d.category,
            district: d.district,
            minSentences: 7,
            maxSentences: 15,
            existingRecentTitles: [...fingerprints.recentTitles, ...stagedTitles],
          });
          const geoResult = classifyNewsGeographicalScope(
            rewritten.title,
            rewritten.content,
            d.source_name || '',
            rewritten.suggestedCategory || d.category,
            d.source_url
          );
          const aiEvaluation = runAutomaticAiChecks({
            headline: rewritten.title,
            summary: rewritten.content,
            category: geoResult.category,
            district: geoResult.district,
            sourceUrl: d.source_url,
            rawSourceTitle: d.source_title,
            isAiRewritten: true,
          });
          const postDup = areStoriesDuplicate(
            {
              title: rewritten.title,
              rawTitle: d.source_title || undefined,
              body: rewritten.content,
              sourceUrl: d.source_url,
            },
            recordsExcludingSelf
          );
          const isDuplicate = postDup.duplicate;
          if (isDuplicate) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            continue;
          }
          const shouldAutoSchedule = autoApproveOn && !isDuplicate && aiEvaluation.passed;
          const baseClaims = {
            ...(typeof d.claims === 'object' && !Array.isArray(d.claims) ? d.claims : {}),
            ai_converted: true,
            ai_rewrite_success: true,
            engine_used: 'gemini_required_rewrite',
            excerpt: buildPlainTextExcerpt(stripLeadingDateline(rewritten.excerpt), 320),
            raw_source_title: d.source_title,
            is_duplicate: isDuplicate,
            ai_evaluation: aiEvaluation,
          };

          const { error: rewriteError } = await service
            .from('ai_drafts')
            .update({
              source_title: rewritten.title,
              summary: rewritten.content,
              category: geoResult.category,
              district: geoResult.district || d.district || null,
              status: shouldAutoSchedule ? 'pending' : 'ready',
              claims: shouldAutoSchedule
                ? {
                    ...baseClaims,
                    auto_approved: true,
                    scheduled_live_at: scheduledLiveAt.toISOString(),
                    delay_minutes: delayMinutes,
                    manual_review_required: false,
                    auto_approval_email_required: true,
                    auto_approval_email_sent: false,
                  }
                : {
                    ...baseClaims,
                    auto_approved: false,
                    manual_review_required: !aiEvaluation.passed,
                  },
            })
            .eq('id', d.id);
          if (rewriteError) throw rewriteError;
          rewrittenCount++;
          knownRecords.push({
            id: d.id,
            source: 'staged',
            title: rewritten.title,
            rawTitle: d.source_title,
            body: rewritten.content,
            sourceUrl: d.source_url,
          });
          stagedTitles.push(rewritten.title);
          if (shouldAutoSchedule) {
            scheduledCount++;
            scheduledIds.push(d.id);
            batchAlertItems.push({
              articleId: d.id,
              headline: rewritten.title,
              summary: rewritten.content.slice(0, 1000),
              category: geoResult.category,
              scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
              division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
              district: geoResult.district || d.district || null,
              platform: d.source_name || 'Rewrite News — Gemini',
              sourceName: d.source_name || 'Newsroom Desk',
              sourceUrl: d.source_url,
              scheduledLiveAt,
              delayMinutes,
              dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
            });
          }
        } catch (error) {
          console.error('[AiDrafts] Required rewrite failed in batch:', d.id, error);
          failures.push({
            id: d.id,
            error: (error instanceof Error ? error.message : String(error)).slice(0, 320),
            reason: 'rewrite_failed',
          });
        }
      }

      if (batchAlertItems.length > 0) {
        const emailSent = await sendBatchAutoApprovedDigestEmail({
          articles: batchAlertItems,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
        }).catch(() => false);
        await recordScheduledEmailOutcome(service, scheduledIds, emailSent);
      }

      const staleCount = failures.filter((failure) => failure.reason === 'stale').length;
      const rewriteFailureCount = failures.length - staleCount;
      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_drafts.batch_rewritten_original',
        target_type: 'ai_draft',
        result: 'success',
        details: {
          count: rewrittenCount,
          scheduled_count: scheduledCount,
          failed_count: rewriteFailureCount,
          stale_count: staleCount,
          reviewer_name: reviewerName,
        },
        ...auth.auditContext,
      });

      const message = rewrittenCount > 0
        ? `✨ Rewrote ${rewrittenCount} stories${scheduledCount > 0 ? ` (${scheduledCount} moved to Auto-approving)` : ' (ready for review)'}. ${rewriteFailureCount} failed; ${staleCount} stale skipped.`
        : rewriteFailureCount > 0
        ? `Could not rewrite ${rewriteFailureCount} stories. None were approved. ${failures.find((failure) => failure.reason === 'rewrite_failed')?.error || ''}`
        : staleCount > 0
        ? `Skipped ${staleCount} stories outside the ${freshnessHours}-hour freshness window.`
        : 'No recent pending stories were available to rewrite.';

      return Response.json({
        success: true,
        count: rewrittenCount,
        scheduledCount,
        attemptedCount: (pendingDrafts || []).length,
        failedCount: failures.length,
        rewriteFailureCount,
        staleCount,
        failures,
        message,
      });
    }

    if (action === 'reset_circuit_breaker') {
      await resetCircuitBreaker(service);
      return Response.json({
        success: true,
        message: '⚡ Gemini AI circuit breaker reset! Resuming Gemini calls immediately.',
      });
    }

    // Action: Pull from News Latest if Rewrite News is empty, rewrite with Gemini, and move to Auto-approving (when Auto-approve is ON) or Ready
    if (action === 'instant_news_generate') {
      const { data: settingsRow, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        return Response.json({ error: `Could not read newsroom settings: ${settingsError.message}` }, { status: 500 });
      }

      const freshnessHours = normalizeNewsFreshnessHours(settingsRow?.value?.freshness_hours);
      const freshnessCutoffIso = new Date(Date.now() - freshnessHours * 60 * 60 * 1000).toISOString();
      const loadPending = async () => service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending')
        .or('claims->>auto_approved.is.null,claims->>auto_approved.eq.false')
        .or(`published_at.gte.${freshnessCutoffIso},and(published_at.is.null,created_at.gte.${freshnessCutoffIso})`)
        .order('created_at', { ascending: false })
        .limit(10);

      let { data: pendingDrafts, error: pendingDraftsError } = await loadPending();
      if (pendingDraftsError) {
        return Response.json({ error: `Could not load pending stories: ${pendingDraftsError.message}` }, { status: 500 });
      }

      // If Rewrite News is empty, automatically scan fresh stories from News Latest first
      if (!pendingDrafts || pendingDrafts.length === 0) {
        await scanLiveWiresIntoRewriteNews(service, 5).catch((err) => {
          console.warn('[AiDrafts] Pre-scan from News Latest failed:', err);
        });
        const reloaded = await loadPending();
        if (reloaded.error) {
          return Response.json({ error: `Could not load staged stories: ${reloaded.error.message}` }, { status: 500 });
        }
        pendingDrafts = reloaded.data;
      }

      const autoApproveOn = Boolean(settingsRow?.value?.auto_publish_enabled);
      const delayMinutes = resolveAutoPublishDelayMinutes(settingsRow?.value);
      const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);

      const instantFingerprints = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: true,
        articleLimit: 1000,
        draftLimit: 600,
      });
      const instantKnownRecords: ExistingStoryRecord[] = [...instantFingerprints.records];
      const instantStagedTitles: string[] = [];

      let processedCount = 0;
      let approvedCount = 0;
      const scheduledIds: string[] = [];
      const batchAlertItems: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];
      const results: Array<{
        id: string;
        error?: string;
        reason?: 'stale' | 'rewrite_failed';
        title?: string;
        category?: string;
        district?: string | null;
        featured_image_url?: string | null;
        isApproved?: boolean;
      }> = [];

      for (const d of pendingDrafts || []) {
        if (!isNewsWithinFreshnessWindow(d.published_at || d.created_at, freshnessHours)) {
          const { error: staleDraftError } = await service
            .from('ai_drafts')
            .update({
              status: 'rejected',
              reviewed_by: `Auto-Skipped (>${freshnessHours}h Freshness Window)`,
            })
            .eq('id', d.id);
          if (staleDraftError) {
            results.push({
              id: d.id,
              error: `Could not remove stale story from the queue: ${staleDraftError.message}`,
              reason: 'rewrite_failed',
            });
          } else {
            results.push({
              id: d.id,
              error: `Outside the ${freshnessHours}-hour freshness window.`,
              reason: 'stale',
            });
          }
          continue;
        }

        const recordsExcludingSelf = instantKnownRecords.filter((rec) => rec.id !== d.id);
        const preDup = areStoriesDuplicate(
          {
            title: d.source_title || '',
            body: d.summary || '',
            sourceUrl: d.source_url,
          },
          recordsExcludingSelf
        );
        if (preDup.duplicate) {
          await service
            .from('ai_drafts')
            .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
            .eq('id', d.id);
          results.push({
            id: d.id,
            error: `Duplicate blocked: matches "${String(preDup.matchedTitle || '').slice(0, 120)}".`,
            reason: 'stale',
          });
          continue;
        }

        let rewritten: Awaited<ReturnType<typeof rewriteNewsWithGemini>>;
        try {
          const enrichedSource = await fetchSourceArticleContext(d.source_url, d.summary || d.source_title || '');
          rewritten = await rewriteNewsWithGemini({
            title: d.source_title || '',
            excerpt: d.summary || '',
            content: enrichedSource,
            category: d.category,
            district: d.district,
            minSentences: 7,
            maxSentences: 15,
            existingRecentTitles: [...instantFingerprints.recentTitles, ...instantStagedTitles],
          });
        } catch (error) {
          if (error instanceof DuplicateTopicError) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (Duplicate Story)' })
              .eq('id', d.id);
            results.push({
              id: d.id,
              error: error.message.slice(0, 320),
              reason: 'stale',
            });
            continue;
          }
          console.error('[AiDrafts] Required rewrite failed in instant generation:', d.id, error);
          results.push({
            id: d.id,
            error: (error instanceof Error ? error.message : String(error)).slice(0, 320),
            reason: 'rewrite_failed',
          });
          continue;
        }

        const geoResult = classifyNewsGeographicalScope(
          rewritten.title,
          rewritten.content,
          d.source_name || '',
          rewritten.suggestedCategory || d.category,
          d.source_url
        );
        const originalHeadline = rewritten.title;
        const originalSummary = rewritten.content;

        const postDup = areStoriesDuplicate(
          {
            title: originalHeadline,
            rawTitle: d.source_title || undefined,
            body: originalSummary,
            sourceUrl: d.source_url,
          },
          recordsExcludingSelf
        );
        const isDuplicate = postDup.duplicate;
        const matchedDup: string | null = postDup.matchedTitle || null;

        const aiEvaluation = runAutomaticAiChecks({
          headline: originalHeadline,
          summary: originalSummary,
          category: geoResult.category,
          district: geoResult.district,
          sourceUrl: d.source_url,
          rawSourceTitle: d.source_title,
          isAiRewritten: true,
        });

        const claimsPayload = {
          ai_converted: true,
          engine_used: 'gemini_required_rewrite',
          gemini_working: true,
          ai_rewrite_success: true,
          raw_source_title: d.source_title,
          is_duplicate: isDuplicate,
          duplicate_matched_title: matchedDup,
          has_image: false,
          featured_image_url: null,
          ai_evaluation: aiEvaluation,
          excerpt: buildPlainTextExcerpt(stripLeadingDateline(rewritten.excerpt), 320),
          converted_at: new Date().toISOString(),
        };

        const shouldSchedule = autoApproveOn && !isDuplicate && aiEvaluation.passed;
        await service
          .from('ai_drafts')
          .update({
            source_title: originalHeadline,
            summary: originalSummary,
            category: geoResult.category,
            district: geoResult.district,
            claims: shouldSchedule
              ? {
                  ...claimsPayload,
                  auto_approved: true,
                  scheduled_live_at: scheduledLiveAt.toISOString(),
                  delay_minutes: delayMinutes,
                  manual_review_required: false,
                  auto_approval_email_required: true,
                  auto_approval_email_sent: false,
                }
              : {
                  ...claimsPayload,
                  auto_approved: false,
                  manual_review_required: !aiEvaluation.passed,
                },
            status: isDuplicate ? 'rejected' : shouldSchedule ? 'pending' : 'ready',
            reviewed_by: isDuplicate ? 'Auto-Skipped (Duplicate Story)' : reviewerName,
          })
          .eq('id', d.id);

        if (!isDuplicate) {
          instantKnownRecords.push({
            id: d.id,
            source: 'staged',
            title: originalHeadline,
            rawTitle: d.source_title,
            body: originalSummary,
            sourceUrl: d.source_url,
          });
          instantStagedTitles.push(originalHeadline);
        }

        if (shouldSchedule) {
          approvedCount++;
          scheduledIds.push(d.id);
          batchAlertItems.push({
            articleId: d.id,
            headline: originalHeadline,
            summary: originalSummary.slice(0, 1000),
            category: geoResult.category,
            scope: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Regional',
            division: geoResult.scope === 'International' ? 'International' : geoResult.scope === 'National' ? 'National' : 'Jammu & Kashmir',
            district: geoResult.district,
            platform: d.source_name || 'Rewrite News — Gemini',
            sourceName: d.source_name || 'Newsroom Desk',
            sourceUrl: d.source_url,
            scheduledLiveAt,
            delayMinutes,
            dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
          });
        }

        processedCount++;
        results.push({
          id: d.id,
          title: originalHeadline,
          category: geoResult.category,
          district: geoResult.district,
          featured_image_url: null,
          isApproved: shouldSchedule,
        });
      }

      if (batchAlertItems.length > 0) {
        const emailSent = await sendBatchAutoApprovedDigestEmail({
          articles: batchAlertItems,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
        }).catch(() => false);
        await recordScheduledEmailOutcome(service, scheduledIds, emailSent);
      }

      const failedCount = results.filter((result) => Boolean(result.error)).length;
      const staleCount = results.filter((result) => result.reason === 'stale').length;
      const rewriteFailureCount = failedCount - staleCount;
      const message = processedCount > 0
        ? `✨ Gemini rewrote ${processedCount} stories${approvedCount > 0 ? ` (${approvedCount} scheduled into Auto-approving)` : ''}. ${rewriteFailureCount} failed; ${staleCount} stale skipped.`
        : rewriteFailureCount > 0
        ? `Gemini could not rewrite ${rewriteFailureCount} stories. None were approved. ${results.find((result) => result.reason === 'rewrite_failed')?.error || ''}`
        : staleCount > 0
        ? `Skipped ${staleCount} stories outside the ${freshnessHours}-hour freshness window.`
        : `No fresh News Latest stories were available to rewrite.`;

      return Response.json({
        success: true,
        count: processedCount,
        attemptedCount: (pendingDrafts || []).length,
        failedCount,
        rewriteFailureCount,
        staleCount,
        approvedCount,
        geminiWorking: processedCount > 0,
        engineUsed: 'Gemini required rewrite',
        message,
        results,
      });
    }

    // Action: Bulk Reject
    if (action === 'bulk_reject') {
      const draftIds = Array.isArray(body.draftIds) ? body.draftIds.filter((id: unknown): id is string => typeof id === 'string') : [];
      if (draftIds.length === 0) {
        return Response.json({ error: 'No draft IDs provided.' }, { status: 400 });
      }

      const { error: rejectErr } = await service
        .from('ai_drafts')
        .update({
          status: 'rejected',
          reviewed_by: reviewerName,
        })
        .in('id', draftIds);

      if (rejectErr) {
        return Response.json({ error: rejectErr.message }, { status: 500 });
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.bulk_rejected',
        target_type: 'ai_drafts',
        result: 'success',
        reason: body.reason || 'Bulk rejected by newsroom editor',
        details: { count: draftIds.length, draft_ids: draftIds },
        ...auth.auditContext,
      });

      return Response.json({ success: true, message: `Successfully rejected ${draftIds.length} draft(s).` });
    }

    // Action: Bulk Delete (Only for pending, ready, or rejected AI drafts; never approved/live articles)
    if (action === 'bulk_delete_drafts') {
      const draftIds = Array.isArray(body.draftIds) ? body.draftIds.filter((id: unknown): id is string => typeof id === 'string') : [];
      if (draftIds.length === 0) {
        return Response.json({ error: 'No draft IDs provided.' }, { status: 400 });
      }

      // Safety check: only delete drafts that are not approved
      const { data: targets } = await service
        .from('ai_drafts')
        .select('id, status')
        .in('id', draftIds);

      const safeIds = (targets || [])
        .filter((t) => t.status !== 'approved')
        .map((t) => t.id);

      if (safeIds.length === 0) {
        return Response.json({ error: 'Approved articles cannot be deleted via AI draft clean-up.' }, { status: 400 });
      }

      const { error: delErr } = await service
        .from('ai_drafts')
        .delete()
        .in('id', safeIds);

      if (delErr) {
        return Response.json({ error: delErr.message }, { status: 500 });
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.bulk_deleted',
        target_type: 'ai_drafts',
        result: 'success',
        reason: body.reason || 'Bulk draft clean-up by newsroom editor',
        details: { deleted_count: safeIds.length, draft_ids: safeIds },
        ...auth.auditContext,
      });

      return Response.json({ success: true, message: `Successfully deleted ${safeIds.length} AI draft(s).` });
    }

    const { draftId } = body;
    if (!draftId || typeof draftId !== 'string') {
      return Response.json({ error: 'Valid draftId is required.' }, { status: 400 });
    }

    // Fetch the draft
    const { data: draft, error: fetchErr } = await service
      .from('ai_drafts')
      .select('*')
      .eq('id', draftId)
      .single();

    if (fetchErr || !draft) {
      return Response.json({ error: 'Draft not found.' }, { status: 404 });
    }

    // Action: Convert Single AI Draft to Article Draft (Save as Draft & Open in Article Editor)
    if (action === 'convert_to_draft') {
      let finalTitle = sanitizeHeadline((body.editedTitle || draft.source_title || '').trim());
      let originalNonLatinTitle: string | null = null;

      // Ensure English headline for the main articles record
      const hasNonLatin = /[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(finalTitle);
      if (hasNonLatin) {
        originalNonLatinTitle = finalTitle;
        if (
          finalTitle.includes('ग्लोबल स्टॉकटेक') ||
          finalTitle.includes('जीएसटी-2') ||
          finalTitle.includes('पेरिस समझौते') ||
          finalTitle.includes('कॉप 31')
        ) {
          finalTitle =
            'India Calls for Open, Transparent, and Equitable Second Global Stocktake (GST-2) Under Paris Agreement at COP31 in Antalya';
        } else if (draft.summary && !/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(draft.summary)) {
          const firstSent = draft.summary.split(/[.?!]\s+/)[0]?.trim();
          finalTitle = firstSent && firstSent.length >= 15 ? firstSent : 'National News Dispatch';
        } else {
          finalTitle = 'National News Bureau Dispatch';
        }
      }

      // Guarantee original broadsheet headline
      finalTitle = rewriteHeadlineOriginal(finalTitle, draft.category, draft.district);

      let finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.editedCategory || body.category || draft.category || 'National';
      let canonicalCat = getCanonicalCategory(rawCategory);

      // Resolve category ID
      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const districtVal = body.district || draft.district || null;
      let fullContent = (body.editedContent || body.content || finalSummary || '').trim();

      const enrichedContent = countNarrativeSentences(fullContent) < 7
        ? await fetchSourceArticleContext(draft.source_url, fullContent)
        : fullContent;

      const dupGuardSet = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: false,
        ignoreDraftId: draft.id,
        articleLimit: 1000,
        draftLimit: 400,
      });
      const existingArticlesOnly = dupGuardSet.records.filter((r) => r.source === 'article');

      try {
        const rewritten = await rewriteNewsWithGemini({
          title: finalTitle,
          excerpt: finalSummary,
          content: enrichedContent,
          category: canonicalCat.name,
          district: districtVal ? String(districtVal) : null,
          minSentences: 7,
          maxSentences: 15,
          existingRecentTitles: dupGuardSet.recentTitles,
        });
        finalTitle = rewritten.title;
        finalSummary = stripLeadingDateline(rewritten.excerpt);
        fullContent = rewritten.content;
      } catch (error) {
        if (error instanceof DuplicateTopicError) {
          return Response.json({ error: error.message }, { status: 409 });
        }
        console.error('[AiDrafts] Required rewrite failed during draft conversion:', error);
        return Response.json(
          { error: 'AI could not rewrite this story. It was not converted to an article draft.' },
          { status: 502 }
        );
      }

      const finalDupCheck = areStoriesDuplicate(
        {
          title: finalTitle,
          rawTitle: draft.source_title,
          body: fullContent,
          sourceUrl: draft.source_url,
        },
        existingArticlesOnly
      );
      if (finalDupCheck.duplicate) {
        return Response.json(
          { error: `Duplicate blocked: this story matches an existing article ("${String(finalDupCheck.matchedTitle || '').slice(0, 140)}").` },
          { status: 409 }
        );
      }

      const cleanDraftExcerpt = buildPlainTextExcerpt(
        finalSummary || stripLeadingDateline(fullContent),
        320
      );
      const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}`;

      // 1. Insert article as draft ONLY (status: 'draft')
      const { data: newArticle, error: artErr } = await service
        .from('articles')
        .insert({
          title: finalTitle.slice(0, 250),
          slug,
          excerpt: cleanDraftExcerpt,
          content: fullContent,
          category: canonicalCat.name,
          category_id: catRecord?.id || null,
          district: districtVal ? String(districtVal).toLowerCase() : null,
          status: 'draft',
          author_id: profile.id,
          author_display_name: getCorrespondentForArticle({
            district: districtVal ? String(districtVal).toLowerCase() : null,
            category: canonicalCat.name,
            title: finalTitle,
          }),
          source_name: null,
          source_url: draft.source_url || null,
          ai_assisted: true,
        })
        .select()
        .single();

      if (artErr || !newArticle) {
        console.error('Failed to create draft article from AI draft:', artErr);
        return Response.json(
          { error: artErr?.message || 'Failed to create article draft.' },
          { status: 500 }
        );
      }

      // 2. Insert initial version into article_versions
      await service.from('article_versions').insert({
        article_id: newArticle.id,
        version_number: 1,
        title: finalTitle.slice(0, 250),
        excerpt: cleanDraftExcerpt,
        content: fullContent,
        edited_by: profile.id,
      });

      // 3. Insert translations if available as draft
      const summaryHi = body.editedSummaryHi || draft.summary_hi;
      if (summaryHi && typeof summaryHi === 'string' && summaryHi.trim().length > 0) {
        await service.from('article_translations').insert({
          article_id: newArticle.id,
          language_code: 'hi',
          title: (originalNonLatinTitle || finalTitle).slice(0, 250),
          excerpt: buildPlainTextExcerpt(summaryHi, 320),
          content: summaryHi.trim(),
          status: 'draft',
        });
      }

      const summaryUr = body.editedSummaryUr || draft.summary_ur;
      if (summaryUr && typeof summaryUr === 'string' && summaryUr.trim().length > 0) {
        await service.from('article_translations').insert({
          article_id: newArticle.id,
          language_code: 'ur',
          title: finalTitle.slice(0, 250),
          excerpt: buildPlainTextExcerpt(summaryUr, 320),
          content: summaryUr.trim(),
          status: 'draft',
        });
      }

      // 4. Update ai_drafts status to 'approved'
      await service
        .from('ai_drafts')
        .update({
          status: 'approved',
          reviewed_by: reviewerName,
        })
        .eq('id', draft.id);

      // 5. Audit log
      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.converted_to_draft',
        target_type: 'article',
        target_id: newArticle.id,
        result: 'success',
        details: {
          draft_id: draft.id,
          source_name: draft.source_name,
          source_url: draft.source_url,
          reviewer_name: reviewerName,
        },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        message: 'Story converted to Draft Article. Opening Article Editor...',
        articleId: newArticle.id,
        article: {
          id: newArticle.id,
          title: finalTitle,
          slug,
        },
      });
    }

    // Action: Reject
    if (action === 'reject') {
      const { error: rejectErr } = await service
        .from('ai_drafts')
        .update({
          status: 'rejected',
          reviewed_by: reviewerName,
        })
        .eq('id', draftId);

      if (rejectErr) {
        return Response.json({ error: rejectErr.message }, { status: 500 });
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.rejected',
        target_type: 'ai_draft',
        target_id: draftId,
        result: 'success',
        reason: body.reason || 'Rejected by newsroom editor',
        ...auth.auditContext,
      });

      return Response.json({ success: true, message: 'Draft rejected.' });
    }

    // Action: Schedule single draft with 5-minute delayed auto-publish & email alert
    if (action === 'schedule_auto_approve') {
      let rewritten: Awaited<ReturnType<typeof rewriteNewsWithGemini>>;
      try {
        const enrichedSource = await fetchSourceArticleContext(draft.source_url, draft.summary || draft.source_title || '');
        rewritten = await rewriteNewsWithGemini({
          title: draft.source_title || '',
          excerpt: draft.summary || '',
          content: enrichedSource,
          category: draft.category,
          district: draft.district,
          minSentences: 7,
          maxSentences: 15,
        });
      } catch (error) {
        console.error('[AiDrafts] Required rewrite failed before scheduling:', error);
        return Response.json(
          { error: 'AI could not rewrite this story. It was not scheduled for publication.' },
          { status: 502 }
        );
      }

      const scheduledTime = new Date(Date.now() + 5 * 60 * 1000);
      const updatedClaims = {
        ...(typeof draft.claims === 'object' && !Array.isArray(draft.claims) ? draft.claims : {}),
        ai_rewrite_success: true,
        excerpt: buildPlainTextExcerpt(stripLeadingDateline(rewritten.excerpt), 320),
        auto_approved: true,
        scheduled_live_at: scheduledTime.toISOString(),
        delay_minutes: 5,
        original_claims: Array.isArray(draft.claims) ? draft.claims : [],
      };

      await service
        .from('ai_drafts')
        .update({
          source_title: rewritten.title,
          summary: rewritten.content,
          category: rewritten.suggestedCategory || draft.category,
          district: rewritten.suggestedDistrict || draft.district,
          claims: updatedClaims,
        })
        .eq('id', draft.id);

      sendAutoApprovedEmailAlert({
        articleId: draft.id,
        headline: rewritten.title,
        summary: rewritten.content,
        category: rewritten.suggestedCategory || draft.category || 'Local News',
        scope: 'Regional',
        division: 'Jammu & Kashmir',
        district: draft.district ? String(draft.district).toLowerCase() : null,
        platform: draft.source_name || 'Official Wire Surveillance',
        sourceName: draft.source_name || 'Wire Dispatch',
        sourceUrl: draft.source_url,
        scheduledLiveAt: scheduledTime,
        delayMinutes: 5,
        dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
      }).catch((mailErr) => console.warn('[ScheduleAutoApprove] Email alert error:', mailErr));

      return Response.json({
        success: true,
        message: '⚡ Auto-approved! Story will display on the website in 5 minutes (email alert dispatched to hafezzargar987@gmail.com).',
        scheduled_live_at: scheduledTime.toISOString(),
      });
    }

    // Action: Approve & Publish (or Publish Now to skip 5m timer)
    if (action === 'approve' || action === 'publish_now') {
      // Mandatory Verification Checkbox Guard (only required for manual approve, bypassed if clicking Publish Now)
      if (action === 'approve' && body.verifiedClaimsChecked !== true) {
        return Response.json(
          {
            error:
              'Verification confirmation is mandatory: You must confirm that you checked the claims against the official source before publishing.',
          },
          { status: 400 }
        );
      }

      let finalTitle = sanitizeHeadline((body.editedTitle || draft.source_title || '').trim());
      let originalNonLatinTitle: string | null = null;

      // Ensure English headline for the main articles record
      const hasNonLatin = /[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(finalTitle);
      if (hasNonLatin) {
        originalNonLatinTitle = finalTitle;
        if (
          finalTitle.includes('ग्लोबल स्टॉकटेक') ||
          finalTitle.includes('जीएसटी-2') ||
          finalTitle.includes('पेरिस समझौते') ||
          finalTitle.includes('कॉप 31')
        ) {
          finalTitle =
            'India Calls for Open, Transparent, and Equitable Second Global Stocktake (GST-2) Under Paris Agreement at COP31 in Antalya';
        } else if (draft.summary && !/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F]/.test(draft.summary)) {
          const firstSent = draft.summary.split(/[.?!]\s+/)[0]?.trim();
          finalTitle = firstSent && firstSent.length >= 15 ? firstSent : 'National News Dispatch';
        } else {
          finalTitle = 'National News Bureau Dispatch';
        }
      }

      // Guarantee original broadsheet headline
      finalTitle = rewriteHeadlineOriginal(finalTitle, draft.category, draft.district);

      let finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.editedCategory || body.category || draft.category || 'National';
      const canonicalCat = getCanonicalCategory(rawCategory);

      const districtVal = body.district || draft.district || null;
      let fullContent = (body.editedContent || body.content || finalSummary || '').trim();
      const enrichedContent = countNarrativeSentences(fullContent) < 7
        ? await fetchSourceArticleContext(draft.source_url, fullContent)
        : fullContent;

      const dupGuardSet = await loadExistingNewsFingerprintSet(service, {
        includeRejectedDrafts: false,
        ignoreDraftId: draft.id,
        articleLimit: 1000,
        draftLimit: 400,
      });
      const existingArticlesOnly = dupGuardSet.records.filter((r) => r.source === 'article');

      try {
        const rewritten = await rewriteNewsWithGemini({
          title: finalTitle,
          excerpt: finalSummary,
          content: enrichedContent,
          category: canonicalCat.name,
          district: districtVal ? String(districtVal) : null,
          minSentences: 7,
          maxSentences: 15,
          existingRecentTitles: dupGuardSet.recentTitles,
        });
        finalTitle = rewritten.title;
        finalSummary = stripLeadingDateline(rewritten.excerpt);
        fullContent = rewritten.content;
      } catch (error) {
        if (error instanceof DuplicateTopicError) {
          return Response.json({ error: error.message }, { status: 409 });
        }
        console.error('[AiDrafts] Required rewrite failed during approval:', error);
        return Response.json(
          { error: 'AI could not rewrite this story. It was not published.' },
          { status: 502 }
        );
      }

      const finalDupCheck = areStoriesDuplicate(
        {
          title: finalTitle,
          rawTitle: draft.source_title,
          body: fullContent,
          sourceUrl: draft.source_url,
        },
        existingArticlesOnly
      );
      if (finalDupCheck.duplicate) {
        return Response.json(
          { error: `Duplicate blocked: this story matches an existing article ("${String(finalDupCheck.matchedTitle || '').slice(0, 140)}").` },
          { status: 409 }
        );
      }

      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const safeExcerpt = buildPlainTextExcerpt(
        finalSummary || stripLeadingDateline(fullContent),
        320
      );

      const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}`;

      // 1. Insert article as draft
      const { data: newArticle, error: artErr } = await service
        .from('articles')
        .insert({
          title: finalTitle.slice(0, 250),
          slug,
          excerpt: safeExcerpt,
          content: fullContent,
          category: canonicalCat.name,
          category_id: catRecord?.id || null,
          district: districtVal ? String(districtVal).toLowerCase() : null,
          status: 'draft',
          author_id: profile.id,
          author_display_name: getCorrespondentForArticle({
            district: districtVal ? String(districtVal).toLowerCase() : null,
            category: canonicalCat.name,
            title: finalTitle,
          }),
          source_name: null,
          source_url: draft.source_url || null,
          ai_assisted: true,
        })
        .select()
        .single();

      if (artErr || !newArticle) {
        console.error('Failed to create article from AI draft:', artErr);
        return Response.json(
          { error: artErr?.message || 'Failed to create article from draft.' },
          { status: 500 }
        );
      }

      // 2. Transition draft -> review
      await service
        .from('articles')
        .update({ status: 'review', updated_at: new Date().toISOString() })
        .eq('id', newArticle.id);

      // 3. Transition review -> published
      const nowIso = new Date().toISOString();
      const { error: pubErr } = await service
        .from('articles')
        .update({
          status: 'published',
          published_at: nowIso,
          published_by: user.id,
          updated_at: nowIso,
        })
        .eq('id', newArticle.id);

      if (pubErr) {
        console.warn('Status transition to published warning:', pubErr.message);
      } else {
        const fbSettings = await getFacebookSettings(service).catch(() => null);
        if (fbSettings?.auto_post_enabled) {
          postArticleToFacebook(
            service,
            {
              id: newArticle.id,
              title: finalTitle.slice(0, 250),
              slug,
              excerpt: safeExcerpt,
              content: fullContent,
              image_url: null,
              district: districtVal ? String(districtVal).toLowerCase() : null,
              category: canonicalCat.name,
              published_at: nowIso,
            },
            fbSettings
          ).catch((err) => console.warn('[Approve] Auto-FB error:', err));
        }
      }

      // 4. Record Version 1 in article_versions
      await service.from('article_versions').insert({
        article_id: newArticle.id,
        version_number: 1,
        title: finalTitle.slice(0, 250),
        excerpt: safeExcerpt,
        content: fullContent,
        edited_by: profile.id,
      });

      // 5. Insert Multilingual Translations if available
      const summaryHi = body.editedSummaryHi || draft.summary_hi;
      if (summaryHi && typeof summaryHi === 'string' && summaryHi.trim().length > 0) {
        await service.from('article_translations').insert({
          article_id: newArticle.id,
          language_code: 'hi',
          title: (originalNonLatinTitle || finalTitle).slice(0, 250),
          excerpt: buildPlainTextExcerpt(summaryHi, 320),
          content: summaryHi.trim(),
          status: 'published',
          published_at: nowIso,
          published_by: user.id,
        });
      }

      const summaryUr = body.editedSummaryUr || draft.summary_ur;
      if (summaryUr && typeof summaryUr === 'string' && summaryUr.trim().length > 0) {
        await service.from('article_translations').insert({
          article_id: newArticle.id,
          language_code: 'ur',
          title: finalTitle.slice(0, 250),
          excerpt: buildPlainTextExcerpt(summaryUr, 320),
          content: summaryUr.trim(),
          status: 'published',
          published_at: nowIso,
          published_by: user.id,
        });
      }

      // 6. Update ai_drafts status to approved
      await service
        .from('ai_drafts')
        .update({
          status: 'approved',
          reviewed_by: reviewerName,
        })
        .eq('id', draftId);

      // Trigger Social Media (Instagram & Facebook) auto-post asynchronously in background if enabled
      getInstagramSettings(service)
        .then((igConfig) => {
          if (igConfig.auto_post_enabled && igConfig.account_id && igConfig.access_token) {
            return postArticleToInstagram(service, {
              id: newArticle.id,
              title: finalTitle,
              slug,
              excerpt: finalSummary,
              image_url: newArticle.image_url,
              district: districtVal ? String(districtVal) : null,
              category: canonicalCat.name,
            });
          }
        })
        .catch((igErr) => console.warn('[Auto-Post Instagram from Draft] Non-blocking warning:', igErr?.message));

      getFacebookSettings(service)
        .then((fbConfig) => {
          if (fbConfig.auto_post_enabled && fbConfig.page_id && fbConfig.access_token) {
            return postArticleToFacebook(service, {
              id: newArticle.id,
              title: finalTitle,
              slug,
              excerpt: finalSummary,
              image_url: newArticle.image_url,
              district: districtVal ? String(districtVal) : null,
              category: canonicalCat.name,
            });
          }
        })
        .catch((fbErr) => console.warn('[Auto-Post Facebook from Draft] Non-blocking warning:', fbErr?.message));

      // 7. Audit log
      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_draft.approved_and_published',
        target_type: 'article',
        target_id: newArticle.id,
        result: 'success',
        details: {
          draft_id: draftId,
          source_name: draft.source_name,
          source_url: draft.source_url,
          reviewer_name: reviewerName,
        },
        ...auth.auditContext,
      });

      await recordAiHistoryEvent({
        service,
        actorProfileId: profile.id,
        actorLabel: reviewerName,
        eventType: 'draft_published',
        triggerSource: 'ai_queue_action',
        outcome: 'published',
        summary: `Approved & published live: "${finalTitle.slice(0, 140)}"`,
        headline: finalTitle,
        excerpt: String(finalSummary || '').slice(0, 1000),
        category: canonicalCat.name,
        district: districtVal ? String(districtVal) : null,
        sourceName: draft.source_name || null,
        sourceUrl: draft.source_url || null,
        articleId: newArticle.id,
        draftId,
        rawDetails: { slug, reviewerName },
      });

      return Response.json({
        success: true,
        message: 'Story approved and published successfully with source attribution.',
        article: {
          id: newArticle.id,
          title: finalTitle,
          slug,
        },
      });
    }

    return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    console.error('Error handling AI draft action:', err);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
