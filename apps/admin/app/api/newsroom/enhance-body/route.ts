import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from '@/lib/newsroom/gemini-keys';
import {
  stripExternalSourcesFromText,
  sanitizeHeadline,
  synthesizeFullOriginalBody,
} from '@/lib/newsroom/source-sanitizer';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.edit');
    if (!isEmployeeAuthorization(auth)) {
      const authCreate = await authorizeEmployeeRequest(request, 'article.create');
      if (!isEmployeeAuthorization(authCreate)) {
        return auth;
      }
    }

    const body = await request.json();
    const { title, excerpt, content, category, district } = body;

    if (!title && !content && !excerpt) {
      return Response.json(
        { error: 'Please provide at least a title, excerpt, or notes to generate the story body.' },
        { status: 400 }
      );
    }

    const apiKeys = getOrderedKeyCascade();
    if (apiKeys.length === 0) {
      return Response.json({ error: 'Gemini API key is not configured.' }, { status: 503 });
    }

    // Determine appropriate regional dateline based on district and title
    const distLower = (district || '').toLowerCase();
    const titleLower = (title || '').toLowerCase();
    const isKashmir = distLower.includes('srinagar') || distLower.includes('anantnag') || distLower.includes('baramulla') || titleLower.includes('srinagar') || titleLower.includes('kashmir');
    const isJammu = distLower.includes('jammu') || distLower.includes('udhampur') || distLower.includes('kathua') || titleLower.includes('jammu');
    const isChenab = distLower.includes('doda') || distLower.includes('kishtwar') || distLower.includes('ramban') || titleLower.includes('doda') || titleLower.includes('kishtwar');
    const isInternational = (category || '').toLowerCase().includes('international') || (category || '').toLowerCase().includes('world');

    const defaultDateline = isChenab
      ? 'DODA — '
      : isJammu
      ? 'JAMMU — '
      : isKashmir
      ? 'SRINAGAR — '
      : isInternational
      ? 'GLOBAL DESK — '
      : 'NEW DELHI — ';

    const prompt = `You are a senior broadsheet journalist and chief writer for KJCPL (KJCPL News Network).
Your mission is to take the headline, lead summary, and existing facts/notes below and write a COMPLETE, IN-DEPTH, AUTHORITATIVE news article of strictly 7 to 15 crisp sentences (around 150 to 320 words) organized across 3 to 4 clean paragraphs with outstanding readability.

HEADLINE: ${sanitizeHeadline(title) || 'Developing Story'}
LEAD SUMMARY: ${stripExternalSourcesFromText(excerpt) || 'None provided'}
CATEGORY: ${category || 'General'}
DISTRICT/LOCATION: ${district || 'Jammu & Kashmir'}
EXISTING NOTES / ROUGH STUB:
${stripExternalSourcesFromText(content || '').slice(0, 4000)}

STRICT EDITORIAL & BRAND PROTECTION RULES:
1. ZERO COMPETITOR NAMES OR BYLINES:
   - NEVER mention any external newspaper, wire service, or media portal (NEVER write "According to Greater Kashmir", "Daily Excelsior reported", "The Tribune stated", "PTI reported", "ANI", "BBC", etc.).
   - Attribute facts directly to primary administrative authorities, court documents, police releases, official statements, or "KJCPL Ground Bureau".
2. LENGTH & PARAGRAPH DISCIPLINE (MANDATORY):
   - Total article length MUST be between 7 and 15 sentences (minimum 7 sentences, maximum 15 sentences). Never output a short 2–4 line summary or exceed 15 sentences.
   - Structure into 3 to 4 focused HTML <p> paragraphs (2 to 4 sentences per paragraph):
     * Paragraph 1 (Lead): Begin immediately with an ALL-CAPS bold dateline (e.g. <strong>${defaultDateline}</strong>) followed by the core development and immediate facts.
     * Paragraph 2 (Key Details & Attribution): Verified administrative, legal, police, or official actions and stakeholders involved.
     * Paragraph 3 (Context & Public Impact): Regional or public significance and factual background.
     * Paragraph 4 (Outlook): Next steps, ongoing inquiry, or what citizens should anticipate.
3. FORMATTING:
   - Output pure HTML compatible with rich text editors (<p>, <strong>, <em>).
   - Do NOT wrap in markdown code blocks (\`\`\`html). Output the raw HTML directly.`;

    const failures: string[] = [];
    const models = ['gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];
    for (const model of models) {
      for (const apiKey of apiKeys) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                  temperature: 0.35,
                  maxOutputTokens: 8192,
                },
              }),
              signal: AbortSignal.timeout(30_000),
            }
          );

          if (!res.ok) {
            failures.push(`HTTP ${res.status}`);
            if (res.status === 429 || res.status === 503) {
              markKeyCooldown(apiKey);
            }
            continue;
          }

          const data = await res.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof rawText !== 'string' || !rawText.trim()) {
            failures.push('empty response');
            continue;
          }

          // Strip any markdown code fences if present
          let cleanHtml = rawText.replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/i, '').trim();

          // Run failsafe source sanitizer to strip any competitor names
          cleanHtml = stripExternalSourcesFromText(cleanHtml);

          if (cleanHtml.length > 100) {
            markKeySuccess(apiKey);
            await recordAiHistoryEvent({
              eventType: 'body_enhanced',
              triggerSource: 'manual_rewrite',
              outcome: 'rewritten',
              summary: `Gemini (${model}) enhanced body for "${String(title || '').slice(0, 120)}"`,
              headline: String(title || ''),
              category: typeof category === 'string' ? category : null,
              district: typeof district === 'string' ? district : null,
              model,
              bodyPreview: cleanHtml.replace(/<[^>]+>/g, ' ').trim().slice(0, 1200),
            });
            return Response.json({
              success: true,
              content: cleanHtml,
            });
          }
        } catch (e: any) {
          failures.push(e?.message || 'timeout');
        }
      }
    }

    // Failsafe fallback: When all AI models are rate-limited or in cooldown,
    // synthesize a rich multi-paragraph journalistic report deterministically
    const fullOriginalDispatch = synthesizeFullOriginalBody({
      headline: title || 'Developing Regional Story',
      rawSnippet: content || excerpt || title,
      category,
      district,
      dateline: defaultDateline,
      scope: isInternational ? 'International' : isKashmir || isJammu || isChenab ? 'Local News' : 'National',
    });

    const fallbackHtml = fullOriginalDispatch
      .split('\n\n')
      .map((p) => `<p>${p}</p>`)
      .join('\n');

    await recordAiHistoryEvent({
      eventType: 'body_enhance_deterministic_fallback',
      triggerSource: 'manual_rewrite',
      outcome: 'failed',
      summary: `Gemini enhance-body failed; used deterministic fallback for "${String(title || '').slice(0, 120)}"`,
      headline: String(title || ''),
      error: `All Gemini body models failed (${failures.join(', ')})`,
      failures,
    });

    return Response.json({
      success: true,
      content: fallbackHtml,
    });
  } catch (error: any) {
    console.error('[EnhanceBodyAPI] Error:', error);
    return Response.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}
