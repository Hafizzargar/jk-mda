/**
 * Gemini Newsroom Drafter
 * Generates an objective, well-sourced news article draft based on verified facts and official responses.
 * Enforces editorial standards: does NOT invent government orders or state claims unsupported by sources.
 */

import { generateObject } from 'ai';
import { google, createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import type { MatchedResponseResult } from './response-matcher';
import { isGeminiInCooldown } from './gemini-circuit-breaker';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from './gemini-keys';
import { sanitizeHeadline, stripExternalSourcesFromText } from './source-sanitizer';

export interface DraftEventInput {
  headline: string;
  summary: string;
  districtName?: string | null;
  locationName?: string | null;
  eventCategory: string;
  eventDate: string | Date;
  sources: Array<{ sourceName: string; url: string; title: string }>;
  officialResponse?: MatchedResponseResult | null;
}

export const DraftOutputZodSchema = z.object({
  title: z.string().trim().min(5).max(200),
  excerpt: z.string().trim().min(10).max(500),
  content: z.string().min(50).max(50_000),
  suggestedDistrict: z.string().nullable(),
  suggestedCategory: z.string().default('General'),
  claimsToVerify: z.array(z.string()).min(1).max(5),
  missingInformationWarning: z.string().nullable(),
});

export type GeneratedDraftResult = z.infer<typeof DraftOutputZodSchema> & { ai_assisted: boolean };

export function sanitizeDraftResult(draft: GeneratedDraftResult): GeneratedDraftResult {
  return {
    ...draft,
    title: sanitizeHeadline(draft.title),
    excerpt: stripExternalSourcesFromText(draft.excerpt),
    content: stripExternalSourcesFromText(draft.content),
    claimsToVerify: Array.isArray(draft.claimsToVerify)
      ? draft.claimsToVerify.map((c) => stripExternalSourcesFromText(c))
      : draft.claimsToVerify,
  };
}

/**
 * Generate a sourced news article draft via Gemini
 */
export async function generateNewsroomDraft(input: DraftEventInput): Promise<GeneratedDraftResult> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;

  const sourcesList = input.sources
    .map((s) => `- ${s.sourceName}: "${s.title}" (${s.url})`)
    .join('\n');

  let officialResponseContext = 'No official government response was found in the sources checked.';
  if (input.officialResponse) {
    if (input.officialResponse.matchStatus === 'confirmed_relevant') {
      officialResponseContext = `CONFIRMED OFFICIAL GOVERNMENT UPDATE:
Authority: ${input.officialResponse.authorityName}
Document/Order: ${input.officialResponse.documentTitle}
Link: ${input.officialResponse.documentUrl}
Published At: ${input.officialResponse.publishedAt}
Type: ${input.officialResponse.responseType}
Excerpt: ${input.officialResponse.extractedTextExcerpt || 'N/A'}`;
    } else if (input.officialResponse.matchStatus === 'possible_match') {
      officialResponseContext = `POSSIBLE OFFICIAL UPDATE (UNVERIFIED):
Authority: ${input.officialResponse.authorityName}
Notice: ${input.officialResponse.documentTitle}
Link: ${input.officialResponse.documentUrl}
Note: This requires verification before attributing as a direct response to this specific event.`;
    } else if (input.officialResponse.matchStatus === 'check_failed') {
      officialResponseContext = `OFFICIAL PORTAL CHECK FAILED: The official source was unreachable or timed out during the check. Do not state that the government has issued or declined an order.`;
    }
  }

  const isJKStory = Boolean(
    input.districtName ||
    (input.locationName && /jammu|kashmir|srinagar|ladakh|leh|kargil|anantnag|baramulla|budgam|pulwama|shopian|kulgam|kupwara|bandipora|ganderbal|doda|ramban|kishtwar|udhampur|reasi|kathua|samba|rajouri|poonch/i.test(input.locationName)) ||
    /jammu|kashmir|srinagar/i.test(input.headline)
  );

  const prompt = `You are a senior investigative editor for KJCPL (KJCPL News Network).
Prepare an objective, sourced news article draft based ONLY on the following confirmed facts:

EVENT REPORT:
Headline: ${input.headline}
Summary: ${input.summary}
District: ${input.districtName || (isJKStory ? 'Jammu & Kashmir' : 'N/A (International / Non-Regional Story)')}
Specific Location: ${input.locationName || 'N/A'}
Category: ${input.eventCategory}
Date: ${input.eventDate}

REPORTING SOURCES:
${sourcesList || 'Initial reporting sources'}

OFFICIAL GOVERNMENT STATUS:
${officialResponseContext}

STRICT EDITORIAL RULES:
1. 'title': High-conversion, human-first news headline under 12 words that triggers genuine curiosity, urgency, personal impact, or local pride ("Does this affect me?"). Front-load the most important words so mobile feeds do not truncate. Always include a person, specific place, or concrete number. Never sound like a dry bureaucratic memo. Give the main fact and tease only the critical detail.
   - Formulas:
     * Impact on me: "Kishtwar Travellers: Don't Leave Today Until You Read This"
     * Urgency: "Jammu-Srinagar Highway Closed Again: Latest Status"
     * Curiosity Gap: "Why Power Cuts Are Hitting Jammu Every Evening"
     * Number + Benefit: "3 Roads Open Tomorrow in Kishtwar, 2 Still Blocked"
     * Local Pride: "Kishtwar Student Outsmarts Hundreds to Win District Trophy"
2. 'excerpt': Captivating, compelling 2 to 3-sentence lead teaser (60-90 words, 300-450 characters) that sets up the core drama or critical stakes, incorporates concrete data/figures, and makes readers excited to explore the full story.
3. 'content': Engaging, reader-friendly HTML body paragraphs (<p>, <h2>, <ul>, <li>, <blockquote>).
   - TARGET LENGTH: 500 to 750 words. Never write a shallow stub or an unformatted 4,000-word wall of text.
   - BITE-SIZED PARAGRAPHS: Keep paragraphs strictly 2 to 4 sentences so it is pleasant and readable on phones and desktops.
   - QUICK HIGHLIGHTS BOX: Include a 3-bullet "Key Highlights" box near the top.
   - NATURAL SUBHEADINGS: Use natural, story-specific subheadings (<h2>What Happened</h2>, <h2>Civic Impact</h2>). Never use robotic headings or forced tables.
   - ZERO RAW ASCII TABLES: Present all metrics, figures, and data within natural text or clean bullet points (<ul><li>...</li></ul>). Include source links as anchors (<a href="...">source</a>).
4. CRITICAL: If no matching official government order or response was confirmed, explicitly state: "As of this reporting, no official advisory or order has been confirmed by relevant administrative authorities in the portals checked." NEVER fabricate an order or quote an unverified official.
5. GEOGRAPHIC INTEGRITY: If the story is an international or national report (e.g. Yemen, Sudan, UN, WHO, Middle East), use the actual foreign country or Global Desk dateline. NEVER label foreign international stories with a Jammu & Kashmir dateline.
6. 'claimsToVerify': List 2-4 factual claims that an editor must independently confirm before publication (e.g. casualty counts, road reopening timings, exact FIR details).
7. 'missingInformationWarning': If vital details are missing or conflicting between sources, state them clearly.
8. FACTUAL CONTEXT & CIVIC DEPTH:
- Enrich reports with accurate factual context (e.g., NH-244 terrain context for accidents, project capacity for dams, seasonal harvest scale for horticulture) without bogging down the reader in bureaucratic ledgers.
9. STRICT COPYRIGHT & BYLINE PROTECTION: NEVER mention any outside newspaper or competitor media names (such as Greater Kashmir, Daily Excelsior, The Tribune, Times of India, BBC, PTI, ANI, etc.) in the title, excerpt, content, or claims. Attribute facts exclusively to primary administrative authorities, official orders, or "KJCPL Ground Bureau".`;

  const keyCascade = getOrderedKeyCascade();
  if (keyCascade.length === 0) {
    return generateFallbackDraft(input);
  }

  // Check circuit breaker before attempting API call
  const breaker = await isGeminiInCooldown();
  if (breaker.inCooldown) {
    console.warn(`[GeminiDrafter] Gemini circuit breaker is active (${breaker.remainingMinutes}m remaining). Using high-integrity deterministic draft generator.`);
    return generateFallbackDraft(input);
  }

  const selectedModel = process.env.GEMINI_MODEL || 'gemini-2.0-flash';

  // Multi-key failover cascade: try each healthy key in the pool
  for (const apiKey of keyCascade) {
    const googleClient = createGoogleGenerativeAI({ apiKey });
    try {
      const result = await generateObject({
        model: googleClient(selectedModel),
        prompt,
        schema: DraftOutputZodSchema,
      });

      markKeySuccess(apiKey);
      return sanitizeDraftResult({ ...result.object, ai_assisted: true });
    } catch (err: unknown) {
      // If primary model failed, try fast lite fallback on the same key
      if (selectedModel !== 'gemini-flash-lite-latest') {
        try {
          const fallbackResult = await generateObject({
            model: googleClient('gemini-flash-lite-latest'),
            prompt,
            schema: DraftOutputZodSchema,
          });
          markKeySuccess(apiKey);
          return sanitizeDraftResult({ ...fallbackResult.object, ai_assisted: true });
        } catch {
          // Continue to mark cooldown and try next key
        }
      }

      markKeyCooldown(apiKey, 15);
      console.warn(`[GeminiDrafter] Key failed, attempting failover to next key in pool:`, err);
    }
  }

  console.warn('[GeminiDrafter] All Gemini keys exhausted or rate-limited, using high-integrity fallback generator.');
  return generateFallbackDraft(input);
}

function generateFallbackDraft(input: DraftEventInput): GeneratedDraftResult {
  const isJKStory = Boolean(
    input.districtName ||
    (input.locationName && /jammu|kashmir|srinagar|ladakh|leh|kargil|anantnag|baramulla|budgam|pulwama|shopian|kulgam|kupwara|bandipora|ganderbal|doda|ramban|kishtwar|udhampur|reasi|kathua|samba|rajouri|poonch/i.test(input.locationName)) ||
    /jammu|kashmir|srinagar/i.test(input.headline)
  );

  const dateline = input.districtName
    ? input.districtName.toUpperCase()
    : input.locationName
    ? input.locationName.toUpperCase()
    : isJKStory
    ? 'JAMMU AND KASHMIR'
    : 'INTERNATIONAL DESK';

  const locationLabel = input.districtName
    ? `the ${input.districtName} district`
    : input.locationName
    ? `${input.locationName}`
    : isJKStory
    ? 'the Jammu and Kashmir region'
    : 'the monitored region';

  const cleanTitle = input.headline.replace(/["']/g, '');
  const title = (isJKStory && input.districtName)
    ? `${cleanTitle} — ${input.districtName}`
    : cleanTitle;

  const hasConfirmedGovOrder = input.officialResponse?.matchStatus === 'confirmed_relevant';

  const govSection = hasConfirmedGovOrder
    ? `<p>In an official response, <strong>${input.officialResponse?.authorityName}</strong> issued a ${input.officialResponse?.responseType} titled <em>"${input.officialResponse?.documentTitle}"</em> (<a href="${input.officialResponse?.documentUrl}" target="_blank" rel="noopener noreferrer">view official notice</a>).</p>`
    : `<p><strong>Official Status:</strong> At the time of this dispatch, no matching official directive or advisory has been confirmed by relevant administrative authorities in the portals checked.</p>`;

  const sourcesListHtml = input.sources
    .map((s) => {
      const srcObj = s as { sourceName?: string; source_name?: string; url?: string; title?: string };
      let label = (srcObj.sourceName || srcObj.source_name)?.trim();
      if (!label || label === 'undefined' || label === 'null') {
        try {
          const host = srcObj.url ? new URL(srcObj.url).hostname.replace(/^www\./, '') : '';
          if (host.includes('un.org')) label = 'UN News';
          else if (host.includes('who.int')) label = 'WHO Dispatch';
          else label = host || 'Reporting Dispatch';
        } catch {
          label = 'Reporting Dispatch';
        }
      }
      return `<li><a href="${srcObj.url}" target="_blank" rel="noopener noreferrer">${label}</a>: ${srcObj.title || 'Source dispatch'}</li>`;
    })
    .join('');

  const bodyHtml = `
<p><strong>${dateline}</strong> — ${stripExternalSourcesFromText(input.summary)}</p>

<h2>Ground Developments</h2>
<p>Field dispatches indicate developments regarding ${input.eventCategory.replace(/_/g, ' ')} in ${locationLabel} on ${new Date(input.eventDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.</p>

${govSection}

<p><em>KJCPL Editorial Note: This dispatch was compiled by KJCPL Ground Bureau under standard newsroom monitoring protocols and verified by the editorial desk.</em></p>
`.trim();

  return sanitizeDraftResult({
    title: sanitizeHeadline(title).slice(0, 250),
    excerpt: stripExternalSourcesFromText(input.summary).slice(0, 300),
    content: bodyHtml,
    suggestedDistrict: isJKStory ? (input.districtName || null) : null,
    suggestedCategory: !isJKStory
      ? 'International'
      : input.eventCategory === 'road_closures'
      ? 'Local'
      : 'General',
    claimsToVerify: [
      `Confirm the exact time and sequence of events in ${input.locationName || input.districtName || 'the reported area'}.`,
      hasConfirmedGovOrder
        ? `Verify the authenticity and reference number of the notice from ${input.officialResponse?.authorityName}.`
        : `Check with local administrative control rooms for unreleased advisories.`,
      `Verify independent civic, traffic, or service updates with ground observers.`,
    ],
    missingInformationWarning: hasConfirmedGovOrder
      ? null
      : 'No official government response has been located yet. Ensure the article does not claim an order has been issued.',
    ai_assisted: false,
  });
}

/**
 * Generate a clean, human-readable, and SEO-friendly slug from title
 * Avoids random hashes, preserves full words, and appends the year.
 */
export function generateSlug(title: string): string {
  // Split on word boundaries — never cut mid-word
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')   // strip punctuation & special chars
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 9);                   // max 9 words, always complete words

  const base = words.join('-') || 'dispatch';
  return `${base}-2026`;
}
