import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { getCanonicalCategory } from '@/lib/taxonomy-options';
import { getRecommendedEditorialImage } from '@/lib/newsroom/ai-synthesizer';
import { sendNewsApprovalAlert } from '@/lib/newsroom/email-notifier';
import { runAutomaticAiChecks } from '@/lib/newsroom/ai-checks';
import { areStoriesDuplicate, loadExistingNewsFingerprintSet } from '@/lib/newsroom/duplicate-guard';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const body = await request.json();
    const { url, raw_text, source_name, platform = 'auto' } = body;

    if (!url && !raw_text) {
      return Response.json(
        { error: 'Please provide either a post URL (Facebook, Instagram, YouTube) or raw text.' },
        { status: 400 }
      );
    }

    let detectedPlatform = platform;
    let extractedText = raw_text || '';
    let extractedTitle = '';

    // Auto-detect platform from URL
    if (url) {
      const lowerUrl = url.toLowerCase();
      if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) {
        detectedPlatform = 'youtube';
      } else if (lowerUrl.includes('facebook.com') || lowerUrl.includes('fb.watch') || lowerUrl.includes('fb.com')) {
        detectedPlatform = 'facebook';
      } else if (lowerUrl.includes('instagram.com') || lowerUrl.includes('instagr.am')) {
        detectedPlatform = 'instagram';
      } else {
        detectedPlatform = 'web';
      }

      // If no raw_text supplied, attempt resilient OpenGraph metadata extraction
      if (!extractedText) {
        // Multi-agent crawler headers: WhatsApp and Facebook crawler bypass standard consumer login redirects
        const crawlerUserAgents = [
          'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
          'WhatsApp/2.21.12.21 A',
          'Twitterbot/1.0',
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        ];

        for (const userAgent of crawlerUserAgents) {
          try {
            const res = await fetch(url, {
              headers: {
                'User-Agent': userAgent,
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8,ur;q=0.7',
              },
              signal: AbortSignal.timeout(7000),
            });

            if (res.ok) {
              const html = await res.text();

              // Skip login walls
              if (html.includes('<title>Log in to Facebook') || html.includes('<title>Login • Instagram')) {
                continue;
              }

              // Extract og:description or meta description
              const ogDescMatch =
                html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i) ||
                html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i);

              // Extract og:title or title tag
              const ogTitleMatch =
                html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i) ||
                html.match(/<title>([^<]+)<\/title>/i);

              const decodeEntities = (s: string) =>
                s
                  .replace(/&amp;/g, '&')
                  .replace(/&quot;/g, '"')
                  .replace(/&#039;|&apos;/g, "'")
                  .replace(/&lt;/g, '<')
                  .replace(/&gt;/g, '>');

              if (ogTitleMatch && !extractedTitle) {
                const title = decodeEntities(ogTitleMatch[1].trim());
                if (!title.toLowerCase().includes('log in') && !title.toLowerCase().includes('facebook')) {
                  extractedTitle = title;
                }
              }

              if (ogDescMatch && !extractedText) {
                const desc = decodeEntities(ogDescMatch[1].trim());
                if (!desc.toLowerCase().includes('log in to facebook') && desc.length > 10) {
                  extractedText = desc;
                  break; // Found good description!
                }
              }
            }
          } catch (fetchErr) {
            console.warn('[Social Ingestion] Crawler probe error:', fetchErr);
          }
        }
      }
    }

    const finalInputText = `${extractedTitle ? extractedTitle + '\n\n' : ''}${extractedText || url || 'Social news broadcast'}`;

    // Prompt Gemini with the 80/10/10 J&K mandate and multilingual rural dispatch understanding
    const prompt = `
You are a senior investigative editor at KJCPL (KJCPL News Network).
Your task is to analyze this breaking social broadcast from ${detectedPlatform.toUpperCase()} and formulate a 100% ORIGINAL, professional news article in English, with accurate regional datelines, verified claims, and complete Hindi & Urdu translations.

RAW SOCIAL BROADCAST:
Source Platform: ${detectedPlatform.toUpperCase()}
Source Identity: ${source_name || 'Social Wire Broadcast'}
URL Reference: ${url || 'Direct Ground Submission'}
Content Information:
"""${finalInputText.slice(0, 3500)}"""

EDITORIAL INSTRUCTIONS:
⏰ STRICT FRESHNESS & RURAL ACCURACY:
- Prioritize grassroots news from rural Jammu & Kashmir: Chenab Valley (Doda, Kishtwar, Ramban, Bhadarwah, Banihal, Gundoh, Thathri), Pir Panjal (Rajouri, Poonch, Mendhar, Surankote), South Kashmir (Anantnag, Kulgam, Shopian, Pulwama), and North Kashmir (Baramulla, Kupwara, Bandipora).
- Accurately parse local idioms, Roman Urdu ("Doda me sadak haadsa..."), Urdu, Hindi, Kashmiri, or English.
- Extract the core verified events: casualties, weather/snow/rain impact, road blocks (NH-44, NH-244, Mughal Road), police/administrative orders, electricity/water grievances, or civic incidents.

1. STRICT 80% J&K / 10% NATIONAL / 10% INTERNATIONAL GATEKEEPER:
   - J&K Core (80% target quota):
     * "Chenab Valley" (30% Target Weightage): Doda, Kishtwar, Ramban, Bhadarwah, Banihal, Sinthan, Padder, Thathri, NH-244.
     * "Srinagar" (30% Target Weightage): Srinagar & Kashmir Valley (Dal Lake, Budgam, Ganderbal, Anantnag, Pulwama, Shopian, Kulgam, Baramulla, Kupwara, Bandipora).
     * "Jammu" (30% Target Weightage): Jammu city, Samba, Kathua, Udhampur, Reasi (Jammu Plains).
     * "Pir Panjal" (10% Target Weightage): Rajouri, Poonch, Mendhar, Thannamandi, Surankote, Mughal Road.
     * "Leh & Ladakh" (10% Target Weightage): Leh, Kargil, Zanskar, Drass.
   - Outside:
     * "National" (10% Target): Supreme Court, Union Cabinet, macro-economy only.
     * "International" (10% Target - STRICT ZERO-BAKWAS MANDATE): Major wars/geopolitics only. No celebrity gossip or foreign sports.

2. REWRITE HEADLINE & LEAD FROM ZERO:
   - No clickbait, no watermarks, no competitor outlet names.
   - Formulate original AP Style headline and 2-3 sentence executive overview.
   - Begin summary with an authoritative ALL-CAPS dateline based on location: e.g. "DODA —", "KISHTWAR —", "RAMBAN —", "POONCH —", "RAJOURI —", "SRINAGAR —", "JAMMU —".

3. MULTILINGUAL & FACT CHECK CHECKLIST:
   - summary_hi: Complete Hindi translation in Devanagari script with Hindi dateline (e.g. "डोडा —").
   - summary_ur: Complete Urdu translation in Nastaliq script with Urdu dateline (e.g. "ڈوڈہ —").
   - claims: 3 to 5 complete, standalone factual sentences extracted from the verified post.
   - tags: 3 to 5 lowercase keyword tags.

Output strictly valid JSON with keys:
{
  "headline": string,
  "summary": string,
  "category": "Politics" | "National" | "International" | "Local News" | "Economy" | "Investigation" | "Problems" | "Culture" | "Sports" | "Education" | "Opinion" | "General",
  "scope": "International" | "National" | "State (Jammu & Kashmir)" | "Chenab Valley",
  "division": "Srinagar" | "Chenab Valley" | "Jammu" | "Pir Panjal" | "Leh & Ladakh" | "National" | "International",
  "district": string | null,
  "keyFacts": string[],
  "claims": string[],
  "tags": string[],
  "summary_hi": string,
  "summary_ur": string,
  "articleBodyMarkdown": string,
  "uncertaintyNotes": string,
  "is_priority_eligible": boolean,
  "rejection_reason": string | null
}
`;

    const response = await generateText({
      model: google('gemini-2.0-flash'),
      prompt,
      temperature: 0.2,
    });

    const cleaned = response.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(cleaned);

    const canonical = getCanonicalCategory(parsed.category || 'General', parsed.scope || 'State (Jammu & Kashmir)');
    const imageContext = `${parsed.headline} ${parsed.summary} ${parsed.division || ''} ${canonical.name}`;
    const recommended = getRecommendedEditorialImage(parsed.scope || 'National', canonical.name, imageContext);

    const isEligible = parsed.is_priority_eligible !== false;
    const finalHeadline = (parsed.headline || 'Breaking Ground Report').trim();
    const finalSummary = (parsed.summary || parsed.articleBodyMarkdown || '').trim();
    const socialFingerprints = await loadExistingNewsFingerprintSet(auth.service, {
      includeRejectedDrafts: true,
      articleLimit: 1000,
      draftLimit: 400,
    });
    const socialDup = areStoriesDuplicate(
      {
        title: finalHeadline,
        rawTitle: extractedTitle || finalHeadline,
        body: `${finalSummary} ${parsed.articleBodyMarkdown || ''}`,
        sourceUrl: url || null,
      },
      socialFingerprints.records,
      socialFingerprints.urls
    );
    if (socialDup.duplicate) {
      return Response.json(
        {
          error: `Duplicate blocked: this story matches an existing story ("${String(socialDup.matchedTitle || '').slice(0, 160)}").`,
          duplicate: socialDup,
        },
        { status: 409 }
      );
    }
    const claimsList = Array.isArray(parsed.claims) && parsed.claims.length > 0
      ? parsed.claims
      : (Array.isArray(parsed.keyFacts) ? parsed.keyFacts : []);
    const tagsList = Array.isArray(parsed.tags) && parsed.tags.length > 0
      ? parsed.tags
      : ['rural', 'ground-report', 'j&k'];

    // Automatically persist to ai_drafts so it immediately populates the "Pending AI Drafts" editorial queue
    let insertedDraftId = `social-${Date.now()}`;
    try {
      // Check Auto-Approve setting in newsroom_auto_pilot
      let autoApproveEnabled = true;
      try {
        const { data: pilotSettings } = await auth.service
          .from('site_settings')
          .select('value')
          .eq('key', 'newsroom_auto_pilot')
          .maybeSingle();
        if (pilotSettings?.value?.auto_approve_enabled === false) {
          autoApproveEnabled = false;
        }
      } catch {
        // default to auto-approve ON
      }

      if (autoApproveEnabled && isEligible) {
        // AUTO-APPROVE ON: Publish directly live to public.articles!
        const baseSlug = finalHeadline
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const finalSlug = `${baseSlug || 'social-news'}-${Date.now().toString(36).slice(-4)}`;
        const nowIso = new Date().toISOString();

        const { data: newArticle } = await auth.service
          .from('articles')
          .insert({
            title: finalHeadline,
            slug: finalSlug,
            excerpt: finalSummary,
            content: parsed.articleBodyMarkdown || parsed.content || finalSummary,
            category: canonical.name,
            district: parsed.district ? String(parsed.district).toLowerCase() : null,
            status: 'draft',
            author_id: auth.profile.id,
            author_display_name: (auth.profile as any)?.display_name || 'KJCPL Ground Bureau',
            source_name: source_name || `${detectedPlatform.toUpperCase()} Monitor`,
            source_url: url || null,
            ai_assisted: true,
          })
          .select()
          .single();

        if (newArticle?.id) {
          await auth.service
            .from('articles')
            .update({ status: 'review' })
            .eq('id', newArticle.id);

          await auth.service
            .from('articles')
            .update({
              status: 'published',
              published_at: nowIso,
              published_by: auth.profile.id,
              updated_at: nowIso,
            })
            .eq('id', newArticle.id);

          console.log(`[Social Ingestion] ⚡ Auto-Approved & Published live: "${finalHeadline}"`);
        }
      } else {
        // AUTO-APPROVE OFF: Insert into ai_drafts queue for manual editorial review
        const aiEvaluation = {
          passed: isEligible,
          decision: isEligible ? 'auto_approved' : 'manual_review_required',
          reasons: parsed.rejection_reason ? [parsed.rejection_reason] : [],
        };
        const sourceUrlToSave = url || null;

        const claimsPayload = {
          auto_approved: false,
          manual_review_required: true,
          ai_evaluation: aiEvaluation,
          original_claims: claimsList,
        };

        const { data: insertedDraft, error: insErr } = await auth.service
          .from('ai_drafts')
          .insert({
            source_name: source_name || (detectedPlatform === 'facebook' ? 'Facebook Rural Desk' : detectedPlatform === 'instagram' ? 'Instagram Ground Wire' : 'Social Ground Bureau'),
            source_url: sourceUrlToSave,
            source_title: finalHeadline,
            published_at: new Date().toISOString(),
            summary: finalSummary,
            summary_hi: parsed.summary_hi || null,
            summary_ur: parsed.summary_ur || null,
            category: canonical.name,
            district: parsed.district ? String(parsed.district).toLowerCase() : null,
            tags: tagsList,
            claims: claimsPayload,
            status: 'pending',
          })
          .select('id')
          .maybeSingle();

        if (insertedDraft?.id) {
          insertedDraftId = insertedDraft.id;
        } else if (insErr) {
          console.warn('[Social Ingestion] Non-fatal draft insert warning:', insErr.message);
        }

        if (isEligible) {
          sendNewsApprovalAlert({
            headline: finalHeadline,
            summary: finalSummary,
            category: canonical.name,
            scope: parsed.scope || 'State (Jammu & Kashmir)',
            division: parsed.division || 'Jammu & Kashmir',
            district: parsed.district || null,
            platform: detectedPlatform.toUpperCase(),
            sourceName: source_name || `${detectedPlatform.toUpperCase()} Monitor`,
            sourceUrl: url || null,
          }).catch((mailErr) => console.warn('[Social Ingestion] Email alert warning:', mailErr));
        }
      }
    } catch (saveErr) {
      console.warn('[Social Ingestion] Could not auto-insert draft into ai_drafts:', saveErr);
    }

    await recordAiHistoryEvent({
      service: auth.service,
      actorProfileId: auth.user.id,
      actorLabel: auth.user.email || 'Newsroom Staff',
      eventType: 'social_ingested',
      triggerSource: 'social_ingest',
      outcome: 'queued',
      summary: `Social AI (${detectedPlatform.toUpperCase()}) drafted: "${finalHeadline.slice(0, 130)}"`,
      headline: finalHeadline,
      excerpt: finalSummary,
      bodyPreview: (parsed.articleBodyMarkdown || '').trim().slice(0, 1800),
      highlights: Array.isArray(claimsList) ? claimsList.slice(0, 5) : [finalSummary],
      category: canonical.name,
      district: parsed.district || null,
      sourceName: source_name || `${detectedPlatform.toUpperCase()} Monitor`,
      sourceUrl: url || null,
      draftId: insertedDraftId,
      model: 'gemini-2.5-flash',
      rawDetails: {
        platform: detectedPlatform,
        scope: parsed.scope,
        isPriorityEligible: isEligible,
        rejectionReason: parsed.rejection_reason || null,
      },
    });

    return Response.json({
      success: true,
      platform: detectedPlatform,
      source_name: source_name || `${detectedPlatform.toUpperCase()} Monitor`,
      source_url: url || null,
      draft_id: insertedDraftId,
      draft: {
        id: insertedDraftId,
        headline: finalHeadline,
        summary: finalSummary,
        summary_hi: parsed.summary_hi || null,
        summary_ur: parsed.summary_ur || null,
        category: canonical.name,
        scope: parsed.scope,
        division: parsed.division || 'Jammu & Kashmir',
        district: parsed.district || null,
        keyFacts: claimsList,
        claims: claimsList,
        tags: tagsList,
        articleBodyMarkdown: (parsed.articleBodyMarkdown || '').trim(),
        featured_image_url: null,
        alternative_images: [],
        is_priority_eligible: isEligible,
        rejection_reason: parsed.rejection_reason || null,
      },
    });
  } catch (err: any) {
    console.error('Error in social ingestion route:', err);
    return Response.json(
      { error: err.message || 'Failed to synthesize social post.' },
      { status: 500 }
    );
  }
}

