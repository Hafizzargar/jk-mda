import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyNewsGeographicalScope } from '../taxonomy-options';
import { runAutomaticAiChecks } from './ai-checks';
import { sendAutoApprovedEmailAlert } from './email-notifier';
import { rewriteNewsWithGemini } from './required-ai-rewrite';
import { validateSourceUrl } from './ssrf-guard';
import { getConfiguredWireFeeds } from './wire-feeds';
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
const RETRY_FAILED_REWRITE_AFTER_MS = 15 * 60 * 1000;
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

export function hasSimilarNewsHeadline(title: string, knownTitles: string[]): boolean {
  const tokens = (value: string) => new Set(
    (value.normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
      .filter((token) => token.length > 1 && !NON_ENGLISH_TITLE_STOPWORDS.has(token))
  );
  const titleTokens = tokens(title);
  return knownTitles.some((knownTitle) => {
    if (areNewsTitlesDuplicate(title, knownTitle)) return true;
    if (!/[^\u0000-\u007f]/.test(title) || !/[^\u0000-\u007f]/.test(knownTitle)) return false;
    const knownTokens = tokens(knownTitle);
    if (titleTokens.size === 0 || knownTokens.size === 0) return false;
    let intersection = 0;
    for (const token of titleTokens) {
      if (knownTokens.has(token)) intersection++;
    }
    const union = new Set([...titleTokens, ...knownTokens]).size;
    const overlapMin = intersection / Math.min(titleTokens.size, knownTokens.size);
    return intersection >= 4 || (intersection >= 3 && overlapMin >= 0.5) || intersection / union >= 0.4;
  });
}

function readAttempts(value: unknown): RewriteAttempt[] {
  if (!isRecord(value) || !Array.isArray(value.attempts)) return [];
  return value.attempts.filter((attempt): attempt is RewriteAttempt =>
    isRecord(attempt) &&
    typeof attempt.sourceUrl === 'string' &&
    typeof attempt.attemptedAt === 'string'
  );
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
    ? Math.max(1, Math.min(60, delayMinutesValue))
    : 3;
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

  const [{ data: articles, error: articlesError }, { data: drafts, error: draftsError }, { data: attemptsRow, error: attemptsError }] =
    await Promise.all([
      service.from('articles')
        .select('title, source_url')
        .order('created_at', { ascending: false })
        .limit(200),
      service.from('ai_drafts')
        .select('source_title, source_url, claims')
        .order('created_at', { ascending: false })
        .limit(200),
      service.from('site_settings')
        .select('value')
        .eq('key', ATTEMPT_SETTINGS_KEY)
        .maybeSingle(),
    ]);
  if (articlesError) throw new Error(`Could not check published stories for duplicates: ${articlesError.message}`);
  if (draftsError) throw new Error(`Could not check queued stories for duplicates: ${draftsError.message}`);
  if (attemptsError) throw new Error(`Could not read News Latest rewrite attempts: ${attemptsError.message}`);

  const knownSourceUrls = new Set<string>();
  const knownTitles: string[] = [];
  for (const article of articles || []) {
    if (typeof article.source_url === 'string') knownSourceUrls.add(article.source_url.trim());
    if (typeof article.title === 'string') knownTitles.push(article.title);
  }
  for (const draft of drafts || []) {
    if (typeof draft.source_url === 'string') knownSourceUrls.add(draft.source_url.trim());
    if (typeof draft.source_title === 'string') knownTitles.push(draft.source_title);
    if (isRecord(draft.claims) && typeof draft.claims.raw_source_title === 'string') {
      knownTitles.push(draft.claims.raw_source_title);
    }
  }

  const disabledFeeds: string[] = Array.isArray(settings.disabled_wire_feeds)
    ? settings.disabled_wire_feeds.filter((item): item is string => typeof item === 'string')
    : [];
  const feeds = getConfiguredWireFeeds(settings, OFFICIAL_NEWS_FEEDS).filter((feed) =>
    !disabledFeeds.includes(feed.id) &&
    !disabledFeeds.includes(feed.url) &&
    !disabledFeeds.includes(feed.name)
  );
  const feedByName = new Map(feeds.map((feed) => [feed.name, feed]));
  items = items.filter((item) => feedByName.has(item.feedName));
  let attempts = readAttempts(attemptsRow?.value)
    .filter((attempt) => Date.now() - Date.parse(attempt.attemptedAt) < 24 * 60 * 60 * 1000);
  const maxStories = Math.max(1, Math.min(3, Math.floor(requestedLimit) || 1));
  const queuedTitles: string[] = [];

  for (const item of items) {
    if (result.attempted >= maxStories) break;

    if (!isNewsWithinFreshnessWindow(item.pubDate, freshnessHours)) {
      result.skippedStale++;
      continue;
    }

    const urlValidation = validateSourceUrl(item.link);
    if (!urlValidation.isValid || !urlValidation.normalizedUrl) {
      result.failed++;
      result.messages.push(`Skipped a feed item with an invalid source URL: ${item.title.slice(0, 100)}`);
      continue;
    }
    const sourceUrl = urlValidation.normalizedUrl;
    if (knownSourceUrls.has(sourceUrl)) {
      result.skippedSimilar++;
      continue;
    }
    if (hasSimilarNewsHeadline(item.title, [...knownTitles, ...queuedTitles])) {
      result.skippedSimilar++;
      continue;
    }

    const priorAttempt = attempts.find((attempt) => attempt.sourceUrl === sourceUrl);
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
      const rewritten = await rewriteNewsWithGemini({
        title: item.title,
        excerpt: sourceText,
        content: sourceText,
        category: feed?.category || 'Local News',
        preserveSourceLanguage: true,
        maxDurationMs: 35_000,
      });
      const rewrittenSummary = plainText(rewritten.content);
      const geo = classifyNewsGeographicalScope(
        rewritten.title,
        rewrittenSummary,
        item.feedName,
        rewritten.suggestedCategory || feed?.category || 'Local News',
        sourceUrl
      );

      if (hasSimilarNewsHeadline(rewritten.title, [...knownTitles, ...queuedTitles])) {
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
        result.messages.push(`AI checks held "${rewritten.title.slice(0, 100)}": ${aiEvaluation.reasons.join('; ')}`);
        continue;
      }

      const scheduledLiveAt = new Date(Date.now() + delayMinutes * 60 * 1000);
      const claims = {
        gemini_rewritten: true,
        ai_rewrite_success: true,
        engine_used: 'gemini_required_rewrite',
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
      const { data: draft, error: insertError } = await service
        .from('ai_drafts')
        .insert({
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
        })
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

      if (emailSent) {
        const { error: emailFlagError } = await service
          .from('ai_drafts')
          .update({
            claims: {
              ...claims,
              auto_approval_email_sent: true,
              auto_approval_email_sent_at: new Date().toISOString(),
            },
          })
          .eq('id', draft.id);
        if (emailFlagError) {
          result.failed++;
          result.messages.push(`Email was sent for "${rewritten.title}", but the queue could not record the email status. Publication is held for safety.`);
          continue;
        }
        result.queued++;
        knownSourceUrls.add(sourceUrl);
        queuedTitles.push(item.title);
        queuedTitles.push(rewritten.title);
      } else {
        const { error: holdError } = await service
          .from('ai_drafts')
          .update({
            claims: {
              ...claims,
              auto_approved: false,
              scheduled_live_at: null,
              delay_minutes: null,
              manual_review_required: true,
              auto_approval_email_sent: false,
              auto_approval_email_failed: true,
            },
          })
          .eq('id', draft.id);
        result.emailFailures++;
        result.messages.push(`"${rewritten.title}" was left for manual review because its auto-approval email could not be sent.`);
        if (holdError) {
          result.failed++;
          result.messages.push(`Could not hold "${rewritten.title}" for manual review: ${holdError.message}`);
        }
      }
    } catch (error) {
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
