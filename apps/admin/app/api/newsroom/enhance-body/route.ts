import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from '@/lib/newsroom/gemini-keys';
import {
  stripExternalSourcesFromText,
  sanitizeHeadline,
  synthesizeFullOriginalBody,
} from '@/lib/newsroom/source-sanitizer';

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

    const prompt = `You are a senior investigative broadsheet journalist and chief writer for KJCPL (KJCPL News Network).
Your mission is to take the headline, lead summary, and existing facts/notes below and write a COMPLETE, IN-DEPTH, AUTHORITATIVE 500 to 750-word news article with outstanding readability.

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
2. BITE-SIZED PARAGRAPHS:
   - Strictly 2 to 4 sentences per paragraph. Avoid long walls of text.
3. ARTICLE STRUCTURE (Output clean HTML body paragraphs):
   - LEAD PARAGRAPH: Begin immediately with an ALL-CAPS bold dateline (e.g. <strong>${defaultDateline}</strong>). Deliver the core development with vivid clarity and human significance.
   - KEY HIGHLIGHTS BOX: Include a 3-bullet Key Highlights box near the top using:
     <div class="my-4 rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 dark:border-cyan-800/60 dark:bg-cyan-950/40">
       <p class="font-bold text-sm text-cyan-950 dark:text-cyan-200 mb-2">⚡ Key Story Highlights</p>
       <ul class="space-y-1 text-sm text-cyan-900 dark:text-cyan-300">
         <li><strong>Crucial Action:</strong> ...</li>
         <li><strong>Factual Detail:</strong> ...</li>
         <li><strong>Legal / Civic Impact:</strong> ...</li>
       </ul>
     </div>
   - 3 to 4 IN-DEPTH NARRATIVE SECTIONS:
     Use natural, story-specific <h2> subheadings (e.g. <h2>Factual Background & Case Proceedings</h2>, <h2>Judicial Observations & Legal Grounds</h2>, <h2>Ground Implications & Civic Context</h2>).
   - CONCLUDING OUTLOOK:
     Conclude with what happens next, ongoing inquiries, next hearing or implementation dates, or what citizens should anticipate.
4. FORMATTING:
   - Output pure HTML compatible with rich text editors (<p>, <h2>, <ul>, <li>, <blockquote>, <strong>, <em>).
   - Do NOT wrap in markdown code blocks (\`\`\`html). Output the raw HTML directly.`;

    const failures: string[] = [];
    const models = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-1.5-flash'];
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

    return Response.json({
      success: true,
      content: fallbackHtml,
    });
  } catch (error: any) {
    console.error('[EnhanceBodyAPI] Error:', error);
    return Response.json({ error: error?.message || 'Internal Server Error' }, { status: 500 });
  }
}
