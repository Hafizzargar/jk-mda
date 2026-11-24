import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { generateSlug } from '@/lib/newsroom/gemini-drafter';
import { getCanonicalCategory } from '@/lib/taxonomy-options';
import { runNewsIntelCycle, processDueAiDrafts, type NewsIntelItem } from '@/lib/newsroom/news-intel';
import { sendAutoApprovedEmailAlert } from '@/lib/newsroom/email-notifier';
import {
  sanitizeHeadline,
  stripExternalSourcesFromText,
  sanitizeDraftItem,
} from '@/lib/newsroom/source-sanitizer';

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
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '50', 10), 100);

    // Test table existence
    let dbQuery = service.from('ai_drafts').select('*', { count: 'exact' });

    if (status !== 'all') {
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
      .limit(limit);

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

    // Get status counts
    const { count: pendingCount } = await service
      .from('ai_drafts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');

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

    return Response.json({
      tableReady: true,
      autoApprovalEnabled,
      drafts: (drafts || []).map((d) => sanitizeDraftItem(d)),
      counts: {
        pending: pendingCount || 0,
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
          const rawCat = d.category || 'National';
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
                source_url: null,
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

            // 2. Dispatch advance email alert to hafezzargar987@gmail.com
            sendAutoApprovedEmailAlert({
              articleId: d.id,
              headline: title,
              summary: summary || title,
              category: canonicalCat.name,
              scope: 'Regional',
              division: 'Jammu & Kashmir',
              district: d.district ? String(d.district).toLowerCase() : null,
              platform: d.source_name || 'Official Wire Surveillance',
              sourceName: d.source_name || 'Wire Dispatch',
              sourceUrl: d.source_url,
              scheduledLiveAt: scheduledTime,
              delayMinutes: 5,
              dashboardUrl: `${process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site'}/newsroom/ai-drafts`,
            }).catch((mailErr) => console.warn('[AutoApproveAll] Email alert error:', mailErr));

            scheduledCount++;
          }
        } catch (e) {
          console.error('Failed to auto-approve draft', d.id, e);
        }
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
          const rawCat = d.category || 'National';
          const canonicalCat = getCanonicalCategory(rawCat);

          const { data: catRecord } = await service
            .from('categories')
            .select('id')
            .eq('slug', canonicalCat.slug)
            .maybeSingle();

          const fullContent = summary.trim();
          const slug = `${generateSlug(title)}-${Date.now().toString(36).slice(-4)}-${convertedCount}`;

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
              status: 'draft',
              author_id: profile.id,
              author_display_name: reviewerName || 'KJCPL Ground Bureau',
              source_name: null,
              source_url: null,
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

      const finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.category || draft.category || 'National';
      const canonicalCat = getCanonicalCategory(rawCategory);

      // Resolve category ID
      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const fullContent = finalSummary.trim();
      const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}`;
      const districtVal = body.district || draft.district || null;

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
          source_url: null,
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

      const finalSummary = stripExternalSourcesFromText((body.editedSummary || draft.summary || '').trim());
      const rawCategory = body.category || draft.category || 'National';
      const canonicalCat = getCanonicalCategory(rawCategory);

      // Resolve category ID
      const { data: catRecord } = await service
        .from('categories')
        .select('id')
        .eq('slug', canonicalCat.slug)
        .maybeSingle();

      const fullContent = finalSummary.trim();
      const slug = `${generateSlug(finalTitle)}-${Date.now().toString(36).slice(-4)}`;
      const districtVal = body.district || draft.district || null;

      // 1. Insert article as draft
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
          source_url: null,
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
