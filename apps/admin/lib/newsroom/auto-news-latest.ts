import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyNewsGeographicalScope } from '../taxonomy-options';
import { runAutomaticAiChecks } from './ai-checks';
import { sendAutoApprovedEmailAlert, sendBatchAutoApprovedDigestEmail } from './email-notifier';
import { DuplicateTopicError, rewriteNewsWithGemini } from './required-ai-rewrite';
import { recordAiHistoryEvent } from './ai-history-logger';
import {
  areStoriesDuplicate,
  canonicalizeSourceUrl,
  loadExistingNewsFingerprintSet,
  type ExistingStoryRecord,
} from './duplicate-guard';
import {
  countTodaysStoriesBySource,
  evaluateNewsImportance,
  getCountForFeedToday,
  getFeedDailyLimit,
  recordStoryForFeedToday,
} from './editorial-importance';
import { fetchSourceArticleContext } from './source-fetcher';
import { sanitizeDateline } from './source-sanitizer';
import { validateSourceUrl } from './ssrf-guard';
import { getAllConfiguredIntakeFeeds } from './wire-feeds';
import {
  areNewsTitlesDuplicate,
  isNewsWithinFreshnessWindow,
  normalizeNewsFreshnessHours,
  OFFICIAL_NEWS_FEEDS,
} from './news-intel';
import {
  NEWS_LATEST_CACHE_KEY,
  refreshRawNewsFeedCache,
  type RawNewsFeedItem,
} from './raw-feed-cache';

const ATTEMPT_SETTINGS_KEY = 'news_latest_auto_rewrite_attempts';
const RETRY_FAILED_REWRITE_AFTER_MS = 2 * 60 * 60 * 1000;
const MAX_STORED_ATTEMPTS = 200;
const NON_ENGLISH_TITLE_STOPWORDS = new Set([
  'اور', 'میں', 'کے', 'کی', 'کا', 'کو', 'سے', 'پر', 'ہے', 'ہیں', 'نے', 'ایک', 'یہ', 'وہ',
  'और', 'में', 'के', 'की', 'का', 'को', 'से', 'पर', 'है', 'हैं', 'ने', 'एक', 'यह', 'वह',
]);

interface RewriteAttempt {
  sourceUrl: string;
  attemptedAt: string;
}

interface AutoNewsLatestResult {
  enabled: boolean;
  attempted: number;
  queued: number;
  skippedSimilar: number;
  skippedStale: number;
  failed: number;
  emailFailures: number;
  messages: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFeedItem(value: unknown): RawNewsFeedItem | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.feedName !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.link !== 'string' ||
    typeof value.pubDate !== 'string'
  ) {
    return null;
  }
  return {
    feedName: value.feedName,
    title: value.title,
    link: value.link,
    pubDate: value.pubDate,
    contentSnippet: typeof value.contentSnippet === 'string' ? value.contentSnippet : '',
  };
}

function plainText(value: string): string {
  return value
    .replace(/<\/(?:p|h[1-6]|li|div|blockquote)>/gi, '\n\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function findSimilarNewsHeadline(title: string, knownTitles: string[]): string | null {
  const tokens = (value: string) => new Set(
    (value.normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
      .filter((token) => token.length > 1 && !NON_ENGLISH_TITLE_STOPWORDS.has(token))
  );
  const titleTokens = tokens(title);
  for (const knownTitle of knownTitles) {
    if (areNewsTitlesDuplicate(title, knownTitle)) return knownTitle;
    if (!/[^\u0000-\u007f]/.test(title) || !/[^\u0000-\u007f]/.test(knownTitle)) continue;
    const knownTokens = tokens(knownTitle);
    if (titleTokens.size === 0 || knownTokens.size === 0) continue;
    let intersection = 0;
    for (const token of titleTokens) {
      if (knownTokens.has(token)) intersection++;
    }
    const union = new Set([...titleTokens, ...knownTokens]).size;
    const overlapMin = intersection / Math.min(titleTokens.size, knownTokens.size);
    if (intersection >= 4 || (intersection >= 3 && overlapMin >= 0.5) || intersection / union >= 0.4) {
      return knownTitle;
    }
  }
  return null;
}

export function hasSimilarNewsHeadline(title: string, knownTitles: string[]): boolean {
  return findSimilarNewsHeadline(title, knownTitles) !== null;
}

export function isRetryableNewsDraft(status: unknown): boolean {
  return status === 'rejected';
}

function readAttempts(value: unknown): RewriteAttempt[] {
  if (!isRecord(value) || !Array.isArray(value.attempts)) return [];
  return value.attempts.filter((attempt): attempt is RewriteAttempt =>
    isRecord(attempt) &&
    typeof attempt.sourceUrl === 'string' &&
    typeof attempt.attemptedAt === 'string'
  );
}

export interface ScanLiveWiresResult {
  queuedToRewrite: number;
  autoApproved: number;
  heldForReview: number;
  failed: number;
  skippedDuplicate: number;
  skippedStale: number;
  refreshedCount: number;
  feedErrors: string[];
  messages: string[];
}

export async function scanLiveWiresIntoRewriteNews(
  service: SupabaseClient,
  requestedLimit = 5
): Promise<ScanLiveWiresResult> {
  const result: ScanLiveWiresResult = {
    queuedToRewrite: 0,
    autoApproved: 0,
    heldForReview: 0,
    failed: 0,
    skippedDuplicate: 0,
    skippedStale: 0,
    refreshedCount: 0,
    feedErrors: [],
    messages: [],
  };

  const { data: settingsRow, error: settingsError } = await service
    .from('site_settings')
    .select('value')
    .eq('key', 'newsroom_auto_pilot')
    .maybeSingle();
  if (settingsError) {
    throw new Error(`Could not read newsroom settings: ${settingsError.message}`);
  }

  const settings = isRecord(settingsRow?.value) ? settingsRow.value : {};
  const freshnessHours = normalizeNewsFreshnessHours(settings.freshness_hours);
  const autoPublishEnabled = settings.auto_publish_enabled === true;
  const intervalMinutesValue = Number(settings.interval_minutes);
  const intervalMinutes = Number.isFinite(intervalMinutesValue)
    ? Math.max(1, Math.min(1440, intervalMinutesValue))
    : 10;
  const delayMinutesValue = Number(settings.auto_publish_delay_minutes);
  const delayMinutes = Number.isFinite(delayMinutesValue)
    ? Math.max(1, Math.min(1440, delayMinutesValue))
    : 5;

  const refreshed = await refreshRawNewsFeedCache(service);
  result.refreshedCount = refreshed.items.length;
  result.feedErrors = refreshed.errors;

  if (refreshed.items.length === 0) {
    result.messages.push('No live RSS stories were returned by configured feeds.');
    return result;
  }

  const fingerprints = await loadExistingNewsFingerprintSet(service, {
    includeRejectedDrafts: true,
    articleLimit: 1000,
    draftLimit: 600,
  });
  const knownSourceUrls = fingerprints.urls;
  const knownRecords: ExistingStoryRecord[] = [...fingerprints.records];

  const disabledFeeds: string[] = Array.isArray(settings.disabled_wire_feeds)
    ? settings.disabled_wire_feeds.filter((item): item is string => typeof item === 'string')
    : [];
  const feeds = getAllConfiguredIntakeFeeds(settings, OFFICIAL_NEWS_FEEDS).filter((feed) =>
    !disabledFeeds.includes(feed.id) &&
    !disabledFeeds.includes(feed.url) &&
    !disabledFeeds.includes(feed.name)
  );
  const feedByName = new Map(feeds.map((feed) => [feed.name, feed]));

  const todayUsage = await countTodaysStoriesBySource(service);

  const prioritizedItems = [...refreshed.items]
    .filter((item) => !evaluateNewsImportance(item.title, item.contentSnippet, feedByName.get(item.feedName)?.category).blockedAsFluff)
    .sort((a, b) => {
      const feedA = feedByName.get(a.feedName);
      const feedB = feedByName.get(b.feedName);
      const tierA = feedA?.priorityTier ?? 3;
      const tierB = feedB?.priorityTier ?? 3;
      if (tierA !== tierB) return tierA - tierB;
      const impA = evaluateNewsImportance(a.title, a.contentSnippet, feedA?.category).score;
      const impB = evaluateNewsImportance(b.title, b.contentSnippet, feedB?.category).score;
      if (impB !== impA) return impB - impA;
      return Date.parse(b.pubDate || '') - Date.parse(a.pubDate || '');
    });

  const maxQueue = Math.max(1, Math.min(10, Math.floor(requestedLimit) || 5));
  const stagedTitles: string[] = [];
  const pendingEmailDrafts: Array<{
    id: string;
    claims: Record<string, unknown>;
    alertItem: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'][number];
  }> = [];
  const dashboardUrl = `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`;

  for (const item of prioritizedItems) {
    if (result.queuedToRewrite >= maxQueue) break;
    if (!isNewsWithinFreshnessWindow(item.pubDate, freshnessHours)) {
      result.skippedStale++;
      continue;
    }

    const feed = feedByName.get(item.feedName);
    const feedLimit = feed ? getFeedDailyLimit(feed) : 5;
    if (getCountForFeedToday(feed || { name: item.feedName, url: item.link }, todayUsage) >= feedLimit) {
      continue;
    }

    const urlValidation = validateSourceUrl(item.link);
    if (!urlValidation.isValid || !urlValidation.normalizedUrl) {
      continue;
    }
    const sourceUrl = urlValidation.normalizedUrl;
    const canonUrl = canonicalizeSourceUrl(sourceUrl);
    const preCheck = areStoriesDuplicate(
      {
        title: item.title,
        body: plainText(item.contentSnippet),
        sourceUrl,
      },
      knownRecords,
      knownSourceUrls
    );
    if (preCheck.duplicate) {
      result.skippedDuplicate++;
      continue;
    }

    const sourceText = plainText(item.contentSnippet) || item.title.trim();
    if (sourceText.length < 40) {
      result.failed++;
      result.messages.push(`Skipped "${item.title.slice(0, 80)}": insufficient source text for Gemini rewrite.`);
      continue;
    }

    const enrichedSourceText = await fetchSourceArticleContext(sourceUrl, sourceText);
    let rewritten;
    try {
      rewritten = await rewriteNewsWithGemini({
        title: item.title,
        excerpt: sourceText,
        content: enrichedSourceText,
        category: feed?.category || 'Local News',
        preserveSourceLanguage: true,
        maxDurationMs: 20_000,
        minSentences: 7,
        maxSentences: 15,
        existingRecentTitles: [...fingerprints.recentTitles, ...stagedTitles],
        historyContext: {
          triggerSource: 'live_wire_scan',
          sourceName: item.feedName,
          sourceUrl,
          skipSuccessLog: true,
        },
      });
    } catch (rewriteError) {
      if (rewriteError instanceof DuplicateTopicError) {
        result.skippedDuplicate++;
        continue;
      }
      result.failed++;
      const reason = rewriteError instanceof Error ? rewriteError.message : 'Gemini rewrite failed';
      result.messages.push(`Gemini skipped "${item.title.slice(0, 70)}": ${reason}`);
      continue;
    }

    const rawBodyText = plainText(rewritten.content);
    const geo = classifyNewsGeographicalScope(
      rewritten.title,
      rawBodyText,
      item.feedName,
      rewritten.suggestedCategory || feed?.category || 'Local News',
      sourceUrl
    );
    const rewrittenSummary = sanitizeDateline(rawBodyText, geo.dateline, geo.scope);
    const leadExcerpt = plainText(rewritten.excerpt || '')
      .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
      .trim()
      .slice(0, 320);

    const postCheck = areStoriesDuplicate(
      {
        title: rewritten.title,
        rawTitle: item.title,
        body: rewrittenSummary,
        sourceUrl,
      },
      knownRecords,
      knownSourceUrls
    );
    if (postCheck.duplicate) {
      result.skippedDuplicate++;
      continue;
    }

    const aiEvaluation = runAutomaticAiChecks({
      headline: rewritten.title,
      summary: rewrittenSummary,
      category: geo.category,
      district: geo.district,
      claims: [],
      sourceUrl,
      rawSourceTitle: item.title,
      isAiRewritten: true,
    });

    const routeToAutoApprove = autoPublishEnabled && aiEvaluation.passed;
    const scheduledLiveAt = routeToAutoApprove
      ? new Date(Date.now() + delayMinutes * 60 * 1000)
      : null;

    const claims: Record<string, unknown> = {
      gemini_rewritten: true,
      ai_converted: true,
      ai_rewrite_success: true,
      engine_used: 'gemini_required_rewrite',
      staged_from_news_latest: true,
      excerpt: leadExcerpt,
      raw_source_title: item.title.slice(0, 300),
      raw_source_summary: sourceText.slice(0, 5000),
      ai_evaluation: aiEvaluation,
      auto_approved: Boolean(scheduledLiveAt),
      scheduled_live_at: scheduledLiveAt ? scheduledLiveAt.toISOString() : null,
      delay_minutes: scheduledLiveAt ? delayMinutes : null,
      manual_review_required: !scheduledLiveAt,
      ...(scheduledLiveAt ? {
        auto_approval_email_required: true,
        auto_approval_email_sent: false,
      } : {}),
    };

    const payload = {
      source_name: item.feedName,
      source_url: sourceUrl,
      source_title: rewritten.title.slice(0, 300),
      published_at: new Date(item.pubDate).toISOString(),
      summary: rewrittenSummary.slice(0, 5000),
      category: geo.category,
      district: geo.district,
      tags: [] as string[],
      claims,
      // Auto-approving stories live in 'pending' with auto_approved=true;
      // manual-review Gemini-done stories live in 'ready' under Rewrite News (Gemini Done).
      status: scheduledLiveAt ? 'pending' : 'ready',
    };

    const { data: savedDraft, error: saveError } = await service
      .from('ai_drafts')
      .insert(payload)
      .select('id')
      .single();

    if (saveError || !savedDraft) {
      if (saveError?.code === '23505') {
        result.skippedDuplicate++;
        continue;
      }
      throw new Error(`Could not queue rewritten story into Rewrite News: ${saveError?.message || 'unknown error'}`);
    }

    result.queuedToRewrite++;
    recordStoryForFeedToday(feed || { name: item.feedName, url: sourceUrl }, todayUsage, item.title);
    if (canonUrl) knownSourceUrls.add(canonUrl);
    await recordAiHistoryEvent({
      service,
      eventType: scheduledLiveAt ? 'live_wire_auto_approved' : 'live_wire_queued',
      triggerSource: 'live_wire_scan',
      outcome: scheduledLiveAt ? 'auto_approved' : 'queued',
      summary: scheduledLiveAt
        ? `Live Wire -> Auto-approving (in ${delayMinutes}m): "${rewritten.title.slice(0, 130)}"`
        : `Live Wire -> Queued in Rewrite News: "${rewritten.title.slice(0, 130)}"`,
      headline: rewritten.title,
      originalHeadline: item.title,
      excerpt: leadExcerpt,
      bodyPreview: rewrittenSummary.slice(0, 1800),
      highlights: [
        leadExcerpt || rewrittenSummary.slice(0, 300),
        scheduledLiveAt
          ? `Scheduled auto-publish at ${scheduledLiveAt.toISOString()} (${delayMinutes}m delay)`
          : 'Held in Rewrite News (Gemini Done) for review',
      ].filter(Boolean),
      category: geo.category,
      district: geo.district,
      sourceName: item.feedName,
      sourceUrl,
      model: rewritten.modelUsed || null,
      durationMs: rewritten.durationMs || null,
      draftId: savedDraft.id,
      rawDetails: {
        scope: geo.scope,
        scheduledLiveAt: scheduledLiveAt ? scheduledLiveAt.toISOString() : null,
        aiEvaluationPassed: aiEvaluation.passed,
      },
    });
    knownRecords.push({
      id: savedDraft.id,
      source: 'staged',
      title: rewritten.title,
      rawTitle: item.title,
      body: rewrittenSummary,
      sourceUrl,
    });
    stagedTitles.push(rewritten.title);

    if (scheduledLiveAt) {
      pendingEmailDrafts.push({
        id: savedDraft.id,
        claims,
        alertItem: {
          articleId: savedDraft.id,
          headline: rewritten.title,
          summary: rewrittenSummary.slice(0, 1000),
          category: geo.category,
          scope: geo.scope,
          division: geo.scope === 'Local News'
            ? 'Jammu & Kashmir'
            : geo.scope === 'National' ? 'National' : 'Global Desk',
          district: geo.district,
          platform: 'News Latest — Gemini Rewrite',
          sourceName: item.feedName,
          sourceUrl,
          scheduledLiveAt,
          delayMinutes,
          dashboardUrl,
        },
      });
    } else {
      result.heldForReview++;
    }
  }

  if (pendingEmailDrafts.length > 0) {
    let emailSent = false;
    try {
      emailSent = await sendBatchAutoApprovedDigestEmail({
        articles: pendingEmailDrafts.map((entry) => entry.alertItem),
        dashboardUrl,
      });
    } catch (emailErr) {
      console.error('[ScanLiveWires] Batch approval digest email failed:', emailErr);
    }

    const sentAt = new Date().toISOString();
    for (const entry of pendingEmailDrafts) {
      const { error: emailUpdateErr } = await service
        .from('ai_drafts')
        .update({
          claims: {
            ...entry.claims,
            auto_approval_email_required: false,
            auto_approval_email_sent: emailSent,
            ...(emailSent ? { auto_approval_email_sent_at: sentAt } : { auto_approval_email_failed: true }),
          },
        })
        .eq('id', entry.id);
      if (emailUpdateErr) {
        console.warn('[ScanLiveWires] Could not record email status for draft:', entry.id, emailUpdateErr.message);
      }
      result.autoApproved++;
    }
    if (!emailSent) {
      result.messages.push(
        `Scheduled ${pendingEmailDrafts.length} Gemini-rewritten story(ies) into Auto-approving (email alert delivery failed, publishing continues normally).`
      );
    }
  }

  const finishedAtIso = new Date().toISOString();
  await service.from('site_settings').upsert({
    key: 'newsroom_auto_pilot',
    value: {
      ...settings,
      last_news_latest_refresh_at: finishedAtIso,
      last_scan_at: finishedAtIso,
      next_scan_at: new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString(),
    },
    updated_at: finishedAtIso,
  }, { onConflict: 'key' });

  result.messages.push(
    result.queuedToRewrite > 0
      ? `Scanned ${result.refreshedCount} live wire items and Gemini-rewrote ${result.queuedToRewrite} fresh stories (${result.autoApproved} auto-approving, ${result.heldForReview} in Rewrite News (Gemini Done)).`
      : `Scanned ${result.refreshedCount} live wire items; all ${result.skippedDuplicate} matching fresh stories are already queued or published.`
  );
  return result;
}

export async function processNewsLatestAutoApproval(
  service: SupabaseClient,
  requestedLimit = 1
): Promise<AutoNewsLatestResult> {
  const result: AutoNewsLatestResult = {
    enabled: false,
    attempted: 0,
    queued: 0,
    skippedSimilar: 0,
    skippedStale: 0,
    failed: 0,
    emailFailures: 0,
    messages: [],
  };

  const { data: settingsRow, error: settingsError } = await service
    .from('site_settings')
    .select('value')
    .eq('key', 'newsroom_auto_pilot')
    .maybeSingle();
  if (settingsError) throw new Error(`Could not read auto-approval settings: ${settingsError.message}`);

  const settings = isRecord(settingsRow?.value) ? settingsRow.value : {};
  if (settings.auto_publish_enabled !== true) {
    result.messages.push('Auto-approve is off; News Latest was not processed.');
    return result;
  }
  result.enabled = true;

  const freshnessHours = normalizeNewsFreshnessHours(settings.freshness_hours);
  const delayMinutesValue = Number(settings.auto_publish_delay_minutes);
  const delayMinutes = Number.isFinite(delayMinutesValue)
    ? Math.max(1, Math.min(1440, delayMinutesValue))
    : 5;
  const { data: cacheRow, error: cacheError } = await service
    .from('site_settings')
    .select('value')
    .eq('key', NEWS_LATEST_CACHE_KEY)
    .maybeSingle();
  if (cacheError) throw new Error(`Could not read News Latest items: ${cacheError.message}`);

  const cachedValue = isRecord(cacheRow?.value) ? cacheRow.value : {};
  let items = Array.isArray(cachedValue.items)
    ? cachedValue.items.map(parseFeedItem).filter((item): item is RawNewsFeedItem => item !== null)
    : [];
  const cachedAtMs = typeof cachedValue.fetchedAt === 'string' ? Date.parse(cachedValue.fetchedAt) : NaN;
  const intervalMinutes = Math.max(1, Number(settings.interval_minutes) || 60);
  if (
    settings.auto_pilot_enabled !== false &&
    (!Number.isFinite(cachedAtMs) || Date.now() - cachedAtMs >= intervalMinutes * 60 * 1000)
  ) {
    const refreshed = await refreshRawNewsFeedCache(service);
    items = refreshed.items;
  }
  if (items.length === 0) {
    result.messages.push('News Latest has no cached feed items to process.');
    return result;
  }

  const [fingerprints, { data: attemptsRow, error: attemptsError }] = await Promise.all([
    loadExistingNewsFingerprintSet(service, {
      includeRejectedDrafts: true,
      articleLimit: 1000,
      draftLimit: 600,
    }),
    service
      .from('site_settings')
      .select('value')
      .eq('key', ATTEMPT_SETTINGS_KEY)
      .maybeSingle(),
  ]);
  if (attemptsError) throw new Error(`Could not read News Latest rewrite attempts: ${attemptsError.message}`);

  const knownSourceUrls = fingerprints.urls;
  const knownRecords: ExistingStoryRecord[] = [...fingerprints.records];

  const disabledFeeds: string[] = Array.isArray(settings.disabled_wire_feeds)
    ? settings.disabled_wire_feeds.filter((item): item is string => typeof item === 'string')
    : [];
  const feeds = getAllConfiguredIntakeFeeds(settings, OFFICIAL_NEWS_FEEDS).filter((feed) =>
    !disabledFeeds.includes(feed.id) &&
    !disabledFeeds.includes(feed.url) &&
    !disabledFeeds.includes(feed.name)
  );
  const feedByName = new Map(feeds.map((feed) => [feed.name, feed]));
  const todayUsage = await countTodaysStoriesBySource(service);
  items = items
    .filter((item) => feedByName.has(item.feedName))
    .filter((item) => !evaluateNewsImportance(item.title, item.contentSnippet, feedByName.get(item.feedName)?.category).blockedAsFluff)
    .sort((a, b) => {
      const feedA = feedByName.get(a.feedName);
      const feedB = feedByName.get(b.feedName);
      const tierA = feedA?.priorityTier ?? 3;
      const tierB = feedB?.priorityTier ?? 3;
      if (tierA !== tierB) return tierA - tierB;
      // Within the same priority tier, prefer direct publisher RSS links over Google News wrapper URLs
      // so Gemini receives rich full-text article paragraphs instead of 1-line RSS headlines.
      const isGoogleA = a.link.includes('news.google.com') ? 1 : 0;
      const isGoogleB = b.link.includes('news.google.com') ? 1 : 0;
      if (isGoogleA !== isGoogleB) return isGoogleA - isGoogleB;
      const impA = evaluateNewsImportance(a.title, a.contentSnippet, feedA?.category).score;
      const impB = evaluateNewsImportance(b.title, b.contentSnippet, feedB?.category).score;
      if (impB !== impA) return impB - impA;
      return Date.parse(b.pubDate || '') - Date.parse(a.pubDate || '');
    });
  let attempts = readAttempts(attemptsRow?.value)
    .filter((attempt) => Date.now() - Date.parse(attempt.attemptedAt) < 24 * 60 * 60 * 1000);
  const maxStories = Math.max(1, Math.min(3, Math.floor(requestedLimit) || 1));
  const maxAttempts = Math.min(8, maxStories * 5);
  const runStartedAtMs = Date.now();
  const queuedTitles: string[] = [];

  for (const item of items) {
    if (result.queued >= maxStories || result.attempted >= maxAttempts) break;
    if (Date.now() - runStartedAtMs > 40_000) break;

    if (!isNewsWithinFreshnessWindow(item.pubDate, freshnessHours)) {
      result.skippedStale++;
      continue;
    }

    const feed = feedByName.get(item.feedName);
    const feedLimit = feed ? getFeedDailyLimit(feed) : 5;
    if (getCountForFeedToday(feed || { name: item.feedName, url: item.link }, todayUsage) >= feedLimit) {
      continue;
    }

    const urlValidation = validateSourceUrl(item.link);
    if (!urlValidation.isValid || !urlValidation.normalizedUrl) {
      result.failed++;
      result.messages.push(`Skipped a feed item with an invalid source URL: ${item.title.slice(0, 100)}`);
      continue;
    }
    const sourceUrl = urlValidation.normalizedUrl;
    const canonUrl = canonicalizeSourceUrl(sourceUrl);
    const preCheck = areStoriesDuplicate(
      {
        title: item.title,
        body: plainText(item.contentSnippet),
        sourceUrl,
      },
      knownRecords,
      knownSourceUrls
    );
    if (preCheck.duplicate) {
      result.skippedSimilar++;
      continue;
    }

    const priorAttempt = attempts.find((attempt) => canonicalizeSourceUrl(attempt.sourceUrl) === (canonUrl || sourceUrl));
    if (
      priorAttempt &&
      Date.now() - Date.parse(priorAttempt.attemptedAt) < RETRY_FAILED_REWRITE_AFTER_MS
    ) {
      continue;
    }

    const sourceText = plainText(item.contentSnippet);
    if (sourceText.length < 60) {
      result.failed++;
      result.messages.push(`Skipped "${item.title.slice(0, 100)}": the RSS item did not contain enough source text to rewrite safely.`);
      continue;
    }

    const nowIso = new Date().toISOString();
    attempts = [
      ...attempts.filter((attempt) => attempt.sourceUrl !== sourceUrl),
      { sourceUrl, attemptedAt: nowIso },
    ].slice(-MAX_STORED_ATTEMPTS);
    const { error: attemptsSaveError } = await service.from('site_settings').upsert({
      key: ATTEMPT_SETTINGS_KEY,
      value: { attempts },
      updated_at: nowIso,
    }, { onConflict: 'key' });
    if (attemptsSaveError) {
      throw new Error(`Could not record News Latest rewrite attempt: ${attemptsSaveError.message}`);
    }

    result.attempted++;
    try {
      const feed = feedByName.get(item.feedName);
      const enrichedSourceText = await fetchSourceArticleContext(sourceUrl, sourceText);
      const rewritten = await rewriteNewsWithGemini({
        title: item.title,
        excerpt: sourceText,
        content: enrichedSourceText,
        category: feed?.category || 'Local News',
        preserveSourceLanguage: true,
        maxDurationMs: 35_000,
        minSentences: 7,
        maxSentences: 15,
        existingRecentTitles: [...fingerprints.recentTitles, ...queuedTitles],
        historyContext: {
          triggerSource: 'auto_approve',
          sourceName: item.feedName,
          sourceUrl,
          skipSuccessLog: true,
        },
      });
      const rawBodyText = plainText(rewritten.content);
      const geo = classifyNewsGeographicalScope(
        rewritten.title,
        rawBodyText,
        item.feedName,
        rewritten.suggestedCategory || feed?.category || 'Local News',
        sourceUrl
      );
      const rewrittenSummary = sanitizeDateline(rawBodyText, geo.dateline, geo.scope);
      const leadExcerpt = plainText(rewritten.excerpt || '')
        .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
        .trim()
        .slice(0, 320);

      const postCheck = areStoriesDuplicate(
        {
          title: rewritten.title,
          rawTitle: item.title,
          body: rewrittenSummary,
          sourceUrl,
        },
        knownRecords,
        knownSourceUrls
      );
      if (postCheck.duplicate) {
        result.skippedSimilar++;
        continue;
      }

      const aiEvaluation = runAutomaticAiChecks({
        headline: rewritten.title,
        summary: rewrittenSummary,
        category: geo.category,
        district: geo.district,
        claims: [],
        sourceUrl,
        rawSourceTitle: item.title,
        isAiRewritten: true,
      });
      if (!aiEvaluation.passed) {
        result.failed++;
        const reasonText = `AI checks held "${rewritten.title.slice(0, 100)}": ${aiEvaluation.reasons.join('; ')}`;
        result.messages.push(reasonText);
        await recordAiHistoryEvent({
          service,
          eventType: 'auto_approve_ai_check_held',
          triggerSource: 'auto_approve',
          outcome: 'skipped_fluff',
          summary: reasonText,
          headline: rewritten.title,
          originalHeadline: item.title,
          excerpt: leadExcerpt,
          category: geo.category,
          district: geo.district,
          sourceName: item.feedName,
          sourceUrl,
          model: rewritten.modelUsed || null,
          durationMs: rewritten.durationMs || null,
          failures: aiEvaluation.reasons,
        });
        continue;
      }

      const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);
      const claims = {
        gemini_rewritten: true,
        ai_rewrite_success: true,
        engine_used: 'gemini_required_rewrite',
        excerpt: leadExcerpt,
        raw_source_title: item.title.slice(0, 300),
        raw_source_summary: sourceText.slice(0, 5000),
        ai_evaluation: aiEvaluation,
        auto_approved: true,
        scheduled_live_at: scheduledLiveAt.toISOString(),
        delay_minutes: delayMinutes,
        manual_review_required: false,
        auto_approval_email_required: true,
        auto_approval_email_sent: false,
      };
      const draftPayload = {
        source_name: item.feedName,
        source_url: sourceUrl,
        source_title: rewritten.title,
        published_at: item.pubDate,
        summary: rewrittenSummary,
        category: geo.category,
        district: geo.district,
        tags: [],
        claims,
        status: 'pending',
      };
      const { data: draft, error: insertError } = await service
        .from('ai_drafts')
        .insert(draftPayload)
        .select('id')
        .single();
      if (insertError) {
        if (insertError.code === '23505') {
          result.skippedSimilar++;
          continue;
        }
        throw new Error(`Could not add rewritten story to Auto-approving: ${insertError.message}`);
      }

      let emailSent = false;
      try {
        emailSent = await sendAutoApprovedEmailAlert({
          articleId: draft.id,
          headline: rewritten.title,
          summary: rewrittenSummary.slice(0, 1000),
          category: geo.category,
          scope: geo.scope,
          division: geo.scope === 'Local News'
            ? 'Jammu & Kashmir'
            : geo.scope === 'National' ? 'National' : 'Global Desk',
          district: geo.district,
          platform: 'News Latest — Gemini Rewrite',
          sourceName: item.feedName,
          sourceUrl,
          scheduledLiveAt,
          delayMinutes,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts?tab=auto_approving`,
        }, { service });
      } catch (emailError) {
        console.error('[AutoNewsLatest] Approval alert email failed:', emailError);
      }

      const { error: emailFlagError } = await service
        .from('ai_drafts')
        .update({
          claims: {
            ...claims,
            auto_approval_email_required: false,
            auto_approval_email_sent: emailSent,
            ...(emailSent ? { auto_approval_email_sent_at: new Date().toISOString() } : { auto_approval_email_failed: true }),
          },
        })
        .eq('id', draft.id);
      if (emailFlagError) {
        console.warn('[AutoNewsLatest] Could not record email status for draft:', draft.id, emailFlagError.message);
      }
      if (!emailSent) {
        result.emailFailures++;
      }
      result.queued++;
      recordStoryForFeedToday(feed || { name: item.feedName, url: sourceUrl }, todayUsage, item.title);
      await recordAiHistoryEvent({
        service,
        eventType: 'auto_approve_queued',
        triggerSource: 'auto_approve',
        outcome: 'auto_approved',
        summary: `Auto-Approve queued (${delayMinutes}m countdown): "${rewritten.title.slice(0, 130)}"`,
        headline: rewritten.title,
        originalHeadline: item.title,
        excerpt: leadExcerpt,
        bodyPreview: rewrittenSummary.slice(0, 1800),
        highlights: [
          leadExcerpt || rewrittenSummary.slice(0, 300),
          `Scheduled live at ${scheduledLiveAt.toISOString()} (${delayMinutes}m delay)`,
          `Notification email: ${emailSent ? 'Sent' : 'Failed / Skipped'}`,
        ].filter(Boolean),
        category: geo.category,
        district: geo.district,
        sourceName: item.feedName,
        sourceUrl,
        model: rewritten.modelUsed || null,
        durationMs: rewritten.durationMs || null,
        draftId: draft.id,
        rawDetails: {
          scheduledLiveAt: scheduledLiveAt.toISOString(),
          delayMinutes,
          emailSent,
        },
      });
      if (canonUrl) knownSourceUrls.add(canonUrl);
      knownRecords.push({
        id: draft.id,
        source: 'staged',
        title: rewritten.title,
        rawTitle: item.title,
        body: rewrittenSummary,
        sourceUrl,
      });
      queuedTitles.push(rewritten.title);
    } catch (error) {
      if (error instanceof DuplicateTopicError) {
        result.skippedSimilar++;
        continue;
      }
      result.failed++;
      result.messages.push(error instanceof Error ? error.message : String(error));
      console.error('[AutoNewsLatest] Could not process RSS item:', item.link, error);
    }
  }

  if (result.queued > 0) {
    result.messages.push(`Gemini rewrote and queued ${result.queued} fresh News Latest story/stories. Alert email sent.`);
  } else if (result.messages.length === 0) {
    if (result.skippedSimilar > 0) {
      result.messages.push(`Skipped ${result.skippedSimilar} similar or already queued story/stories.`);
    } else if (result.skippedStale > 0) {
      result.messages.push(`Skipped ${result.skippedStale} stories outside the ${freshnessHours}-hour freshness window.`);
    } else {
      result.messages.push('No eligible fresh News Latest stories are waiting to be rewritten.');
    }
  }
  return result;
}
