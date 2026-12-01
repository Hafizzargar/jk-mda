import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';
import {
  sanitizeHeadline,
  stripExternalSources,
  normalizeSourceName,
  fetchKJCPLFacebookPosts,
  rewriteHeadlineOriginal,
  synthesizeFullOriginalBody,
} from './process-ai-drafts-with-gemini.mjs';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceKey) {
  console.error('Missing SUPABASE_SERVICE_KEY or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const sb = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const parser = new Parser({
  timeout: 10000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) KJCPL-NewsIntel/1.0',
    'Accept': 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
  },
});

// Regional Jammu & Kashmir and Verified National Feeds
// Core J&K Regional Platforms are prioritized first, followed by national desks
const FEEDS = [
  // --- Priority 1: Leading Jammu & Kashmir Regional Platforms ---
  { name: 'Greater Kashmir', url: 'https://www.greaterkashmir.com/feed/' },
  { name: 'Kashmir Observer', url: 'https://kashmirobserver.net/feed/' },
  { name: 'Kashmir Times', url: 'https://kashmirtimes.com/feed/' },
  { name: 'Daily Excelsior', url: 'https://news.google.com/rss/search?q=site:dailyexcelsior.com+when:2d&hl=en-IN&gl=IN&ceid=IN:en' },
  { name: 'Kashmir Life', url: 'https://kashmirlife.net/feed/' },
  { name: 'Rising Kashmir', url: 'https://risingkashmir.com/feed/' },

  // --- Priority 1B: Rural J&K Ground & Regional Wires ---
  { name: 'The Chenab Times (Rural Ground Bureau)', url: 'https://thechenabtimes.com/feed/' },
  { name: 'Rural J&K Wire', url: 'https://news.google.com/rss/search?q=(Doda+OR+Kishtwar+OR+Ramban+OR+Banihal+OR+Bhaderwah+OR+Rajouri+OR+Poonch)+when:3d&hl=en-IN&gl=IN&ceid=IN:en' },
  { name: 'Cross Town News (Rural Administration & Civic)', url: 'https://news.google.com/rss/search?q=site:crosstownnews.in+when:7d&hl=en-IN&gl=IN&ceid=IN:en' },

  // --- Priority 2: Official Regional & National Desks ---
  { name: 'AIR News Regional', url: 'https://news.google.com/rss/search?q=site:newsonair.gov.in+when:2d&hl=en-IN&gl=IN&ceid=IN:en' },
  { name: 'PIB National News', url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2' },
  { name: 'DD News National', url: 'https://news.google.com/rss/search?q=site:ddnews.gov.in+when:2d&hl=en-IN&gl=IN&ceid=IN:en' },
  { name: 'The Hindu National', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },

  // --- Priority 3: International & Global Desks ---
  { name: 'Al Jazeera International', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { name: 'BBC World News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'South China Morning Post', url: 'https://www.scmp.com/rss/feed/' },
  { name: 'Iran International', url: 'https://www.iranintl.com/en/feed' },
];

const defaultModels = [
  'openrouter/free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'particle-ai/particle-1:free',
  'liquid/lfm-3-1.7b:free',
  'inclusionai/ling-3.2-flash:free',
];

const rawModels = process.env.AI_MODELS ? process.env.AI_MODELS.split(',').map((m) => m.trim()).filter(Boolean) : defaultModels;
const MODELS = rawModels.length > 0 ? rawModels : defaultModels;
const openrouterKey = process.env.OPENROUTER_KEY || process.env.OPENROUTER_API_KEY;

async function ai(prompt) {
  // 1. Try Google Gemini with model cascade and key rotation
  const geminiKeys = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    process.env.GEMINI_API_KEY_2,
  ]
    .filter(Boolean)
    .flatMap((k) => k.split(','))
    .map((k) => k.trim())
    .filter(Boolean);

  const geminiModels = ['gemini-2.0-flash', 'gemini-1.5-flash'];

  for (const model of geminiModels) {
    for (const key of geminiKeys) {
      try {
        console.log(`  [AI] Querying Google Gemini (${model})...`);
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 8192,
            },
          }),
          signal: AbortSignal.timeout(12000),
        });

        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            console.log(`  [AI] Successfully synthesized using Google Gemini (${model}).`);
            return text.replace(/```json|```/g, '').trim();
          }
        } else {
          const errText = await res.text().catch(() => '');
          if (res.status === 429) {
            console.warn(`  [AI] Gemini ${model} hit rate limit (HTTP 429), switching to in-house engine...`);
            break; // Don't hang on 429 quota exhaustion
          }
          if (res.status === 404) {
            continue;
          }
          console.warn(`  [AI] Gemini ${model} returned HTTP ${res.status}: ${errText.slice(0, 100)}`);
        }
      } catch (e) {
        console.warn(`  [AI] Gemini call error: ${e.message}`);
      }
    }
  }

  // 2. Fall back to OpenRouter free models (top 2 models only with strict 12s timeout)
  if (!openrouterKey) {
    console.warn('[NewsIntel] No OPENROUTER_KEY provided. Switching to In-House Broadsheet Synthesizer.');
    return null;
  }

  for (const model of MODELS.slice(0, 2)) {
    try {
      console.log(`  [AI] Querying model: ${model}...`);
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openrouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://www.kjcpl.site',
          'X-Title': 'KJCPL Autonomous News Intelligence',
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`  [AI] Model ${model} returned HTTP ${res.status}: ${errText.slice(0, 120)}`);
        continue;
      }

      const json = await res.json();
      const content = json.choices?.[0]?.message?.content;
      if (content) {
        return content.replace(/```json|```/g, '').trim();
      }
    } catch (err) {
      console.warn(`  [AI] Model ${model} network error: ${err.message}`);
    }
  }
  return null;
}

const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'cannot', 'could',
  'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has',
  'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'i', 'if',
  'in', 'into', 'is', 'it', 'its', 'itself', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not',
  'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over',
  'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them',
  'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until',
  'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why',
  'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves', 'says', 'said', 'amid', 'report',
  'reports', 'herald', 'wire', 'news', 'update', 'updates'
]);

function extractTitleTokens(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function areNewsTitlesDuplicate(titleA, titleB) {
  const tokensA = new Set(extractTitleTokens(titleA));
  const tokensB = new Set(extractTitleTokens(titleB));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = intersection / union;
  const overlapMin = intersection / Math.min(tokensA.size, tokensB.size);

  return intersection >= 4 || (intersection >= 3 && overlapMin >= 0.5) || jaccard >= 0.4;
}

export async function runNewsIntel() {
  console.log(`\n========================================`);
  console.log(`Starting $0 Autonomous News Intelligence`);
  console.log(`Supabase URL: ${supabaseUrl}`);
  console.log(`OpenRouter Configured: ${Boolean(openrouterKey)}`);
  console.log(`Models Pool: ${MODELS.join(', ')}`);
  console.log(`========================================\n`);

  let made = 0;
  const MAX_PER_RUN = 5;

  // Check if offline auto-approval mode is enabled in site_settings
  let autoPublishEnabled = false;
  try {
    const { data: stRow } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    autoPublishEnabled = Boolean(stRow?.value?.auto_publish_enabled);
    if (autoPublishEnabled) {
      console.log('⚡ [NewsIntel] Autonomous Auto-Approval Mode is ENABLED. New verified dispatches will be published live!');
    }
  } catch (err) {
    console.warn('[NewsIntel] Could not query auto_publish_enabled:', err?.message);
  }

  // Pre-fetch recent articles and drafts to build an in-memory cross-feed deduplication registry
  const recentKnownTitles = [];
  try {
    const { data: recentArticles } = await sb
      .from('articles')
      .select('title')
      .order('created_at', { ascending: false })
      .limit(150);
    if (recentArticles) {
      recentArticles.forEach((a) => {
        if (a.title) recentKnownTitles.push(a.title);
      });
    }

    const { data: recentDrafts } = await sb
      .from('ai_drafts')
      .select('source_title')
      .neq('status', 'rejected')
      .order('created_at', { ascending: false })
      .limit(150);
    if (recentDrafts) {
      recentDrafts.forEach((d) => {
        if (d.source_title) recentKnownTitles.push(d.source_title);
      });
    }

    // Pull recent Facebook posts from KJCPL page for cross-platform deduplication
    const fbPosts = await fetchKJCPLFacebookPosts().catch(() => []);
    if (fbPosts.length > 0) {
      console.log(`  Loaded ${fbPosts.length} Facebook posts from KJCPL page for deduplication.`);
      recentKnownTitles.push(...fbPosts);
    }
  } catch (cacheErr) {
    console.warn('[NewsIntel] Could not pre-fetch known titles for deduplication cache:', cacheErr.message);
  }

  for (const feed of FEEDS) {
    if (made >= MAX_PER_RUN) break;
    console.log(`\nFetching Feed: [${feed.name}] (${feed.url})...`);

    let items = [];
    try {
      const response = await fetch(feed.url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        throw new Error(`Status code ${response.status}`);
      }
      const xml = await response.text();
      const parsed = await parser.parseString(xml);
      items = parsed.items || [];
      console.log(`  Found ${items.length} raw feed items.`);
    } catch (err) {
      console.warn(`  Feed fetch failed for ${feed.name}: ${err.message}`);
      continue;
    }

    for (const it of items.slice(0, 10)) {
      if (made >= MAX_PER_RUN) break;

      const link = (it.link || it.guid || '').trim();
      const title = (it.title || '').trim();

      if (!link || !title) continue;

      // 1. Skip items older than 48 hours
      const pubDate = new Date(it.isoDate || it.pubDate || Date.now());
      if (Date.now() - pubDate.getTime() > 48 * 3600 * 1000) {
        continue;
      }

      // 2. URL Deduplication in ai_drafts
      const { data: seenUrl, error: seenUrlErr } = await sb
        .from('ai_drafts')
        .select('id')
        .eq('source_url', link)
        .maybeSingle();

      if (seenUrlErr && seenUrlErr.code === 'PGRST205') {
        console.error('\n[NewsIntel] Table "public.ai_drafts" not found in Supabase.');
        console.error('Please execute the SQL in supabase/migrations/20261119110000_ai_drafts_free_stack.sql in your Supabase SQL editor.');
        return { made: 0, error: 'Table not found' };
      }

      if (seenUrl) {
        continue;
      }

      // Also check articles table so we never duplicate existing published articles
      const { data: seenArticle } = await sb
        .from('articles')
        .select('id')
        .eq('source_url', link)
        .maybeSingle();

      if (seenArticle) {
        continue;
      }

      // Multi-layer cross-feed semantic deduplication check
      const matchedKnownTitle = recentKnownTitles.find((known) =>
        areNewsTitlesDuplicate(title, known)
      );
      if (matchedKnownTitle) {
        console.log(`  Skipping duplicate news story: "${title.slice(0, 50)}..." matches existing "${matchedKnownTitle.slice(0, 50)}..."`);
        continue;
      }

      // 3. Duplicate headline check using pg_trgm similarity via similar_recent RPC
      try {
        const { data: duplicateCount, error: rpcErr } = await sb.rpc('similar_recent', { t: title });
        if (!rpcErr && typeof duplicateCount === 'number' && duplicateCount > 0) {
          console.log(`  Skipping duplicate headline (>60% similar to recent item): "${title.slice(0, 60)}..."`);
          continue;
        }
      } catch {
        // If extension / RPC not yet applied, fallback smoothly
      }

      console.log(`\n  Processing candidate: "${title}"`);
      const rawSnippet = (it.contentSnippet || it.content || it.summary || '').slice(0, 3000);

      const prompt = `You are a senior investigative journalist writing for KJCPL Newsroom (Jammu & Kashmir's premier digital broadsheet).
Your task is to take the factual information below and write an ORIGINAL, authoritative, high-impact news report in our own distinctive editorial voice.

CRITICAL EDITORIAL RULES:
1. ORIGINAL BYLINE & EDITORIAL VOICE (LOOK LIKE WE WROTE IT):
   - Write from our own newsroom perspective ("KJCPL Ground Bureau" / "Special Correspondent").
   - NEVER mention the name of another newspaper, wire service, or portal (NEVER write "According to Greater Kashmir", "Daily Excelsior reported", "in a report by GK", "wire reports state", etc.).
   - Attribute all facts directly to real-world primary sources, official authorities, or ground observations: e.g. "Police officials confirmed in an official statement", "District Administration authorities announced", "The Meteorological Centre stated", "Eyewitnesses on the ground reported", "Official inquiry orders revealed", etc.
2. MAGNETIC, ORIGINAL HEADLINE:
   - Formulate a 100% original, active, compelling headline written by KJCPL desk.
   - Do NOT just copy the source headline verbatim. Rewrite it using active voice, strong power verbs, and human significance.
3. IN-DEPTH, READER-FRIENDLY JOURNALISTIC REPORT:
   - Write a rich, captivating 3-to-4 paragraph news report that readers find easy to understand, informative, and engaging (180-280 words).
   - Paragraph 1 (The Breaking Lead): Must begin immediately with an authoritative ALL-CAPS local dateline based on the district/region:
     * Srinagar / Kashmir: "SRINAGAR — ..."
     * Anantnag / South Kashmir: "ANANTNAG — ..."
     * Baramulla / North Kashmir: "BARAMULLA — ..."
     * Doda / Kishtwar / Chenab: "DODA — ..." or "KISHTWAR — ..."
     * Jammu / Plains: "JAMMU — ..."
     * Ladakh: "LEH — ..." or "KARGIL — ..."
     * National / India: "NEW DELHI — ..."
     * International: "GLOBAL DESK — ..."
     Deliver the core breaking development with immediacy, vivid clarity, and human interest.
   - Paragraph 2 (Factual Depth & Official Action): Detail the concrete events, seized assets, numbers, legal provisions, or administrative orders in flowing, easy-to-read narrative prose.
   - Paragraph 3 (Official Statements & Context): Incorporate statements or positions from authorities, police, or local officials explaining the rationale, legal background, or broader context.
   - Paragraph 4 (Civic Outlook): Conclude with what happens next, ongoing inquiries, or what citizens and local communities should anticipate.
   - Separate paragraphs cleanly with double newlines (\n\n). Do NOT produce raw bulleted lists or single-word fragments.
4. MULTILINGUAL OUTPUT:
   - "summary_hi": Professional Hindi translation in Devanagari script with the matching Hindi dateline.
   - "summary_ur": Professional Urdu translation in Nastaliq script with the matching Urdu dateline.

Return a valid JSON object with the exact keys:
- "headline": Original, authoritative English news headline written by KJCPL desk.
- "summary": The complete 3-to-4 paragraph captivating news dispatch with double newlines between paragraphs, starting with the ALL-CAPS dateline.
- "category": One of Politics, Economy, Environment, Local News, Culture, Science, Transit, Health & Science, or Investigation.
- "district": Primary district name (e.g. srinagar, doda, kishtwar, anantnag, baramulla, jammu, ramban, etc.), or null.
- "tags": Array of 3 to 5 lowercase keyword strings.
- "claims": Array of 3 to 5 complete, standalone factual sentences extracted from the text (never single words).
- "summary_hi": Complete Hindi translation.
- "summary_ur": Complete Urdu translation.

Strict rule: Base all reporting strictly on the verified facts in the text. Do not invent false facts.

Title: ${title}
Text: ${rawSnippet || title}`;

      const rawAi = await ai(prompt);
      let parsedAi = null;
      if (rawAi) {
        try {
          parsedAi = JSON.parse(rawAi);
        } catch (err) {
          console.warn(`  JSON parse failed: ${err.message}`);
        }
      }

      if (!parsedAi) {
        // Fallback journalistic formulation when AI is rate-limited so verified stories are never dropped
        const textSample = `${title} ${rawSnippet || ''}`.toLowerCase();
        let dateline = 'NEW DELHI — ';
        let category = 'National';

        if (feed.name.includes('Iran')) {
          dateline = 'TEHRAN — ';
          category = 'Politics';
        } else if (feed.name.includes('China') || feed.name.includes('SCMP')) {
          dateline = 'BEIJING — ';
          category = 'Politics';
        } else if (feed.name.includes('Al Jazeera') || feed.name.includes('BBC')) {
          dateline = 'GLOBAL DESK — ';
          category = 'Politics';
        } else if (textSample.includes('telangana') || textSample.includes('hyderabad')) {
          dateline = 'HYDERABAD — ';
          category = 'National';
        } else if (textSample.includes('andhra') || textSample.includes('amaravati') || textSample.includes('vijayawada') || textSample.includes('vizag') || textSample.includes('ysrcp')) {
          dateline = 'AMARAVATI — ';
          category = 'National';
        } else if (textSample.includes('tamil nadu') || textSample.includes('chennai')) {
          dateline = 'CHENNAI — ';
          category = 'National';
        } else if (textSample.includes('karnataka') || textSample.includes('bengaluru') || textSample.includes('bangalore')) {
          dateline = 'BENGALURU — ';
          category = 'National';
        } else if (textSample.includes('maharashtra') || textSample.includes('mumbai')) {
          dateline = 'MUMBAI — ';
          category = 'National';
        } else if (textSample.includes('kerala') || textSample.includes('thiruvananthapuram') || textSample.includes('kochi')) {
          dateline = 'THIRUVANANTHAPURAM — ';
          category = 'National';
        } else if (textSample.includes('doda') || textSample.includes('bhaderwah') || textSample.includes('chenab')) {
          dateline = 'DODA — ';
          category = 'Local News';
        } else if (textSample.includes('kishtwar')) {
          dateline = 'KISHTWAR — ';
          category = 'Local News';
        } else if (textSample.includes('ramban') || textSample.includes('banihal')) {
          dateline = 'RAMBAN — ';
          category = 'Local News';
        } else if (textSample.includes('jammu') || textSample.includes('kathua') || textSample.includes('udhampur')) {
          dateline = 'JAMMU — ';
          category = 'Local News';
        } else if (textSample.includes('srinagar') || textSample.includes('kashmir') || textSample.includes('anantnag') || textSample.includes('baramulla') || textSample.includes('j&k')) {
          dateline = 'SRINAGAR — ';
          category = 'Local News';
        } else if (feed.name.includes('AIR') || feed.name.includes('PIB') || feed.name.includes('DD News') || feed.name.includes('Hindu') || feed.name.includes('National')) {
          dateline = 'NEW DELHI — ';
          category = 'National';
        } else {
          dateline = 'SRINAGAR — ';
          category = 'Local News';
        }

        const originalHeadline = rewriteHeadlineOriginal(title, category);
        const fullArticleDispatch = synthesizeFullOriginalBody({
          headline: originalHeadline,
          rawSnippet: rawSnippet || title,
          category,
          district: null,
          dateline,
          scope: category === 'Politics' ? 'International' : category === 'National' ? 'National' : 'Local News',
        });

        parsedAi = {
          headline: originalHeadline,
          summary: fullArticleDispatch,
          category,
          district: null,
          tags: ['breaking', 'news', 'dispatch'],
          claims: [originalHeadline],
          summary_hi: null,
          summary_ur: null,
        };
      }

      const cleanEnglishHeadline = rewriteHeadlineOriginal(parsedAi.headline?.trim() || title, parsedAi.category, parsedAi.district);
      const cleanSummary = stripExternalSources(parsedAi.summary || cleanEnglishHeadline);
      const normalizedSourceName = normalizeSourceName(feed.name, parsedAi.category, parsedAi.district);

      const insertPayload = {
        source_name: normalizedSourceName,
        source_url: link,
        source_title: cleanEnglishHeadline,
        published_at: pubDate.toISOString(),
        summary: cleanSummary,
        summary_hi: parsedAi.summary_hi ? stripExternalSources(parsedAi.summary_hi) : null,
        summary_ur: parsedAi.summary_ur ? stripExternalSources(parsedAi.summary_ur) : null,
        category: parsedAi.category || 'Local News',
        district: parsedAi.district ? String(parsedAi.district).toLowerCase() : null,
        tags: Array.isArray(parsedAi.tags) ? parsedAi.tags : [],
        claims: Array.isArray(parsedAi.claims) ? parsedAi.claims.map(stripExternalSources) : [],
        status: 'pending',
      };

      // If Auto-Approval (Offline Mode) is enabled, publish directly to articles
      if (autoPublishEnabled) {
        try {
          const rawCat = parsedAi.category || 'Local News';
          const cleanSlug = `${cleanEnglishHeadline.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)}-${Date.now().toString(36).slice(-4)}`;
          const fullContent = (parsedAi.summary || cleanEnglishHeadline).trim();
          const nowIso = new Date().toISOString();

          const { data: liveArticle, error: liveArtErr } = await sb.from('articles').insert({
            title: cleanEnglishHeadline.slice(0, 250),
            slug: cleanSlug,
            excerpt: (parsedAi.summary || cleanEnglishHeadline).slice(0, 400),
            content: fullContent,
            category: rawCat,
            district: parsedAi.district ? String(parsedAi.district).toLowerCase() : null,
            status: 'published',
            published_at: nowIso,
            author_display_name: 'KJCPL Ground Bureau',
            source_name: null,
            source_url: null,
          }).select('id').single();

          if (!liveArtErr && liveArticle) {
            insertPayload.status = 'approved';
            insertPayload.reviewed_by = 'Autonomous Auto-Approve AI (Offline Mode)';
            console.log(`  ⚡ Auto-Approved & Published Live to Website: "${cleanEnglishHeadline.slice(0, 60)}..." (Article ID: ${liveArticle.id})`);
          }
        } catch (autoErr) {
          console.warn('  Auto-publish execution warning:', autoErr?.message);
        }
      }

      const { data: inserted, error: insErr } = await sb
        .from('ai_drafts')
        .insert(insertPayload)
        .select('id')
        .single();

      if (insErr) {
        console.error(`  Failed to insert draft into ai_drafts:`, insErr.message);
      } else {
        console.log(`  ✓ Successfully stored Pending Draft [${inserted.id}]: "${title.slice(0, 60)}..."`);
        made++;
        recentKnownTitles.push(title);
        if (parsedAi.headline) recentKnownTitles.push(parsedAi.headline);
        // Rapid execution cadence
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  console.log(`\n========================================`);
  console.log(`Cycle Finished: Generated ${made} new pending AI drafts.`);
  console.log(`========================================\n`);

  // Record cloud scan execution in site_settings so Admin dashboard immediately reflects autonomous background activity
  try {
    const { data: currentSettings } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    const now = new Date();
    const nextScanAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    await sb.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...(currentSettings?.value || {}),
        last_scan_at: now.toISOString(),
        next_scan_at: nextScanAt,
        last_scan_source: 'GitHub Actions Cloud Runner ($0 Autonomous Intelligence)',
        last_generated_count: made,
      },
      updated_at: now.toISOString(),
    });
    console.log('✓ Successfully synchronized newsroom_auto_pilot telemetry to Supabase site_settings.');
  } catch (settingsErr) {
    console.warn('[NewsIntel] Could not update site_settings:', settingsErr?.message);
  }

  return { made };
}

// Direct CLI invocation
if (process.argv[1] && process.argv[1].endsWith('news-intel.mjs')) {
  runNewsIntel()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal execution error:', err);
      process.exit(1);
    });
}
