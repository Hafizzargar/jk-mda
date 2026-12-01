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

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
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
  const prompt = `You are a careful KJCPL newsroom editor. ${languageInstruction} Preserve only verifiable facts. Do not invent quotes, dates, numbers, official actions, or context. If the material is too incomplete to write a factual report, explain that in the JSON fields rather than filling gaps.

Rewrite the headline, short excerpt, and full article body with fresh sentence structures. Return JSON only with these fields: "title", "excerpt", "content", "suggestedCategory", and "suggestedDistrict".

The title must be a clear original news headline. The excerpt should be a concise lead. The content should be a readable, structured article in HTML. Category: ${category}. District: ${district}.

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
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.25,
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
          continue;
        }

        const data = await response.json();
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof rawText !== 'string' || !rawText.trim()) {
          failures.push(`${model}: empty response`);
          continue;
        }

        let parsed: Partial<RequiredAiRewriteResult>;
        try {
          const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
          parsed = JSON.parse(cleaned);
        } catch {
          failures.push(`${model}: invalid JSON response`);
          continue;
        }

        const rewrittenTitle = sanitizeHeadline(typeof parsed.title === 'string' ? parsed.title : '');
        const rewrittenExcerpt = stripExternalSourcesFromText(typeof parsed.excerpt === 'string' ? parsed.excerpt : '');
        const rewrittenContent = stripExternalSourcesFromText(typeof parsed.content === 'string' ? parsed.content : '');
        if (
          rewrittenTitle.length < 20 ||
          rewrittenExcerpt.length < 40 ||
          rewrittenContent.length < 120 ||
          normalizeText(rewrittenTitle) === normalizeText(title) ||
          (content && normalizeText(rewrittenContent) === normalizeText(content))
        ) {
          failures.push(`${model}: rewrite was incomplete or unchanged`);
          continue;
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
      }
    }
  }

  throw new Error(`Gemini rewrite failed on all configured keys (${failures.join(', ')}).`);
}
