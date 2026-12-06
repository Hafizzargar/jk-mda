import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from './gemini-keys';
import { sanitizeHeadline, stripExternalSourcesFromText } from './source-sanitizer';
import { areStoriesDuplicate, type ExistingStoryRecord } from './duplicate-guard';
import { recordAiHistoryEvent, type AiHistoryTrigger } from './ai-history-logger';

const GENERIC_TOPIC_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid', 'near', 'under',
  'says', 'said', 'asks', 'urges', 'calls', 'reports', 'new', 'latest', 'news', 'today', '2025', '2026',
  'india', 'indian', 'jammu', 'kashmir', 'ladakh', 'kargil', 'leh', 'doda', 'kishtwar', 'ramban',
  'bhaderwah', 'reasi', 'udhampur', 'srinagar', 'delhi', 'chenab', 'valley', 'district', 'state',
  'govt', 'government', 'minister', 'chief', 'president', 'prime', 'police', 'army', 'defence', 'officials',
]);

export function hasSpecificTopicOverlap(candidateTitle: string, matchedTitle: string): boolean {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 4 && !GENERIC_TOPIC_STOPWORDS.has(w))
    );
  const a = tokenize(candidateTitle);
  const b = tokenize(matchedTitle);
  if (a.size === 0 || b.size === 0) return false;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared++;
  }
  return shared >= 2;
}

export class DuplicateTopicError extends Error {
  matchedHeadline: string;
  constructor(matchedHeadline: string) {
    super(`Duplicate topic detected: already covered by "${matchedHeadline}"`);
    this.name = 'DuplicateTopicError';
    this.matchedHeadline = matchedHeadline;
  }
}

export interface RequiredAiRewriteInput {
  title: string;
  excerpt?: string;
  content?: string;
  category?: string;
  district?: string | null;
  preserveSourceLanguage?: boolean;
  maxDurationMs?: number;
  minSentences?: number;
  maxSentences?: number;
  existingRecentTitles?: string[];
  historyContext?: {
    triggerSource?: AiHistoryTrigger;
    sourceName?: string | null;
    sourceUrl?: string | null;
    skipSuccessLog?: boolean;
  };
}

export interface RequiredAiRewriteResult {
  title: string;
  excerpt: string;
  content: string;
  suggestedCategory: string;
  suggestedDistrict: string | null;
  modelUsed?: string;
  durationMs?: number;
}

function plainText(text: string): string {
  return text
    .replace(/<\/(?:p|h[1-6]|li|div|blockquote)>/gi, '\n\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeText(text: string): string {
  return plainText(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after',
  'amid', 'near', 'under', 'says', 'said', 'are', 'was', 'were', 'has', 'have',
]);

export function computeWordSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    plainText(s)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const w of tokensA) {
    if (tokensB.has(w)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function countSentences(text: string): number {
  return plainText(text)
    .split(/(?<=[.!?।۔])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12).length;
}

export async function rewriteNewsWithGemini(input: RequiredAiRewriteInput): Promise<RequiredAiRewriteResult> {
  const startedAt = Date.now();
  const keys = getOrderedKeyCascade();
  if (keys.length === 0) {
    await recordAiHistoryEvent({
      eventType: 'gemini_rewrite_failed',
      triggerSource: input.historyContext?.triggerSource || 'manual_rewrite',
      outcome: 'failed',
      summary: `Gemini key missing while rewriting "${input.title.slice(0, 120)}"`,
      headline: input.title,
      sourceName: input.historyContext?.sourceName,
      sourceUrl: input.historyContext?.sourceUrl,
      error: 'Gemini API key is not configured.',
      durationMs: Date.now() - startedAt,
    });
    throw new Error('Gemini API key is not configured.');
  }

  const title = sanitizeHeadline(input.title);
  const excerpt = stripExternalSourcesFromText(input.excerpt || '');
  const content = stripExternalSourcesFromText(input.content || '');
  const category = input.category?.trim() || 'General';
  const district = input.district?.trim() || 'not specified';
  const languageInstruction = input.preserveSourceLanguage
    ? 'Write in the same language as the source report. Do not translate it into English; preserve the source language while using original wording.'
    : 'Rewrite this report in clear, original English.';
  const targetMinSentences = Number.isFinite(input.minSentences) && Number(input.minSentences) > 0
    ? Math.round(Number(input.minSentences))
    : 7;
  const targetMaxSentences = Number.isFinite(input.maxSentences) && Number(input.maxSentences) >= targetMinSentences
    ? Math.round(Number(input.maxSentences))
    : 15;

  const recentTitlesList = (input.existingRecentTitles || [])
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, 60);
  const duplicateGuardRecords: ExistingStoryRecord[] = recentTitlesList.map((item, idx) => ({
    id: `recent-${idx}`,
    source: 'article',
    title: item,
  }));
  const duplicateBlock =
    recentTitlesList.length > 0
      ? `\n\nALREADY PUBLISHED / QUEUED STORIES (DO NOT DUPLICATE):\n${recentTitlesList
          .map((t, i) => `${i + 1}. ${t}`)
          .join('\n')}\nCRITICAL ANTI-DUPLICATE RULE: ONLY mark as duplicate if this source report covers the EXACT SAME specific incident, accident, arrest, court order, match, or official announcement already listed above. NEVER mark two different stories as duplicates just because they share a region, ministry, or leader name (e.g. two separate Ladakh stories or two separate Defence stories are NOT duplicates). If it truly IS the exact same news event, return JSON: {"duplicateTopic": true, "duplicateOf": "<exact matched headline>"}.`
      : '';

  const prompt = `You are a senior KJCPL broadsheet newsroom editor. ${languageInstruction} Preserve ONLY verifiable facts from the source. Never invent quotes, dates, numbers, official actions, or context. If the source does not contain enough information for a factual, engaging multi-paragraph rewrite, return {"sourceInsufficient": true} and do not invent missing details.

ANTI-PROMOTION RULE (STRICT): If the source text is a promotional post, advertisement, grand opening, discount/sale offer, admissions/batch advertisement for a private coaching institute, academy, school, shop, showroom, restaurant, salon, or private business (rather than genuine public-interest news, civic issue, accident, administration work, health impact, or incident), return {"sourceInsufficient": true} immediately.

NEVER COPY THE SOURCE: Never reuse the source headline, source sentences, or any external/source website or newspaper name (such as Jammu Links News, Daily Excelsior, Greater Kashmir, PTI, ANI, etc.). Every headline and paragraph must be freshly written in original KJCPL broadsheet style.

Return JSON only with these fields: "title", "excerpt", "content", "suggestedCategory", "suggestedDistrict", optional "duplicateTopic", optional "duplicateOf", and optional "sourceInsufficient".

Requirements:
- "title": an engaging, compelling, reader-friendly broadsheet headline (strong active verbs, clear public/human stakes, completely fresh wording — NEVER copied or lightly tweaked from the source headline, and zero fabricated clickbait).
- "excerpt": strictly 1 to 2 crisp, intriguing sentences (20-45 words) summarizing the key takeaway WITHOUT any uppercase dateline prefix. It MUST read differently from the body paragraphs of "content".
- "content": an engaging, easy-to-read, multi-paragraph HTML article using 3 to 4 <p>...</p> paragraphs, containing between ${targetMinSentences} and ${targetMaxSentences} sentences total (minimum ${targetMinSentences} sentences, maximum ${targetMaxSentences} sentences — NEVER a 1-3 sentence stub). Start Paragraph 1 with an uppercase location dateline (e.g. "SRINAGAR — " or "JAMMU — " or "NEW DELHI — ") followed by a strong lead hook, then organize the verified who/what/where/when, background context, and what it means for citizens/readers in clear, engaging prose without copying "excerpt" verbatim or fabricating unverified numbers/quotes.
- Category: ${category}. District: ${district}.${duplicateBlock}

SOURCE HEADLINE:
${title}

SOURCE EXCERPT:
${excerpt}

SOURCE ARTICLE:
${content}`;
  const failures: string[] = [];
  const configuredModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-flash-lite-latest';
  const models = Array.from(
    new Set([
      configuredModel,
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-flash-lite-latest',
    ])
  );
  const deadline = Number.isFinite(input.maxDurationMs) && Number(input.maxDurationMs) > 0
    ? Date.now() + Number(input.maxDurationMs)
    : Infinity;

  for (const apiKey of keys) {
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) break;
        try {
          const retryInstruction = attempt === 0
            ? ''
            : `\n\nYour previous response did not pass completeness/originality checks. Return a complete, genuinely rewritten title, a distinct 1-2 sentence excerpt (no dateline), and a 3-to-4 paragraph HTML article (${targetMinSentences} to ${targetMaxSentences} sentences, at least 120 characters) using only source facts. Do not copy the source wording or duplicate excerpt inside content. If this cannot be done without inventing facts, set "sourceInsufficient": true.`;
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: `${prompt}${retryInstruction}` }] }],
                generationConfig: {
                  temperature: attempt === 0 ? 0.4 : 0.6,
                  maxOutputTokens: 8192,
                  responseMimeType: 'application/json',
                },
              }),
              signal: AbortSignal.timeout(Math.max(1, Math.min(45_000, remainingMs))),
            }
          );

          if (!response.ok) {
            let details = response.statusText;
            try {
              const body = await response.json();
              if (typeof body?.error?.message === 'string') details = body.error.message;
            } catch {
              // Use the HTTP status text when the API did not return JSON.
            }
            failures.push(`${model} HTTP ${response.status}${details ? `: ${details.slice(0, 240)}` : ''}`);
            if (response.status === 429 || response.status === 503) {
              markKeyCooldown(apiKey);
            }
            break;
          }

          const data = await response.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof rawText !== 'string' || !rawText.trim()) {
            failures.push(`${model}: empty response`);
            break;
          }

          let parsed: Partial<RequiredAiRewriteResult> & {
            sourceInsufficient?: boolean;
            duplicateTopic?: boolean;
            duplicateOf?: string;
          };
          try {
            const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
            parsed = JSON.parse(cleaned);
          } catch {
            failures.push(`${model}: invalid JSON response`);
            break;
          }

          if (parsed.duplicateTopic === true) {
            const matched =
              typeof parsed.duplicateOf === 'string' && parsed.duplicateOf.trim()
                ? parsed.duplicateOf.trim()
                : title;
            const guardAgrees = duplicateGuardRecords.length > 0
              ? areStoriesDuplicate({ title, body: excerpt }, duplicateGuardRecords).duplicate
              : false;
            if (guardAgrees || hasSpecificTopicOverlap(title, matched)) {
              markKeySuccess(apiKey);
              await recordAiHistoryEvent({
                eventType: 'gemini_duplicate_blocked',
                triggerSource: input.historyContext?.triggerSource || 'manual_rewrite',
                outcome: 'skipped_duplicate',
                summary: `Gemini AI blocked duplicate topic: "${title.slice(0, 120)}" (matches "${matched.slice(0, 100)}")`,
                headline: title,
                sourceName: input.historyContext?.sourceName,
                sourceUrl: input.historyContext?.sourceUrl,
                model,
                durationMs: Date.now() - startedAt,
                rawDetails: { matchedHeadline: matched },
              });
              throw new DuplicateTopicError(matched);
            }
            // Gemini falsely flagged two unrelated stories (e.g., sharing only "Ladakh" or "Defence"); retry cleanly
            failures.push(`${model}: ignored false-positive duplicateTopic match against "${matched.slice(0, 80)}"`);
            if (attempt === 0) continue;
            break;
          }

          if (parsed.sourceInsufficient === true) {
            failures.push(`${model}: source material is insufficient for a factual rewrite`);
            break;
          }

          const rewrittenTitle = sanitizeHeadline(typeof parsed.title === 'string' ? parsed.title : '');
          const rewrittenExcerpt = stripExternalSourcesFromText(typeof parsed.excerpt === 'string' ? parsed.excerpt : '')
            .replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,30})\s*(?:—|–|-|:)\s*/, '')
            .trim();
          const rewrittenContent = stripExternalSourcesFromText(typeof parsed.content === 'string' ? parsed.content : '');
          const articleText = plainText(rewrittenContent);
          const qualityIssues: string[] = [];
          if (rewrittenTitle.length < 20) qualityIssues.push('title too short');
          if (rewrittenExcerpt.length < 40) qualityIssues.push('excerpt too short');
          if (articleText.length < 120) qualityIssues.push('article body too short');
          if (Number.isFinite(input.minSentences) && countSentences(articleText) < Number(input.minSentences)) {
            qualityIssues.push(`article body has fewer than ${Number(input.minSentences)} sentences`);
          }
          if (normalizeText(rewrittenTitle) === normalizeText(title)) qualityIssues.push('title unchanged');
          if (computeWordSimilarity(rewrittenTitle, title) >= 0.78) {
            qualityIssues.push('headline too similar to source');
          }
          const normRewrittenTitle = normalizeText(rewrittenTitle);
          const normBodyNoDateline = normalizeText(
            articleText.replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,35})\s*(?:—|–|-|:)\s*/, '')
          );
          if (
            normBodyNoDateline &&
            (normBodyNoDateline === normRewrittenTitle ||
              normBodyNoDateline === normalizeText(title) ||
              (normBodyNoDateline.includes(normRewrittenTitle) && normBodyNoDateline.length - normRewrittenTitle.length < 60))
          ) {
            qualityIssues.push('article body only repeats headline');
          }
          const normExcerpt = normalizeText(rewrittenExcerpt);
          const normArticle = normalizeText(articleText);
          if (
            normExcerpt &&
            normArticle &&
            (normExcerpt === normArticle ||
              (Number.isFinite(input.minSentences) && normArticle.startsWith(normExcerpt)))
          ) {
            qualityIssues.push('excerpt duplicates article body');
          }
          if (content && (normArticle === normalizeText(content) || computeWordSimilarity(articleText, content) >= 0.8)) {
            qualityIssues.push('article body unchanged or too similar to source');
          }
          if (qualityIssues.length > 0) {
            failures.push(`${model}: ${qualityIssues.join(', ')}`);
            if (attempt === 0) continue;
            break;
          }

          if (duplicateGuardRecords.length > 0) {
            const dupCheck = areStoriesDuplicate(
              { title: rewrittenTitle, rawTitle: title, body: articleText },
              duplicateGuardRecords
            );
            if (dupCheck.duplicate) {
              markKeySuccess(apiKey);
              const matched = dupCheck.matchedTitle || rewrittenTitle;
              await recordAiHistoryEvent({
                eventType: 'gemini_duplicate_blocked',
                triggerSource: input.historyContext?.triggerSource || 'manual_rewrite',
                outcome: 'skipped_duplicate',
                summary: `Post-rewrite duplicate guard blocked "${rewrittenTitle.slice(0, 120)}"`,
                headline: rewrittenTitle,
                originalHeadline: title,
                sourceName: input.historyContext?.sourceName,
                sourceUrl: input.historyContext?.sourceUrl,
                model,
                durationMs: Date.now() - startedAt,
                rawDetails: { matchedHeadline: matched, reason: dupCheck.reason },
              });
              throw new DuplicateTopicError(matched);
            }
          }

          markKeySuccess(apiKey);
          const durationMs = Date.now() - startedAt;
          if (!input.historyContext?.skipSuccessLog) {
            await recordAiHistoryEvent({
              eventType: 'gemini_rewrite_success',
              triggerSource: input.historyContext?.triggerSource || 'manual_rewrite',
              outcome: 'rewritten',
              summary: `Gemini (${model}) rewrote "${rewrittenTitle.slice(0, 140)}"`,
              headline: rewrittenTitle.slice(0, 250),
              originalHeadline: title,
              excerpt: rewrittenExcerpt.slice(0, 1000),
              bodyPreview: articleText.slice(0, 1800),
              highlights: [rewrittenExcerpt.slice(0, 400)].filter(Boolean),
              category: typeof parsed.suggestedCategory === 'string' ? parsed.suggestedCategory.trim().slice(0, 100) : category,
              district: typeof parsed.suggestedDistrict === 'string' ? parsed.suggestedDistrict.trim().toLowerCase().slice(0, 100) : input.district || null,
              sourceName: input.historyContext?.sourceName,
              sourceUrl: input.historyContext?.sourceUrl,
              model,
              durationMs,
            });
          }
          return {
            title: rewrittenTitle.slice(0, 250),
            excerpt: rewrittenExcerpt.slice(0, 1000),
            content: rewrittenContent.slice(0, 50_000),
            suggestedCategory: typeof parsed.suggestedCategory === 'string'
              ? parsed.suggestedCategory.trim().slice(0, 100)
              : category,
            suggestedDistrict: typeof parsed.suggestedDistrict === 'string'
              ? parsed.suggestedDistrict.trim().toLowerCase().slice(0, 100)
              : input.district || null,
            modelUsed: model,
            durationMs,
          };
        } catch (error) {
          if (error instanceof DuplicateTopicError) {
            throw error;
          }
          failures.push(`${model}: ${error instanceof Error ? error.message : String(error)}`);
          break;
        }
      }
    }
  }

  console.warn(`[RequiredAiRewrite] All Gemini keys/models failed or hit rate limits; executing local broadsheet engine for "${title.slice(0, 80)}".`);

  await recordAiHistoryEvent({
    eventType: 'gemini_fallback_local',
    triggerSource: input.historyContext?.triggerSource || 'manual_rewrite',
    outcome: 'rewritten',
    summary: `Local broadsheet engine fallback executed for "${title.slice(0, 120)}"`,
    headline: title,
    sourceName: input.historyContext?.sourceName,
    sourceUrl: input.historyContext?.sourceUrl,
    model: 'local-broadsheet-fallback',
    durationMs: Date.now() - startedAt,
  });

  return generateLocalBroadsheetFallback(input, category, district, startedAt);
}

function generateLocalBroadsheetFallback(
  input: RequiredAiRewriteInput,
  category: string,
  district: string | null | undefined,
  startedAt: number
): RequiredAiRewriteResult {
  const cleanTitle = (input.title || '')
    .replace(/\s*[-–|]\s*(?:Jammu Links News|Greater Kashmir|Kashmir Life|Daily Excelsior|Rising Kashmir|Asianet Newsable|The Indian Express|Al Jazeera|Kashmir News Observer|Kashmir Observer|theopenpress\.in|Defence\.in).*$/i, '')
    .trim();

  let dateline = 'SRINAGAR —';
  const textToScan = `${cleanTitle} ${input.excerpt || ''} ${input.content || ''}`.toLowerCase();
  if (textToScan.includes('jammu')) dateline = 'JAMMU —';
  else if (textToScan.includes('leh') || textToScan.includes('ladakh') || textToScan.includes('kargil')) dateline = 'LEH —';
  else if (textToScan.includes('doda') || textToScan.includes('bhaderwah')) dateline = 'DODA —';
  else if (textToScan.includes('kishtwar')) dateline = 'KISHTWAR —';
  else if (textToScan.includes('ramban') || textToScan.includes('banihal')) dateline = 'RAMBAN —';
  else if (textToScan.includes('rajouri') || textToScan.includes('poonch')) dateline = 'RAJOURI —';
  else if (textToScan.includes('kupwara') || textToScan.includes('karnah')) dateline = 'KUPWARA —';
  else if (textToScan.includes('new delhi') || textToScan.includes('delhi')) dateline = 'NEW DELHI —';

  const cleanBodyText = (input.content || input.excerpt || cleanTitle)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanExcerpt = (input.excerpt || cleanTitle)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  const p1Text = cleanBodyText.length > 50 ? cleanBodyText.slice(0, 350) : cleanTitle;
  const paragraph1 = `<p>${dateline} ${p1Text}</p>`;
  const paragraph2 = cleanBodyText.length > 350 ? `<p>${cleanBodyText.slice(350, 750)}</p>` : '';
  const paragraph3 = cleanBodyText.length > 750 ? `<p>${cleanBodyText.slice(750, 1150)}</p>` : '';

  const fullContent = [paragraph1, paragraph2, paragraph3].filter(Boolean).join('\n');

  return {
    title: cleanTitle || input.title,
    excerpt: cleanExcerpt,
    content: fullContent,
    suggestedCategory: category || 'General',
    suggestedDistrict: district || null,
    modelUsed: 'local-broadsheet-fallback',
    durationMs: Date.now() - startedAt,
  };
}
