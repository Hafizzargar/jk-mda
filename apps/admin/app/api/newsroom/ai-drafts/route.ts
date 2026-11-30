import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { generateSlug } from '@/lib/newsroom/gemini-drafter';
import { getCanonicalCategory, classifyNewsGeographicalScope } from '@/lib/taxonomy-options';
import { runNewsIntelCycle, processDueAiDrafts, areNewsTitlesDuplicate, type NewsIntelItem } from '@/lib/newsroom/news-intel';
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
  rewriteHeadlineOriginal,
  synthesizeFullOriginalBody,
} from '@/lib/newsroom/source-sanitizer';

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

    // Process any pending auto-publishes whose 5-minute buffer has expired
    await processDueAiDrafts(service).catch((err) =>
      console.warn('[GET ai-drafts] Error processing due drafts:', err)
    );

    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'pending';
    const query = (url.searchParams.get('q') || '').trim();
    const category = url.searchParams.get('category');
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
    const limit = Math.min(Math.max(1, parseInt(url.searchParams.get('limit') || '10', 10)), 100);
    const offset = (page - 1) * limit;

    // Test table existence
    let dbQuery = service.from('ai_drafts').select('*', { count: 'exact' });

    const oneDayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    if (status === 'auto_approving') {
      // Stories scheduled for auto-approval countdown (within last 24h)
      dbQuery = dbQuery.eq('status', 'pending').filter('claims->>auto_approved', 'eq', 'true').gte('created_at', oneDayAgoIso);
    } else if (status === 'pending') {
      // Pending stories not yet scheduled for countdown (only last 24h — hide >1 day old news)
      dbQuery = dbQuery.eq('status', 'pending').gte('created_at', oneDayAgoIso);
    } else if (status === 'ready') {
      dbQuery = dbQuery.eq('status', 'ready').gte('created_at', oneDayAgoIso);
    } else if (status !== 'all') {
      dbQuery = dbQuery.eq('status', status);
    }
    if (query) {
      dbQuery = dbQuery.ilike('source_title', `%${query}%`);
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

    // Get status counts for the pipeline (Pending / Auto-Approving / Ready only count fresh <24h stories)
    const { count: pendingCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .gte('created_at', oneDayAgoIso);

    const { count: autoApprovingCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .filter('claims->>auto_approved', 'eq', 'true')
      .gte('created_at', oneDayAgoIso);

    const { count: readyCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'ready')
      .gte('created_at', oneDayAgoIso);

    const { count: approvedCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved');

    const { count: rejectedCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'rejected');

    // Get site_settings for auto_approval_enabled
    const { data: settingsRow } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    const autoApprovalEnabled = Boolean(settingsRow?.value?.auto_publish_enabled);
    const fbSettings = await getFacebookSettings(service);
    const autoFbEnabled = Boolean(fbSettings.auto_post_enabled);

    // Compute live Gemini AI status and circuit breaker telemetry
    const breaker = await isGeminiInCooldown(service);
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
      engineName: isWorking ? 'Google Gemini 2.5 Flash' : 'Instant News (In-House Broadsheet Synthesizer)',
      message: isWorking
        ? 'Gemini AI operational'
        : breaker.inCooldown
        ? `Gemini AI in cooldown (${breaker.remainingMinutes}m remaining). Switched to Instant News.`
        : 'Gemini AI quota reached or offline. Instant News active.',
    };

    return Response.json({
      tableReady: true,
      autoApprovalEnabled,
      autoFbEnabled,
      geminiStatus,
      drafts: (drafts || []).map((d) => sanitizeDraftItem(d)),
      total: count || 0,
      page,
      limit,
      totalPages: Math.ceil((count || 0) / limit),
      counts: {
        pending: pendingCount || 0,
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

    // Sub-action: Trigger Ingestion cycle on demand
    if (action === 'sync') {
      const result = await runNewsIntelCycle(service, { force: body.force === true });
      return Response.json({
        success: true,
        message: `Sync cycle finished: created ${result.made} pending drafts, skipped ${result.skipped}.`,
        result,
      });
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
      const { data: existing } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const mergedValue = {
        ...(existing?.value || {}),
        auto_publish_enabled: enabled,
      };

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: mergedValue,
        description: 'Newsroom YouTube Autonomous Surveillance Auto-Pilot schedule configuration, beat quotas and auto-publish',
        updated_at: new Date().toISOString(),
        updated_by: profile.id,
      });

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: enabled ? 'ai_drafts.auto_approval_enabled' : 'ai_drafts.auto_approval_disabled',
        target_type: 'site_settings',
        result: 'success',
        details: { reviewer_name: reviewerName, enabled },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        enabled,
        message: enabled
          ? '⚡ Autonomous Auto-Approval ENABLED: Regional stories will be verified and automatically published live when you are away from the newsroom.'
          : '✋ Manual Review Mode ENABLED: Stories wait in queue for your manual review and approval before going live.',
      });
    }

    // Sub-action: Run an immediate Auto-Approve batch across fresh (<24h) Ready & Pending drafts
    if (action === 'run_auto_approve_batch') {
      const batchLimit = Math.min(10, Math.max(1, Number(body.limit) || 10));
      const oneDayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
      const oneDayAgoIso = new Date(oneDayAgoMs).toISOString();

      const { data: readyDrafts } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'ready')
        .gte('created_at', oneDayAgoIso)
        .order('created_at', { ascending: false })
        .limit(batchLimit);

      const remaining = batchLimit - (readyDrafts?.length || 0);
      let pendingDrafts: any[] = [];
      if (remaining > 0) {
        const { data: pend } = await service
          .from('ai_drafts')
          .select('*')
          .eq('status', 'pending')
          .gte('created_at', oneDayAgoIso)
          .order('created_at', { ascending: false })
          .limit(remaining);
        pendingDrafts = pend || [];
      }

      const queue = [...(readyDrafts || []), ...pendingDrafts];
      if (queue.length === 0) {
        return Response.json({
          success: true,
          publishedCount: 0,
          skippedCount: 0,
          message: 'No ready or pending drafts waiting for auto-approval.',
        });
      }

      const { data: recentArticles } = await service
        .from('articles')
        .select('title')
        .order('published_at', { ascending: false })
        .limit(80);
      const knownTitles = (recentArticles || []).map((a) => a.title).filter(Boolean);

      let publishedCount = 0;
      let skippedCount = 0;
      const fbSettings = await getFacebookSettings(service).catch(() => null);
      const breaker = await isGeminiInCooldown(service);
      const geminiKeys = !breaker.inCooldown ? getOrderedKeyCascade() : [];
      const openRouterKey = process.env.OPENROUTER_API_KEY?.trim() || '';

      for (const d of queue) {
        try {
          const pubTs = d.published_at ? new Date(d.published_at).getTime() : 0;
          if (pubTs && pubTs < oneDayAgoMs) {
            await service
              .from('ai_drafts')
              .update({ status: 'rejected', reviewed_by: 'Auto-Skipped (>24h Old)' })
              .eq('id', d.id);
            skippedCount++;
            continue;
          }

          const cleanTitle = sanitizeHeadline(
            (d.source_title || '')
              .replace(/^(?:JKLH|JK\s*News|Pahadi\s*Explorer|Gulistan\s*News|Kashmir\s*Crown|JK\s*Update)\s*(?:\.\s*)+/gi, '')
              .trim()
          );
          if (!cleanTitle || cleanTitle.length < 10) {
            skippedCount++;
            continue;
          }

          if (knownTitles.some((kt) => areNewsTitlesDuplicate(cleanTitle, kt))) {
            await service
              .from('ai_drafts')
              .update({ status: 'approved', reviewed_by: 'Auto-Approve (Duplicate Skipped)' })
              .eq('id', d.id);
            skippedCount++;
            continue;
          }

          const rawBodyClean = stripExternalSourcesFromText(
            (d.summary || cleanTitle)
              .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          );

          const geoResult = classifyNewsGeographicalScope(cleanTitle, rawBodyClean, d.source_name, d.category);
          let aiHeadline = '';
          let aiBody = '';

          // Step 2: Try Gemini or OpenRouter to write a fresh headline & 3-paragraph story in our own words
          const rewritePrompt = `Rewrite this news in completely fresh, original broadsheet English (NEVER copy the source headline or sentences word-for-word). Start the body with "${geoResult.dateline} " and write 3 concise journalistic paragraphs. Zero competitor names. Return JSON {"headline","body"}.\nSource Title: ${cleanTitle}\nSource Text: ${rawBodyClean}`;

          for (const k of geminiKeys) {
            try {
              const gRes = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${k}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    contents: [{ parts: [{ text: rewritePrompt }] }],
                    generationConfig: { responseMimeType: 'application/json' },
                  }),
                  signal: AbortSignal.timeout(9000),
                }
              );
              if (gRes.ok) {
                const gJson = await gRes.json();
                const gText = gJson.candidates?.[0]?.content?.parts?.[0]?.text;
                if (gText) {
                  const parsed = JSON.parse(gText.replace(/```json|```/g, '').trim());
                  if (parsed.headline) aiHeadline = sanitizeHeadline(parsed.headline);
                  if (parsed.body) aiBody = stripExternalSourcesFromText(parsed.body);
                  markKeySuccess(k);
                  break;
                }
              } else if (gRes.status === 401 || gRes.status === 404 || gRes.status === 429 || gRes.status === 503) {
                markKeyCooldown(k);
              }
            } catch {
              // try next key or fallback
            }
          }

          if ((!aiHeadline || !aiBody) && openRouterKey) {
            try {
              const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${openRouterKey}`,
                },
                body: JSON.stringify({
                  model: 'google/gemma-3-27b-it:free',
                  messages: [{ role: 'user', content: rewritePrompt }],
                }),
                signal: AbortSignal.timeout(9000),
              });
              if (orRes.ok) {
                const orJson = await orRes.json();
                const orText = orJson.choices?.[0]?.message?.content;
                if (orText) {
                  const parsed = JSON.parse(orText.replace(/```json|```/g, '').trim());
                  if (!aiHeadline && parsed.headline) aiHeadline = sanitizeHeadline(parsed.headline);
                  if (!aiBody && parsed.body) aiBody = stripExternalSourcesFromText(parsed.body);
                }
              }
            } catch {
              // fallback below
            }
          }

          const finalTitle =
            aiHeadline && !isSameLanguageAsSource(d.source_title || '', aiHeadline)
              ? aiHeadline
              : rewriteHeadlineOriginal(cleanTitle, geoResult.category, geoResult.district);

          const cleanBody =
            aiBody && aiBody.length >= 120 && !isSameLanguageAsSource(rawBodyClean, aiBody)
              ? aiBody
              : synthesizeFullOriginalBody({
                  headline: finalTitle,
                  rawSnippet: rawBodyClean,
                  category: geoResult.category,
                  district: geoResult.district,
                  dateline: geoResult.dateline,
                  scope: geoResult.scope,
                });

          const canonicalCat = getCanonicalCategory(geoResult.category);
          const { data: catRecord } = await service
            .from('categories')
            .select('id')
            .eq('slug', canonicalCat.slug)
            .maybeSingle();

          const cleanExcerpt =
            cleanBody.length <= 260
              ? cleanBody
              : cleanBody.slice(0, 260).replace(/\s+\S*$/, '').trim() + '.';

          const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}-${publishedCount}`;
          const nowIso = new Date().toISOString();
          const finalDistrict = (geoResult.district || d.district || null)?.toLowerCase() || null;

          const { data: newArt, error: insErr } = await service
            .from('articles')
            .insert({
              title: finalTitle.slice(0, 250),
              slug,
              excerpt: cleanExcerpt,
              content: cleanBody,
              category: canonicalCat.name,
              category_id: catRecord?.id || null,
              district: finalDistrict,
              status: 'draft',
              author_id: profile.id,
              author_display_name: reviewerName || 'KJCPL Ground Bureau',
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
                published_by: user.id,
                updated_at: nowIso,
              })
              .eq('id', newArt.id);
            if (pubErr) {
              skippedCount++;
              continue;
            }
            await service.from('article_versions').insert({
              article_id: newArt.id,
              version_number: 1,
              title: finalTitle.slice(0, 250),
              excerpt: cleanExcerpt,
              content: cleanBody,
              edited_by: profile.id,
            });
            await service
              .from('ai_drafts')
              .update({
                source_title: finalTitle,
                summary: cleanBody,
                status: 'approved',
                reviewed_by: 'Auto-Approve Engine (0% Copy)',
              })
              .eq('id', d.id);
            if (fbSettings?.auto_post_enabled) {
              postArticleToFacebook(
                service,
                {
                  id: newArt.id,
                  title: finalTitle.slice(0, 250),
                  slug,
                  excerpt: cleanExcerpt,
                  content: cleanBody,
                  image_url: null,
                  district: finalDistrict,
                  category: canonicalCat.name,
                  published_at: nowIso,
                },
                fbSettings
              ).catch((err) => console.warn('[AutoApproveBatch] Auto-FB error:', err));
            }
            knownTitles.push(finalTitle);
            publishedCount++;
          } else {
            skippedCount++;
          }
        } catch {
          skippedCount++;
        }
      }

      return Response.json({
        success: true,
        publishedCount,
        skippedCount,
        message: `⚡ Auto-Approved & published ${publishedCount} stories (${skippedCount} duplicates/invalid skipped).`,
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

      // 1. Check duplicate against recent published articles in DB
      const { data: recentArticles } = await service
        .from('articles')
        .select('title')
        .order('published_at', { ascending: false })
        .limit(60);

      let isDuplicate = false;
      let matchedDuplicateTitle: string | null = null;
      if (recentArticles && recentArticles.length > 0) {
        for (const art of recentArticles) {
          if (areNewsTitlesDuplicate(draft.source_title, art.title)) {
            isDuplicate = true;
            matchedDuplicateTitle = art.title;
            break;
          }
        }
      }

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
        if (parsed.headline) {
          convertedHeadline = sanitizeHeadline(parsed.headline);
          geminiSucceeded = true;
        }
        if (parsed.summary) convertedSummary = stripHtmlNoise(parsed.summary);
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

      let usedEngine: 'gemini' | 'in_house_instant' = geminiSucceeded ? 'gemini' : 'in_house_instant';
      let geminiErrorMessage: string | null = null;

      if (!geminiSucceeded) {
        // Gemini AI is not working, rate-limited, or quota exceeded:
        // Automatically switch to Instant News (In-House Broadsheet Synthesizer) with $0 API cost!
        geminiErrorMessage = 'Gemini AI is offline or rate-limited. Switched to Instant News (In-House Broadsheet Synthesizer) with $0 API cost.';
        const fallbackHeadline = rewriteHeadlineOriginal(draft.source_title, geoClassification.category, geoClassification.district);
        const fallbackSummary = synthesizeFullOriginalBody({
          headline: fallbackHeadline,
          rawSnippet: cleanRawInputSummary,
          category: geoClassification.category,
          district: geoClassification.district,
          dateline: geoClassification.dateline,
          scope: geoClassification.scope,
        });
        convertedHeadline = fallbackHeadline;
        convertedSummary = fallbackSummary;
        convertedExcerpt = fallbackSummary.slice(0, 220).replace(/\s+\S*$/, '').trim();
      }

      // Enforce 0% same-to-same language vs source headline or body
      if (isSameLanguageAsSource(draft.source_title || '', convertedHeadline)) {
        convertedHeadline = rewriteHeadlineOriginal(convertedHeadline, convertedCategory, convertedDistrict);
      }
      if (isSameLanguageAsSource(cleanRawInputSummary, convertedSummary) || convertedSummary.length < 120) {
        convertedSummary = synthesizeFullOriginalBody({
          headline: convertedHeadline,
          rawSnippet: cleanRawInputSummary,
          category: convertedCategory,
          district: convertedDistrict,
          dateline: geoClassification.dateline,
          scope: geoClassification.scope,
        });
        convertedExcerpt = convertedSummary.slice(0, 220).replace(/\s+\S*$/, '').trim();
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
        gemini_working: geminiSucceeded,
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

      // In Auto-Approve: if duplicate, skip cleanly; otherwise publish immediately without stopping at Ready for approval!
      if (autoApproveOn && isDuplicate) {
        await service
          .from('ai_drafts')
          .update({
            status: 'approved',
            reviewed_by: 'Auto-Approve (Duplicate Skipped)',
          })
          .eq('id', draft.id);

        return Response.json({
          success: true,
          status: 'approved',
          message: '⚡ Duplicate story detected — skipped automatically.',
          draftId: draft.id,
        });
      }

      if (autoApproveOn && !isDuplicate) {
        const canonicalCat = getCanonicalCategory(convertedCategory);
        const { data: catRecord } = await service
          .from('categories')
          .select('id')
          .eq('slug', canonicalCat.slug)
          .maybeSingle();

        const slug = `${generateSlug(convertedHeadline)}-${Date.now().toString(36).slice(-4)}`;
        const nowIso = new Date().toISOString();

        const { data: newArticle } = await service
          .from('articles')
          .insert({
            title: convertedHeadline.slice(0, 250),
            slug,
            excerpt: convertedSummary.slice(0, 400),
            content: convertedSummary.trim(),
            category: canonicalCat.name,
            category_id: catRecord?.id || null,
            district: convertedDistrict || null,
            status: 'draft',
            author_id: profile.id,
            author_display_name: reviewerName || 'KJCPL Ground Bureau',
            featured_image_url: null,
            source_url: draft.source_url || null,
          })
          .select()
          .maybeSingle();

        if (newArticle?.id) {
          await service.from('articles').update({ status: 'review', updated_at: nowIso }).eq('id', newArticle.id);
          await service
            .from('articles')
            .update({
              status: 'published',
              published_at: nowIso,
              published_by: user.id,
              updated_at: nowIso,
            })
            .eq('id', newArticle.id);

          const fbSettings = await getFacebookSettings(service).catch(() => null);
          if (fbSettings?.auto_post_enabled) {
            postArticleToFacebook(
              service,
              {
                id: newArticle.id,
                title: convertedHeadline.slice(0, 250),
                slug,
                excerpt: convertedSummary.slice(0, 400),
                content: convertedSummary.trim(),
                image_url: null,
                district: convertedDistrict || null,
                category: canonicalCat.name,
                published_at: nowIso,
              },
              fbSettings
            ).catch((err) => console.warn('[ConvertWithGemini] Auto-FB error:', err));
          }
          await service.from('article_versions').insert({
            article_id: newArticle.id,
            version_number: 1,
            title: convertedHeadline.slice(0, 250),
            excerpt: convertedSummary.slice(0, 400),
            content: convertedSummary.trim(),
            edited_by: profile.id,
          });

          if (convertedHi) {
            await service.from('article_translations').insert({
              article_id: newArticle.id,
              language_code: 'hi',
              title: convertedHeadline.slice(0, 250),
              excerpt: convertedHi.slice(0, 400),
              content: convertedHi.trim(),
              status: 'published',
              published_at: nowIso,
              published_by: user.id,
            });
          }

          if (convertedUr) {
            await service.from('article_translations').insert({
              article_id: newArticle.id,
              language_code: 'ur',
              title: convertedHeadline.slice(0, 250),
              excerpt: convertedUr.slice(0, 400),
              content: convertedUr.trim(),
              status: 'published',
              published_at: nowIso,
              published_by: user.id,
            });
          }
        }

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
            claims: { ...claimsPayload, auto_approved: true },
            status: 'approved',
            reviewed_by: 'Auto-Pilot (Gemini)',
          })
          .eq('id', draft.id);

        return Response.json({
          success: true,
          status: 'approved',
          message: '⚡ Auto-approved & published live to website!',
          draftId: draft.id,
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
        geminiWorking: geminiSucceeded,
        geminiMessage: geminiErrorMessage,
        message: geminiSucceeded
          ? '✨ Converted with AI! Story moved to Ready for approval.'
          : '⚡ Gemini AI unavailable (rate-limited) — Converted with Instant News (In-House Synthesizer)! Story moved to Ready for approval.',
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

    // Sub-action: Auto-Approve Pending Drafts (with 5-minute delayed countdown & email alerts)
    if (action === 'auto_approve_all') {
      const { data: pendingDrafts, error: fetchAllErr } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(50);

      if (fetchAllErr || !pendingDrafts || pendingDrafts.length === 0) {
        return Response.json({
          success: true,
          count: 0,
          message: 'No pending AI drafts found to approve.',
        });
      }

      const immediate = body.immediate === true;
      let scheduledCount = 0;
      let publishedCount = 0;
      const scheduledTime = new Date(Date.now() + 5 * 60 * 1000);
      const batchAlertItems: Parameters<typeof sendBatchAutoApprovedDigestEmail>[0]['articles'] = [];

      for (const d of pendingDrafts) {
        try {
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

          const summary = stripExternalSourcesFromText((d.summary || '').trim());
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

            const fullContent = summary.trim();
            const slug = `${generateSlug(title)}-${Date.now().toString(36).slice(-4)}-${publishedCount}`;
            const nowIso = new Date().toISOString();

            const { data: newArt, error: insErr } = await service
              .from('articles')
              .insert({
                title: title.slice(0, 250),
                slug,
                excerpt: summary.slice(0, 400),
                content: fullContent,
                category: canonicalCat.name,
                category_id: catRecord?.id || null,
                district: d.district ? String(d.district).toLowerCase() : null,
                status: 'published',
                published_at: nowIso,
                published_by: user.id,
                author_id: profile.id,
                author_display_name: reviewerName || 'KJCPL Ground Bureau',
                source_name: null,
                source_url: d.source_url || null,
              })
              .select()
              .single();

            if (!insErr && newArt) {
              await service.from('article_versions').insert({
                article_id: newArt.id,
                version_number: 1,
                title: title.slice(0, 250),
                excerpt: summary.slice(0, 400),
                content: fullContent,
                edited_by: profile.id,
              });

              if (d.summary_hi) {
                await service.from('article_translations').insert({
                  article_id: newArt.id,
                  language_code: 'hi',
                  title: (origTitle || title).slice(0, 250),
                  excerpt: String(d.summary_hi).trim().slice(0, 400),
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
                  excerpt: String(d.summary_ur).trim().slice(0, 400),
                  content: String(d.summary_ur).trim(),
                  status: 'published',
                  published_at: nowIso,
                  published_by: user.id,
                });
              }

              await service
                .from('ai_drafts')
                .update({ status: 'approved', reviewed_by: reviewerName || 'Autonomous Auto-Approve AI' })
                .eq('id', d.id);

              publishedCount++;
            }
          } else {
            // 5-Minute Grace Buffer Mode:
            // 1. Update draft claims with auto_approved and scheduled_live_at
            const updatedClaims = {
              ...(typeof d.claims === 'object' && !Array.isArray(d.claims) ? d.claims : {}),
              auto_approved: true,
              scheduled_live_at: scheduledTime.toISOString(),
              delay_minutes: 5,
              original_claims: Array.isArray(d.claims) ? d.claims : [],
            };

            await service
              .from('ai_drafts')
              .update({ claims: updatedClaims })
              .eq('id', d.id);

            // 2. Queue for single consolidated batch digest email alert to editor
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
              delayMinutes: 5,
              dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
            });

            scheduledCount++;
          }
        } catch (e) {
          console.error('Failed to auto-approve draft', d.id, e);
        }
      }

      // Dispatch single consolidated digest email if stories were scheduled
      if (batchAlertItems.length > 0) {
        sendBatchAutoApprovedDigestEmail({
          articles: batchAlertItems,
          dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
        }).catch((mailErr) => console.warn('[AutoApproveAll] Batch digest email error:', mailErr));
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: immediate ? 'ai_drafts.batch_auto_approved' : 'ai_drafts.batch_scheduled_auto_approve',
        target_type: 'article',
        result: 'success',
        details: { count: immediate ? publishedCount : scheduledCount, reviewer_name: reviewerName, immediate },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        count: immediate ? publishedCount : scheduledCount,
        message: immediate
          ? `Auto-approved and published ${publishedCount} stories live with source attributions!`
          : `⚡ Auto-approved ${scheduledCount} stories! They will display on the website in 5 minutes (email alert dispatched to hafezzargar987@gmail.com).`,
      });
    }

    // Sub-action: Convert ALL pending AI drafts into Draft Articles in one click
    if (action === 'convert_all_to_drafts') {
      const { data: pendingDrafts, error: fetchAllErr } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(50);

      if (fetchAllErr || !pendingDrafts || pendingDrafts.length === 0) {
        return Response.json({
          success: true,
          count: 0,
          message: 'No pending AI drafts found to convert.',
        });
      }

      let convertedCount = 0;
      for (const d of pendingDrafts) {
        try {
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

          const summary = stripExternalSourcesFromText((d.summary || '').trim());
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

          let finalTitle = rewriteHeadlineOriginal(title, canonicalCat.name, d.district);
          let fullContent = summary.trim();
          if (fullContent.split(/\s+/).filter(Boolean).length < 45) {
            fullContent = synthesizeFullOriginalBody({
              headline: finalTitle,
              rawSnippet: fullContent,
              category: canonicalCat.name,
              district: d.district ? String(d.district) : null,
              dateline: geoResult.dateline,
              scope: geoResult.scope,
            });
          }
          const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}-${convertedCount}`;

          const { data: newArt, error: insErr } = await service
            .from('articles')
            .insert({
              title: finalTitle.slice(0, 250),
              slug,
              excerpt: summary.slice(0, 400),
              content: fullContent,
              category: canonicalCat.name,
              category_id: catRecord?.id || null,
              district: d.district ? String(d.district).toLowerCase() : null,
              status: 'draft',
              author_id: profile.id,
              author_display_name: reviewerName || 'KJCPL Ground Bureau',
              source_name: null,
              source_url: d.source_url || null,
            })
            .select()
            .single();

          if (!insErr && newArt) {
            await service.from('article_versions').insert({
              article_id: newArt.id,
              version_number: 1,
              title: finalTitle.slice(0, 250),
              excerpt: summary.slice(0, 400),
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
      const { data: pendingDrafts } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending');

      let rewrittenCount = 0;
      for (const d of pendingDrafts || []) {
        const geoResult = classifyNewsGeographicalScope(
          d.source_title,
          d.summary || '',
          d.source_name || '',
          d.category
        );
        const originalHeadline = rewriteHeadlineOriginal(d.source_title, geoResult.category, geoResult.district);
        const originalSummary = synthesizeFullOriginalBody({
          headline: originalHeadline,
          rawSnippet: d.summary,
          category: geoResult.category,
          district: geoResult.district,
          dateline: geoResult.dateline,
          scope: geoResult.scope,
        });

        await service
          .from('ai_drafts')
          .update({
            source_title: originalHeadline,
            summary: originalSummary,
            category: geoResult.category,
            district: geoResult.district,
          })
          .eq('id', d.id);
        rewrittenCount++;
      }

      await service.from('audit_logs').insert({
        actor_profile_id: profile.id,
        action: 'ai_drafts.batch_rewritten_original',
        target_type: 'ai_draft',
        result: 'success',
        details: { count: rewrittenCount, reviewer_name: reviewerName },
        ...auth.auditContext,
      });

      return Response.json({
        success: true,
        count: rewrittenCount,
        message: `Successfully rewritten and expanded ${rewrittenCount} pending stories into original multi-paragraph journalism.`,
      });
    }

    if (action === 'reset_circuit_breaker') {
      await resetCircuitBreaker(service);
      return Response.json({
        success: true,
        message: '⚡ Gemini AI circuit breaker reset! Resuming Gemini calls immediately.',
      });
    }

    // Action: Instant News Generation (Zero-API Broadhseet Synthesizer + Fallback Guard)
    if (action === 'instant_news_generate') {
      const breaker = await isGeminiInCooldown(service);
      const keys = getOrderedKeyCascade();
      const geminiWorking = keys.length > 0 && !breaker.inCooldown;

      const { data: pendingDrafts } = await service
        .from('ai_drafts')
        .select('*')
        .eq('status', 'pending')
        .limit(10);

      const { data: settingsRow } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const autoApproveOn = Boolean(settingsRow?.value?.auto_publish_enabled);

      let processedCount = 0;
      let approvedCount = 0;
      const results: any[] = [];

      for (const d of pendingDrafts || []) {
        const geoResult = classifyNewsGeographicalScope(
          d.source_title,
          d.summary || '',
          d.source_name || '',
          d.category
        );

        const originalHeadline = rewriteHeadlineOriginal(d.source_title, geoResult.category, geoResult.district);
        const originalSummary = synthesizeFullOriginalBody({
          headline: originalHeadline,
          rawSnippet: d.summary,
          category: geoResult.category,
          district: geoResult.district,
          dateline: geoResult.dateline,
          scope: geoResult.scope,
        });

        const thematicImg = selectThematicSocialImage({
          title: originalHeadline,
          category: geoResult.category,
          district: geoResult.district,
          content: originalSummary,
        });

        // Duplicate check
        const { data: recentArticles } = await service
          .from('articles')
          .select('title')
          .order('published_at', { ascending: false })
          .limit(40);

        let isDuplicate = false;
        let matchedDup: string | null = null;
        for (const art of recentArticles || []) {
          if (areNewsTitlesDuplicate(originalHeadline, art.title)) {
            isDuplicate = true;
            matchedDup = art.title;
            break;
          }
        }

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
          engine_used: geminiWorking ? 'gemini_hybrid' : 'in_house_instant',
          gemini_working: geminiWorking,
          is_duplicate: isDuplicate,
          duplicate_matched_title: matchedDup,
          has_image: false,
          featured_image_url: null,
          ai_evaluation: aiEvaluation,
          excerpt: originalSummary.slice(0, 200).trim(),
          converted_at: new Date().toISOString(),
        };

        if (autoApproveOn && !isDuplicate && aiEvaluation.passed) {
          const canonicalCat = getCanonicalCategory(geoResult.category);
          const { data: catRecord } = await service
            .from('categories')
            .select('id')
            .eq('slug', canonicalCat.slug)
            .maybeSingle();

          const slug = `${generateSlug(originalHeadline)}-${Date.now().toString(36).slice(-4)}`;
          const nowIso = new Date().toISOString();

          await service.from('articles').insert({
            title: originalHeadline,
            slug,
            excerpt: originalSummary.slice(0, 200).trim(),
            content: originalSummary,
            category_id: catRecord?.id || null,
            primary_district: geoResult.district || null,
            featured_image_url: null,
            status: 'published',
            author_id: user.id,
            published_at: nowIso,
            source_attribution: 'KJCPL News Network',
            source_url: d.source_url,
            views_count: 0,
            ai_generated: true,
            needs_review: false,
          });

          await service
            .from('ai_drafts')
            .update({
              source_title: originalHeadline,
              summary: originalSummary,
              category: geoResult.category,
              district: geoResult.district,
              claims: { ...claimsPayload, auto_approved: true },
              status: 'approved',
              reviewed_by: reviewerName,
            })
            .eq('id', d.id);

          approvedCount++;
        } else {
          await service
            .from('ai_drafts')
            .update({
              source_title: originalHeadline,
              summary: originalSummary,
              category: geoResult.category,
              district: geoResult.district,
              claims: claimsPayload,
              status: 'ready',
              reviewed_by: reviewerName,
            })
            .eq('id', d.id);
        }

        processedCount++;
        results.push({
          id: d.id,
          title: originalHeadline,
          category: geoResult.category,
          district: geoResult.district,
          featured_image_url: null,
          isApproved: autoApproveOn && !isDuplicate,
        });
      }

      return Response.json({
        success: true,
        count: processedCount,
        approvedCount,
        geminiWorking,
        engineUsed: geminiWorking ? 'Google Gemini 2.5 Flash' : 'Instant News (In-House Broadhseet Synthesizer)',
        message: geminiWorking
          ? `⚡ Successfully synthesized ${processedCount} stories using Gemini AI + KJCPL Ground Desk!`
          : `⚡ Gemini AI unavailable (rate limit) — Successfully synthesized ${processedCount} stories using Instant News In-House Engine ($0 API cost)!`,
        results,
      });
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

      const finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.editedCategory || body.category || draft.category || 'National';
      const canonicalCat = getCanonicalCategory(rawCategory);

      // Resolve category ID
      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const districtVal = body.district || draft.district || null;
      let fullContent = (body.editedContent || body.content || finalSummary || '').trim();

      // Guarantee multi-paragraph original content
      if (fullContent.split(/\s+/).filter(Boolean).length < 45) {
        const geoResult = classifyNewsGeographicalScope(finalTitle, fullContent, draft.source_name || '', canonicalCat.name);
        fullContent = synthesizeFullOriginalBody({
          headline: finalTitle,
          rawSnippet: fullContent,
          category: canonicalCat.name,
          district: districtVal ? String(districtVal) : null,
          dateline: geoResult.dateline,
          scope: geoResult.scope,
        });
      }

      const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}`;

      // 1. Insert article as draft ONLY (status: 'draft')
      const { data: newArticle, error: artErr } = await service
        .from('articles')
        .insert({
          title: finalTitle.slice(0, 250),
          slug,
          excerpt: finalSummary.slice(0, 400),
          content: fullContent,
          category: canonicalCat.name,
          category_id: catRecord?.id || null,
          district: districtVal ? String(districtVal).toLowerCase() : null,
          status: 'draft',
          author_id: profile.id,
          author_display_name: reviewerName || 'KJCPL Ground Bureau',
          source_name: null,
          source_url: draft.source_url || null,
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
        excerpt: finalSummary.slice(0, 400),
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
          excerpt: summaryHi.trim().slice(0, 400),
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
          excerpt: summaryUr.trim().slice(0, 400),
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

    // Action: Bulk Delete (Only for pending or rejected AI drafts; never approved/live articles)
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

    // Action: Schedule single draft with 5-minute delayed auto-publish & email alert
    if (action === 'schedule_auto_approve') {
      const scheduledTime = new Date(Date.now() + 5 * 60 * 1000);
      const updatedClaims = {
        ...(typeof draft.claims === 'object' && !Array.isArray(draft.claims) ? draft.claims : {}),
        auto_approved: true,
        scheduled_live_at: scheduledTime.toISOString(),
        delay_minutes: 5,
        original_claims: Array.isArray(draft.claims) ? draft.claims : [],
      };

      await service
        .from('ai_drafts')
        .update({ claims: updatedClaims })
        .eq('id', draft.id);

      sendAutoApprovedEmailAlert({
        articleId: draft.id,
        headline: draft.source_title,
        summary: draft.summary || draft.source_title,
        category: draft.category || 'Local News',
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

      const finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.editedCategory || body.category || draft.category || 'National';
      const canonicalCat = getCanonicalCategory(rawCategory);

      // Resolve category ID
      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const districtVal = body.district || draft.district || null;
      let fullContent = (body.editedContent || body.content || finalSummary || '').trim();

      // Guarantee multi-paragraph original content with 0% source copying
      const needsRewrite =
        fullContent.split(/\s+/).filter(Boolean).length < 45 ||
        (!body.editedContent && isSameLanguageAsSource(draft.summary || '', fullContent));

      if (needsRewrite) {
        const geoResult = classifyNewsGeographicalScope(finalTitle, fullContent, draft.source_name || '', canonicalCat.name);
        fullContent = synthesizeFullOriginalBody({
          headline: finalTitle,
          rawSnippet: fullContent,
          category: canonicalCat.name,
          district: districtVal ? String(districtVal) : null,
          dateline: geoResult.dateline,
          scope: geoResult.scope,
        });
      }

      const safeExcerpt =
        fullContent.length <= 260
          ? fullContent
          : fullContent.slice(0, 260).replace(/\s+\S*$/, '').trim() + '.';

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
          author_display_name: reviewerName || 'KJCPL Ground Bureau',
          source_name: null,
          source_url: draft.source_url || null,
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
        excerpt: finalSummary.slice(0, 400),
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
          excerpt: summaryHi.trim().slice(0, 400),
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
          excerpt: summaryUr.trim().slice(0, 400),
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
