import { createClient } from '@supabase/supabase-js';
import { runAutonomousNewsDiscovery, processPendingAutoPublishes } from '@/lib/newsroom/autonomous-discovery';
import { runYouTubeHourlySync } from '@/lib/newsroom/youtube-monitor';
import { runNewsIntelCycle, processDueAiDrafts, areNewsTitlesDuplicate } from '@/lib/newsroom/news-intel';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  rewriteHeadlineOriginal,
  synthesizeFullOriginalBody,
} from '@/lib/newsroom/source-sanitizer';
import { classifyNewsGeographicalScope, getCanonicalCategory } from '@/lib/taxonomy-options';
import { generateSlug } from '@/lib/newsroom/gemini-drafter';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from '@/lib/newsroom/gemini-keys';
import { getFacebookSettings, postArticleToFacebook } from '@/lib/social/facebook';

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
  return overlap / Math.max(wordsA.length, wordsB.length) >= 0.72;
}

export const maxDuration = 60; // Allow up to 60s for background execution on Vercel
export const dynamic = 'force-dynamic';

function verifyCronAuthorization(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  // If CRON_SECRET is not configured in environment, allow local/internal calls
  if (!cronSecret) return true;

  const authHeader = request.headers.get('Authorization');
  const cronHeader = request.headers.get('x-cron-secret');

  if (cronHeader === cronSecret) return true;
  if (authHeader && authHeader.replace(/^Bearer\s+/i, '').trim() === cronSecret) return true;

  return false;
}

export async function GET(request: Request) {
  return handleCronExecution(request);
}

export async function POST(request: Request) {
  return handleCronExecution(request);
}

async function handleCronExecution(request: Request) {
  try {
    if (!verifyCronAuthorization(request)) {
      return Response.json({ error: 'Unauthorized: Invalid cron secret.' }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      return Response.json({ error: 'Supabase credentials not configured in environment.' }, { status: 500 });
    }

    const service = createClient(url, key, { auth: { persistSession: false } });

    console.log('[NewsroomCron] Checking KJCPL News Intelligence cycle...');

    // CPU Protection: Check when full internet discovery last executed
    let shouldRunFullScan = true;
    let currentSettingsValue: Record<string, any> = {};
    try {
      const { data: currentSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      currentSettingsValue = currentSettings?.value || {};

      // 1. Concurrency Mutex Lock: Prevent multiple parallel cron executions from racing
      const nowMs = Date.now();
      const lastExecutionStartedAt = currentSettingsValue.last_execution_started_at
        ? new Date(currentSettingsValue.last_execution_started_at).getTime()
        : 0;

      if (nowMs - lastExecutionStartedAt < 30 * 1000) {
        console.log('[NewsroomCron] Parallel cron cycle already executing within last 30s. Skipping redundant request.');
        return Response.json({
          success: true,
          skipped: true,
          message: 'Concurrent cron execution detected within 30s window. Redundant run dropped.',
        });
      }

      // Immediately record start timestamp to lock out subsequent concurrent triggers
      try {
        await service.from('site_settings').upsert({
          key: 'newsroom_auto_pilot',
          value: {
            ...currentSettingsValue,
            last_execution_started_at: new Date(nowMs).toISOString(),
          },
        });
      } catch {
        // Non-blocking timestamp update
      }

      const lastFullScanAt = currentSettingsValue.last_full_scan_at
        ? new Date(currentSettingsValue.last_full_scan_at).getTime()
        : 0;

      const configuredIntervalMinutes = Math.max(1, Number(currentSettingsValue.interval_minutes) || 60);
      // Throttle heavy external crawling dynamically to user's configured interval_minutes
      if (Date.now() - lastFullScanAt < configuredIntervalMinutes * 60 * 1000) {
        shouldRunFullScan = false;
      }
    } catch {
      // Continue with default
    }

    let discoveryResult: any = null;
    let broadcastResult: any = null;
    let wireFeedsResult: any = null;

    if (shouldRunFullScan) {
      console.log('[NewsroomCron] Running parallel external discovery & wire ingestion cycle...');
      const [discRes, ytRes, wireRes] = await Promise.allSettled([
        // 1. Autonomous Web Discovery (Google Search Grounding across beats)
        runAutonomousNewsDiscovery(service),
        // 2. Broadcast Surveillance (YouTube public feeds & video search)
        runYouTubeHourlySync(service, { autoPublish: Boolean(currentSettingsValue.auto_publish_enabled) }),
        // 3. Official Wire Feeds Ingestion & AI Synthesis (max 2 stories per cycle to keep execution fast)
        runNewsIntelCycle(service, { maxStories: 2 }),
      ]);

      if (discRes.status === 'fulfilled') discoveryResult = discRes.value;
      if (ytRes.status === 'fulfilled') broadcastResult = ytRes.value;
      if (wireRes.status === 'fulfilled') wireFeedsResult = wireRes.value;
    } else {
      console.log('[NewsroomCron] Skipping heavy external crawl (ran recently). Running fast auto-publish cycle only.');
    }

    // 4. Always process pending auto-publishes whose 5-min grace window has completed (fast, lightweight parallel execution)
    const [pubRes, dueRes] = await Promise.allSettled([
      processPendingAutoPublishes(service),
      processDueAiDrafts(service),
    ]);
    const autoPublishResult = pubRes.status === 'fulfilled' ? pubRes.value : { processed: 0, publishedIds: [] };
    const dueAiDraftsResult = dueRes.status === 'fulfilled' ? dueRes.value : { published: 0, errors: [] };

    // 5. If Auto-Approve is ON: automatically take up to 3 fresh (<24h) Ready/Pending drafts -> rewrite with AI -> publish live!
    let autoBatchPublished = 0;
    if (Boolean(currentSettingsValue.auto_publish_enabled)) {
      try {
        const oneDayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
        const oneDayAgoIso = new Date(oneDayAgoMs).toISOString();
        const { data: readyBatch } = await service
          .from('ai_drafts')
          .select('*')
          .in('status', ['ready', 'pending'])
          .gte('created_at', oneDayAgoIso)
          .order('status', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(3);

        if (readyBatch && readyBatch.length > 0) {
          const { data: recentArts } = await service
            .from('articles')
            .select('title')
            .order('published_at', { ascending: false })
            .limit(80);
          const knownTitles = (recentArts || []).map((a) => a.title).filter(Boolean);

          const { data: ownerProf } = await service
            .from('profiles')
            .select('id, display_name')
            .in('role_key', ['owner', 'superadmin'])
            .limit(1)
            .maybeSingle();

          const authorId = ownerProf?.id || '23fd1cf2-0822-4a19-8acd-a75906fff509';
          const authorName = ownerProf?.display_name || 'KJCPL Ground Bureau';

          for (const d of readyBatch) {
            try {
              const rawTitle = (d.source_title || '')
                .replace(/^(?:JKLH|JK\s*News|Pahadi\s*Explorer|Gulistan\s*News|Kashmir\s*Crown|JK\s*Update)\s*(?:\.\s*)+/gi, '')
                .trim();

              if (!rawTitle || knownTitles.some((kt) => areNewsTitlesDuplicate(rawTitle, kt))) {
                await service
                  .from('ai_drafts')
                  .update({ status: 'approved', reviewed_by: 'Auto-Pilot (Duplicate Skipped)' })
                  .eq('id', d.id);
                continue;
              }

              const cleanRaw = (d.summary || rawTitle)
                .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/&nbsp;/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();

              const geo = classifyNewsGeographicalScope(rawTitle, cleanRaw, d.source_name, d.category);
              let finalHeadline = rewriteHeadlineOriginal(rawTitle, geo.category, geo.district);
              let finalBody = '';
              let finalExcerpt = '';

              // Try Gemini / OpenRouter for genuine elevated wording if not already converted
              if (d.status === 'pending') {
                const aiPrompt = `Rewrite this news into an original, compelling broadsheet headline, 2-sentence excerpt, and 3-paragraph article starting with "${geo.dateline} ". Zero competitor names. Return JSON {"headline","excerpt","body"}. Title: ${rawTitle}\nContent: ${cleanRaw}`;
                const keys = getOrderedKeyCascade();
                for (const k of keys) {
                  try {
                    const gRes = await fetch(
                      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${k}`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          contents: [{ parts: [{ text: aiPrompt }] }],
                          generationConfig: { responseMimeType: 'application/json' },
                        }),
                        signal: AbortSignal.timeout(12000),
                      }
                    );
                    if (gRes.ok) {
                      const gJson = await gRes.json();
                      const gText = gJson.candidates?.[0]?.content?.parts?.[0]?.text;
                      if (gText) {
                        const parsed = JSON.parse(gText.replace(/```json|```/g, '').trim());
                        if (parsed.headline) finalHeadline = sanitizeHeadline(parsed.headline);
                        if (parsed.body) finalBody = stripExternalSourcesFromText(parsed.body);
                        if (parsed.excerpt) finalExcerpt = stripExternalSourcesFromText(parsed.excerpt);
                        markKeySuccess(k);
                        break;
                      }
                    } else if (gRes.status === 401 || gRes.status === 404 || gRes.status === 429 || gRes.status === 503) {
                      markKeyCooldown(k);
                    }
                  } catch {
                    // fallback below
                  }
                }
              } else {
                finalHeadline = sanitizeHeadline(rawTitle);
                finalBody = stripExternalSourcesFromText(cleanRaw);
              }

              if (!finalBody || finalBody.length < 120 || isSameLanguageAsSource(cleanRaw, finalBody)) {
                finalBody = synthesizeFullOriginalBody({
                  headline: finalHeadline,
                  rawSnippet: cleanRaw,
                  category: geo.category,
                  district: geo.district,
                  dateline: geo.dateline,
                  scope: geo.scope,
                });
              }

              if (isSameLanguageAsSource(rawTitle, finalHeadline)) {
                finalHeadline = rewriteHeadlineOriginal(rawTitle, geo.category, geo.district);
              }

              if (!finalExcerpt) {
                finalExcerpt =
                  finalBody.length <= 240
                    ? finalBody
                    : finalBody.slice(0, 240).replace(/\s+\S*$/, '').trim() + '.';
              }

              const canonicalCat = getCanonicalCategory(geo.category);
              const { data: catRec } = await service
                .from('categories')
                .select('id')
                .eq('slug', canonicalCat.slug)
                .maybeSingle();

              const slug = `${generateSlug(finalHeadline)}-${Date.now().toString(36).slice(-4)}-${autoBatchPublished}`;
              const nowIso = new Date().toISOString();

              const { data: newArt, error: insErr } = await service
                .from('articles')
                .insert({
                  title: finalHeadline.slice(0, 250),
                  slug,
                  excerpt: finalExcerpt,
                  content: finalBody,
                  category: canonicalCat.name,
                  category_id: catRec?.id || null,
                  district: geo.district ? geo.district.toLowerCase() : null,
                  status: 'draft',
                  author_id: authorId,
                  author_display_name: authorName,
                  featured_image_url: null,
                  source_name: null,
                  source_url: d.source_url || null,
                })
                .select('id')
                .single();

              if (!insErr && newArt?.id) {
                await service.from('articles').update({ status: 'review', updated_at: nowIso }).eq('id', newArt.id);
                const { error: pubErr } = await service
                  .from('articles')
                  .update({
                    status: 'published',
                    published_at: nowIso,
                    published_by: authorId,
                    updated_at: nowIso,
                  })
                  .eq('id', newArt.id);
                if (pubErr) continue;
                await service.from('article_versions').insert({
                  article_id: newArt.id,
                  version_number: 1,
                  title: finalHeadline.slice(0, 250),
                  excerpt: finalExcerpt,
                  content: finalBody,
                  edited_by: authorId,
                });
                await service
                  .from('ai_drafts')
                  .update({
                    source_title: finalHeadline,
                    summary: finalBody,
                    status: 'approved',
                    reviewed_by: 'Auto-Pilot Engine (0% Copy)',
                  })
                  .eq('id', d.id);
                const fbSettings = await getFacebookSettings(service).catch(() => null);
                if (fbSettings?.auto_post_enabled) {
                  postArticleToFacebook(
                    service,
                    {
                      id: newArt.id,
                      title: finalHeadline.slice(0, 250),
                      slug,
                      excerpt: finalExcerpt,
                      content: finalBody,
                      image_url: null,
                      district: geo.district ? geo.district.toLowerCase() : null,
                      category: canonicalCat.name,
                      published_at: nowIso,
                    },
                    fbSettings
                  ).catch((err) => console.warn('[NewsroomCron] Auto-FB error:', err));
                }
                knownTitles.push(finalHeadline);
                autoBatchPublished++;
              }
            } catch {
              // continue batch
            }
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Record persistent scan execution in site_settings
    try {
      const now = new Date();
      const intervalMinutes = Number(currentSettingsValue.interval_minutes) || 60;
      const nextScanAt = new Date(now.getTime() + intervalMinutes * 60 * 1000).toISOString();

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettingsValue,
          last_scan_at: now.toISOString(),
          ...(shouldRunFullScan ? { last_full_scan_at: now.toISOString() } : {}),
          next_scan_at: nextScanAt,
        },
        updated_at: now.toISOString(),
      });
    } catch {
      // Non-fatal
    }

    return Response.json({
      success: true,
      timestamp: new Date().toISOString(),
      worker: 'Railway Scheduled Worker (60m cadence)',
      policy: 'Autonomous News Intelligence Engine',
      discovery: discoveryResult,
      broadcastSurveillance: broadcastResult,
      wireFeeds: wireFeedsResult,
      autoPublish: autoPublishResult,
    });
  } catch (error: any) {
    console.error('[RailwayScheduledWorker] Cron execution failed:', error);
    return Response.json(
      {
        success: false,
        error: error.message || 'Cron execution failed.',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

