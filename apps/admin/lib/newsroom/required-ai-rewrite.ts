import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from './gemini-keys';
import { sanitizeHeadline, stripExternalSourcesFromText } from './source-sanitizer';

export interface RequiredAiRewriteInput {
  title: string;
  excerpt?: string;
  content?: string;
  category?: string;
  district?: string | null;
  preserveSourceLanguage?: boolean;
  maxDurationMs?: number;
}

export interface RequiredAiRewriteResult {
  title: string;
  excerpt: string;
  content: string;
  suggestedCategory: string;
  suggestedDistrict: string | null;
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

export async function rewriteNewsWithGemini(input: RequiredAiRewriteInput): Promise<RequiredAiRewriteResult> {
  const keys = getOrderedKeyCascade();
  if (keys.length === 0) {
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
  const prompt = `You are a careful KJCPL newsroom editor. ${languageInstruction} Preserve only verifiable facts. Do not invent quotes, dates, numbers, official actions, or context. If the source does not contain enough information for a factual rewrite, return "sourceInsufficient": true and do not invent missing details.

Rewrite the headline, short excerpt, and full article body with fresh sentence structures. Return JSON only with these fields: "title", "excerpt", "content", "suggestedCategory", "suggestedDistrict", and optional "sourceInsufficient".

Requirements:
- "title": clear, original news headline (not copied verbatim from the source).
- "excerpt": 1 to 2 concise sentences summarizing the main takeaway WITHOUT any uppercase dateline prefix (must read differently from the opening sentences of "content").
- "content": a structured 3-paragraph HTML article using <p>...</p> tags, starting Paragraph 1 with an uppercase location dateline (e.g. "SRINAGAR — " or "NEW DELHI — "), organizing the verified who/what/where/when and official impact clearly across paragraphs without copying the excerpt verbatim or inventing unverified facts.
- Category: ${category}. District: ${district}.

SOURCE HEADLINE:
${title}

SOURCE EXCERPT:
${excerpt}

SOURCE ARTICLE:
${content}`;
  const failures: string[] = [];
  const configuredModel = process.env.GEMINI_MODEL?.trim().replace(/^models\//, '') || 'gemini-flash-lite-latest';
  const models = Array.from(new Set([configuredModel, 'gemini-flash-lite-latest']));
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
            : '\n\nYour previous response did not pass completeness/originality checks. Return a complete, genuinely rewritten title, excerpt, and HTML article using only source facts. Do not copy the source wording. The article must contain at least 120 characters. If this cannot be done without inventing facts, set "sourceInsufficient": true.';
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: `${prompt}${retryInstruction}` }] }],
                generationConfig: {
                  temperature: attempt === 0 ? 0.25 : 0.45,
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

          let parsed: Partial<RequiredAiRewriteResult> & { sourceInsufficient?: boolean };
          try {
            const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
            parsed = JSON.parse(cleaned);
          } catch {
            failures.push(`${model}: invalid JSON response`);
            break;
          }

          if (parsed.sourceInsufficient === true) {
            failures.push(`${model}: source material is insufficient for a factual rewrite`);
            break;
          }

          const rewrittenTitle = sanitizeHeadline(typeof parsed.title === 'string' ? parsed.title : '');
          const rewrittenExcerpt = stripExternalSourcesFromText(typeof parsed.excerpt === 'string' ? parsed.excerpt : '');
          const rewrittenContent = stripExternalSourcesFromText(typeof parsed.content === 'string' ? parsed.content : '');
          const articleText = plainText(rewrittenContent);
          const qualityIssues: string[] = [];
          if (rewrittenTitle.length < 20) qualityIssues.push('title too short');
          if (rewrittenExcerpt.length < 40) qualityIssues.push('excerpt too short');
          if (articleText.length < 120) qualityIssues.push('article body too short');
          if (normalizeText(rewrittenTitle) === normalizeText(title)) qualityIssues.push('title unchanged');
          if (content && normalizeText(rewrittenContent) === normalizeText(content)) {
            qualityIssues.push('article body unchanged');
          }
          if (qualityIssues.length > 0) {
            failures.push(`${model}: ${qualityIssues.join(', ')}`);
            if (attempt === 0) continue;
            break;
          }

          markKeySuccess(apiKey);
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
          };
        } catch (error) {
          failures.push(`${model}: ${error instanceof Error ? error.message : String(error)}`);
          break;
        }
      }
    }
  }

  throw new Error(`Gemini rewrite failed on all configured keys/models (${failures.join('; ')}).`);
}
