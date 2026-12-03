import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { generateSlug } from '@/lib/newsroom/gemini-drafter';
import {
  synthesizeEnglishNewsDraft,
  type SynthesizedDraft,
} from '@/lib/newsroom/ai-synthesizer';
import { isGeminiInCooldown } from '@/lib/newsroom/gemini-circuit-breaker';
import { areStoriesDuplicate, loadExistingNewsFingerprintSet } from '@/lib/newsroom/duplicate-guard';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

export const dynamic = 'force-dynamic';

interface WireSynthesizePayload {
  headline: string;
  summary?: string;
  source_name?: string;
  source_url?: string;
  category?: string;
  scope?: 'International' | 'National' | 'State (Jammu & Kashmir)' | 'Chenab Valley';
  auto_publish?: boolean;
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.create');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { user, service } = auth;
    let body: WireSynthesizePayload;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const {
      headline,
      summary = '',
      source_name = 'KJCPL Global Desk',
      source_url,
      category = 'International',
      auto_publish = true,
    } = body;

    if (!headline || typeof headline !== 'string' || headline.trim().length < 5) {
      return Response.json({ error: 'Headline is required (minimum 5 characters).' }, { status: 400 });
    }

    const breaker = await isGeminiInCooldown();
    if (breaker.inCooldown) {
      return Response.json(
        {
          error: `AI synthesizer circuit breaker is currently in cooldown until ${breaker.cooldownUntil} (${breaker.remainingMinutes}m remaining).`,
        },
        { status: 503 }
      );
    }

    const draft: SynthesizedDraft = await synthesizeEnglishNewsDraft({
      rawTitle: headline.trim(),
      rawDescription: summary.trim() || headline.trim(),
      channelName: source_name,
      category,
      region: category === 'International' ? 'International' : 'National',
      requireAi: true,
    });

    if (!draft.ai_assisted || !draft.headline || !draft.body_markdown) {
      return Response.json(
        { error: 'AI newsroom synthesizer was unable to draft article. Please try again.' },
        { status: 500 }
      );
    }

    const finalTitle = draft.headline.trim().slice(0, 250);
    const finalExcerpt = draft.summary.trim();
    const finalContent = draft.body_markdown.trim();

    const fingerprints = await loadExistingNewsFingerprintSet(service, {
      includeRejectedDrafts: true,
      articleLimit: 1000,
      draftLimit: 400,
    });
    const dupCheck = areStoriesDuplicate(
      {
        title: finalTitle,
        rawTitle: headline,
        body: finalContent,
        sourceUrl: source_url || null,
      },
      fingerprints.records,
      fingerprints.urls
    );
    if (dupCheck.duplicate) {
      await recordAiHistoryEvent({
        service,
        actorProfileId: user.id,
        actorLabel: user.email || 'Newsroom Staff',
        eventType: 'wire_duplicate_blocked',
        triggerSource: 'wire_synthesizer',
        outcome: 'skipped_duplicate',
        summary: `Wire Synthesizer blocked duplicate: "${finalTitle.slice(0, 120)}"`,
        headline: finalTitle,
        originalHeadline: headline,
        sourceName: source_name,
        sourceUrl: source_url || null,
        rawDetails: { duplicate: dupCheck },
      });
      return Response.json(
        {
          error: `Duplicate blocked: this story matches an already covered story ("${String(dupCheck.matchedTitle || '').slice(0, 160)}").`,
          duplicate: dupCheck,
        },
        { status: 409 }
      );
    }

    const slug = generateSlug(finalTitle);

    // Get author display name
    const { data: profile } = await service
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle();

    const authorDisplayName = profile?.display_name || user.email?.split('@')[0] || 'KJCPL World Desk';

    const status = auto_publish ? 'published' : 'review';
    const publishedAt = auto_publish ? new Date().toISOString() : null;

    const { data: article, error: insertError } = await service
      .from('articles')
      .insert({
        title: finalTitle,
        slug,
        excerpt: finalExcerpt,
        content: finalContent,
        category: draft.category || category,
        district: draft.district || null,
        author_id: user.id,
        author_display_name: authorDisplayName,
        featured_image_url: null, // Text-only website articles: images are reserved for FB/IG social broadcasts
        source_name,
        source_url: source_url || null,
        status,
        published_at: publishedAt,
        ai_assisted: true,
      })
      .select('id, title, slug, category, status, published_at')
      .single();

    if (insertError) {
      console.error('[WireSynthesizer] Database insert error:', insertError);
      await recordAiHistoryEvent({
        service,
        actorProfileId: user.id,
        actorLabel: user.email || 'Newsroom Staff',
        eventType: 'wire_synthesize_failed',
        triggerSource: 'wire_synthesizer',
        outcome: 'failed',
        summary: `Wire Synthesizer insert failed for "${finalTitle.slice(0, 120)}"`,
        headline: finalTitle,
        sourceName: source_name,
        sourceUrl: source_url || null,
        error: insertError.message,
      });
      return Response.json({ error: `Database insert failed: ${insertError.message}` }, { status: 500 });
    }

    await recordAiHistoryEvent({
      service,
      actorProfileId: user.id,
      actorLabel: user.email || 'Newsroom Staff',
      eventType: status === 'published' ? 'wire_synthesized_published' : 'wire_synthesized_review',
      triggerSource: 'wire_synthesizer',
      outcome: status === 'published' ? 'published' : 'queued',
      summary: `Wire Synthesizer ${status === 'published' ? 'published live' : 'queued for review'}: "${article.title.slice(0, 130)}"`,
      headline: article.title,
      originalHeadline: headline,
      excerpt: finalExcerpt,
      bodyPreview: finalContent.slice(0, 1800),
      highlights: [finalExcerpt, `Slug: ${article.slug}`].filter(Boolean),
      category: article.category,
      district: draft.district || null,
      sourceName: source_name,
      sourceUrl: source_url || null,
      articleId: article.id,
      model: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
    });

    return Response.json({
      success: true,
      message: `Story successfully synthesized and ${status === 'published' ? 'published' : 'queued for review'}!`,
      article: {
        id: article.id,
        title: article.title,
        slug: article.slug,
        category: article.category,
        status: article.status,
        url: `/en/international/${article.slug}`,
      },
    });
  } catch (error: any) {
    console.error('[WireSynthesizer] Unexpected error:', error);
    return Response.json({ error: error.message || 'Internal server error.' }, { status: 500 });
  }
}
