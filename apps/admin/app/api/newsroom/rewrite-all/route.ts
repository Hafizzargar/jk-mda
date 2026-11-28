import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getOrderedKeyCascade, markKeyCooldown, markKeySuccess } from '@/lib/newsroom/gemini-keys';
import { stripExternalSourcesFromText, sanitizeHeadline } from '@/lib/newsroom/source-sanitizer';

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
        { error: 'Please provide at least a title, excerpt, notes, or raw news text to rewrite.' },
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

    const prompt = `You are a master news editor and lead investigative journalist for KJCPL (KJCPL News Network).

YOUR MISSION HAS TWO STEPS:
STEP 1: COMPREHEND & UNDERSTAND THE NEWS:
- Deeply analyze the raw news report, draft, notes, and headline provided below.
- Extract all verifiable facts: Who is involved? What happened? When and where? What are the key official actions, legal proceedings, public impacts, and context?

STEP 2: REWRITE ENTIRELY IN YOUR OWN FRESH, SIMPLE WORDS (ZERO VERBATIM COPYING):
- Write in your own fresh, natural, highly engaging editorial voice.
- DO NOT copy sentences verbatim from the input.
- SEMANTIC RE-IMAGINING (SAME MEANING, DIFFERENT WORDS): Grasp the underlying factual meaning deeply, then express the same fact with completely new sentence structures and natural journalistic wording. For example, if the wire says "He is going to Jammu", comprehend the meaning and write: "They may have to travel to Jammu" or "Arrangements are underway for transit to Jammu".
- Keep the language crystal-clear, simple, and direct ("do simple") so everyday citizens and mobile readers can easily grasp it without stumbling on confusing bureaucratic jargon.
- Rewrite all aspects:
  1. "title": An original, magnetic, active headline in your own words (50 to 95 characters). Engaging, modern, and 100% faithful to the facts.
  2. "excerpt": A captivating 2 to 3-sentence lead summary / teaser (60 to 90 words) in your own words that hooks the reader and highlights what is at stake.
  3. "content": A rich, comprehensive, structured news story body (450 to 700 words) formatted in pure HTML:
     - Lead paragraph starting with an ALL-CAPS bold regional dateline: <strong>${defaultDateline}</strong>
     - Styled Key Highlights callout box near the top summarizing 3 key takeaways:
       <div class="my-4 rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 dark:border-cyan-800/60 dark:bg-cyan-950/40">
         <p class="font-bold text-sm text-cyan-950 dark:text-cyan-200 mb-2">⚡ Key Story Highlights</p>
         <ul class="space-y-1 text-sm text-cyan-900 dark:text-cyan-300">
           <li><strong>Core Action:</strong> ...</li>
           <li><strong>Key Detail:</strong> ...</li>
           <li><strong>Public / Legal Impact:</strong> ...</li>
         </ul>
       </div>
     - 3 to 4 narrative sections with natural <h2> subheadings (e.g. <h2>What Happened & Background</h2>, <h2>Official Action & Proceedings</h2>, <h2>Community Impact & Next Steps</h2>).
     - Short, bite-sized paragraphs (strictly 2 to 4 sentences).
     - A forward-looking concluding outlook on upcoming hearings, citizen advisories, or administrative actions.
  4. "suggestedCategory": Best matching canonical category (e.g. Politics, Economy, Environment, Judiciary, Local News, Crime & Safety, Health & Science, Education, Sports, International).
  5. "suggestedDistrict": Primary J&K district (e.g. srinagar, jammu, doda, kishtwar, anantnag, baramulla, etc.) or null if national/international.

STRICT BRAND & COPYRIGHT RULES:
- ZERO external newspaper or wire service names (NEVER write 'Greater Kashmir', 'Daily Excelsior', 'The Tribune', 'Times of India', 'PTI', 'ANI', 'BBC', etc.).
- Attribute facts directly to primary administrative authorities, court orders, police releases, official gazettes, or "KJCPL Ground Bureau".

INPUT NEWS TO COMPREHEND AND REWRITE:
HEADLINE: ${sanitizeHeadline(title) || 'Developing Story'}
LEAD SUMMARY: ${stripExternalSourcesFromText(excerpt) || 'None provided'}
CATEGORY: ${category || 'General'}
DISTRICT/LOCATION: ${district || 'Jammu & Kashmir'}
RAW TEXT / NOTES / BODY:
${stripExternalSourcesFromText(content || '').slice(0, 5000)}

Return ONLY valid JSON matching this exact structure:
{
  "title": "Fresh, simple, original headline",
  "excerpt": "Clear, captivating 2-3 sentence lead summary in simple words.",
  "content": "<p><strong>DATELINE — </strong>Lead paragraph...</p>...",
  "suggestedCategory": "Judiciary",
  "suggestedDistrict": "srinagar"
}`;

    const failures: string[] = [];
    for (const apiKey of apiKeys) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 8192,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(45_000),
        }
      );

      if (!res.ok) {
        console.error(`[RewriteAllAPI] Gemini request failed with HTTP ${res.status}.`);
        failures.push(`HTTP ${res.status}`);
        if (res.status === 429 || res.status === 503) {
          markKeyCooldown(apiKey);
        }
        continue;
      }

      const data = await res.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        failures.push('Empty candidate');
        continue;
      }

      let parsed: {
        title?: string;
        excerpt?: string;
        content?: string;
        suggestedCategory?: string;
        suggestedDistrict?: string | null;
      };

      try {
        let cleanText = rawText.trim();
        if (cleanText.startsWith('```')) {
          cleanText = cleanText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        parsed = JSON.parse(cleanText);
      } catch (parseErr) {
        console.error('[RewriteAllAPI] JSON parse error:', parseErr, rawText);
        failures.push('Invalid JSON returned');
        continue;
      }

      if (!parsed.title || !parsed.content) {
        failures.push('Missing title or content in response');
        continue;
      }

      markKeySuccess(apiKey);

      return Response.json({
        success: true,
        title: sanitizeHeadline(parsed.title),
        excerpt: stripExternalSourcesFromText(parsed.excerpt || ''),
        content: stripExternalSourcesFromText(parsed.content),
        suggestedCategory: parsed.suggestedCategory || category || 'General',
        suggestedDistrict: parsed.suggestedDistrict || district || null,
      });
    }

    return Response.json(
      { error: `AI rewrite failed on all keys (${failures.join(', ')}). Please try again shortly.` },
      { status: 502 }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[RewriteAllAPI] Internal error:', err);
    return Response.json({ error: errorMsg }, { status: 500 });
  }
}
