#!/usr/bin/env node
/**
 * KJCPL Gemini AI Draft Processor & Facebook Deduplication Script
 *
 * 1. Checks all pending AI drafts against KJCPL's official Facebook posts and published articles.
 * 2. If a news story has already been posted to Facebook or the website, marks it as duplicate and skips it.
 * 3. Uses Gemini AI to rewrite the title and description/summary so that ZERO competitor newspaper names,
 *    wire services, or external source mentions (Greater Kashmir, Daily Excelsior, The Tribune, BBC, PTI, ANI, etc.)
 *    ever leak into the story.
 * 4. Ensures source_name is replaced with KJCPL in-house bureau attributions (KJCPL Ground Bureau, KJCPL Regional Desk, etc.).
 * 5. Sends the clean, sanitized story to the `articles` table as a Draft (status: 'draft') with zero external references.
 */

import fs from 'fs';
import path from 'path';
import Parser from 'rss-parser';
import { createClient } from '@supabase/supabase-js';

// Load environment variables from apps/admin/.env.local or process.env
function loadEnv() {
  const envPaths = [
    path.resolve(process.cwd(), 'apps/admin/.env.local'),
    path.resolve(process.cwd(), 'apps/admin/.env'),
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
  ];

  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      content.split('\n').forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      });
    }
  }
}

loadEnv();

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseKey) {
  console.error('[Error] Missing SUPABASE_SERVICE_KEY or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const sb = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Competitor media outlets to strip
const COMPETITOR_NAME_REGEX_STR = [
  'Greater\\s+Kashmir(?:\\s+Web\\s+Desk|\\s+Correspondent)?',
  'Daily\\s+Excelsior(?:\\s+Correspondent|\\s+News)?',
  'Kashmir\\s+Observer',
  'Kashmir\\s+Life',
  'Rising\\s+Kashmir',
  'The\\s+Chenab\\s+Times|Chenab\\s+Times',
  'Cross\\s+Town\\s+News|CTN',
  'The\\s+Tribune|Tribune\\s+News\\s+Service|TNS',
  'Times\\s+of\\s+India|TOI',
  'Hindustan\\s+Times|HT',
  'The\\s+Hindu',
  'Indian\\s+Express',
  'NDTV',
  'India\\s+Today',
  'News18',
  'Press\\s+Trust\\s+of\\s+India|PTI',
  'Asian\\s+News\\s+International|ANI',
  'United\\s+News\\s+of\\s+India|UNI',
  'BBC(?:\\s+World\\s+News|\\s+News)?',
  'Al\\s+Jazeera',
  'Reuters',
  'Associated\\s+Press|AP',
  'Agence\\s+France-Presse|AFP',
  'South\\s+China\\s+Morning\\s+Post|SCMP',
  'Iran\\s+International',
  'All\\s+India\\s+Radio|AIR\\s+News',
  'PIB',
].join('|');

const COMPETITOR_REGEX = new RegExp(`\\b(?:${COMPETITOR_NAME_REGEX_STR})\\b`, 'gi');

const HEADLINE_SOURCE_BADGE_REGEX = new RegExp(
  `\\s*[-|–—:]\\s*(?:${COMPETITOR_NAME_REGEX_STR})\\s*$|^\\s*(?:${COMPETITOR_NAME_REGEX_STR})\\s*[-|–—:]\\s*|\\[(?:PTI|ANI|UNI|IANS|BBC|GK|DE)\\]|\\((?:PTI|ANI|UNI|IANS|BBC|GK|DE)\\)`,
  'gi'
);

export function sanitizeHeadline(title) {
  if (!title || typeof title !== 'string') return '';
  let cleaned = title.replace(HEADLINE_SOURCE_BADGE_REGEX, '').trim();
  cleaned = cleaned.replace(COMPETITOR_REGEX, '').trim();
  cleaned = cleaned
    .replace(/\s*[-|–—:]\s*$/g, '')
    .replace(/^\s*[-|–—:]\s*/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return cleaned;
}

export function stripExternalSources(text) {
  if (!text || typeof text !== 'string') return '';

  let cleaned = text
    .replace(/\s*---\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi, '')
    .replace(/\s*---\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi, '')
    .replace(/\s*---\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*?Verified against official administrative bulletins[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
    .replace(/\s*>\s*Source:\s*[^\n]+/gi, '')
    .replace(/\n\s*---\s*$/g, '')
    .replace(/\s*\((?:with\s+inputs\s+from|inputs\s+from|source:|source\s+credit:)[^)]+\)/gi, '');

  cleaned = cleaned.replace(
    new RegExp(`\\b(?:according\\s+to|as\\s+reported\\s+by|in\\s+a\\s+report\\s+by|reported\\s+by|citing)\\s+(?:${COMPETITOR_NAME_REGEX_STR})[\\s,]*`, 'gi'),
    ''
  );

  cleaned = cleaned.replace(
    new RegExp(`\\b(?:the\\s+)?(?:${COMPETITOR_NAME_REGEX_STR})\\s+(?:reported(?:\\s+that)?|stated(?:\\s+that)?|revealed(?:\\s+that)?)\\b`, 'gi'),
    'ground reports confirm that'
  );

  cleaned = cleaned.replace(COMPETITOR_REGEX, 'ground observers');
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s*[,;–—]\s*/gm, '')
    .replace(/\s*([.?!])\s*[,;]/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  cleaned = cleaned.replace(/(^|[.?!]\s+)([a-z])/g, (_, p1, p2) => `${p1}${p2.toUpperCase()}`);
  return cleaned;
}

export function normalizeSourceName(rawSourceName, category, district) {
  const name = (rawSourceName || '').toLowerCase();
  const dist = (district || '').toLowerCase();

  if (name.includes('chenab') || dist.includes('doda') || dist.includes('kishtwar') || dist.includes('ramban')) {
    return 'KJCPL Chenab Valley Desk';
  }
  if (name.includes('excelsior') || name.includes('cross town') || dist.includes('jammu') || dist.includes('kathua') || dist.includes('udhampur')) {
    return 'KJCPL Jammu Desk';
  }
  if (name.includes('kashmir') || dist.includes('srinagar') || dist.includes('anantnag') || dist.includes('baramulla')) {
    return 'KJCPL Kashmir Desk';
  }
  if (name.includes('al jazeera') || name.includes('bbc') || name.includes('china') || name.includes('iran') || name.includes('scmp') || name.includes('world')) {
    return 'KJCPL Global Desk';
  }
  if (name.includes('pib') || name.includes('dd news') || name.includes('air') || name.includes('hindu') || name.includes('national')) {
    return 'KJCPL National Wire';
  }
  return 'KJCPL Ground Bureau';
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

export function extractTitleTokens(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export function areNewsTitlesDuplicate(titleA, titleB) {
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

// Fetch KJCPL Facebook posts from Google News index for Facebook page
export async function fetchKJCPLFacebookPosts() {
  const parser = new Parser({
    timeout: 8000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) KJCPL-FacebookSync/1.0',
      Accept: 'application/rss+xml, application/xml, text/xml; q=0.9, */*; q=0.8',
    },
  });

  const fbFeeds = [
    'https://news.google.com/rss/search?q=(site:facebook.com/kjcplnews+OR+site:facebook.com/kjinnews)&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=%22kjcplnews%22+OR+%22kjinnews%22&hl=en-IN&gl=IN&ceid=IN:en',
  ];

  const posts = [];
  for (const url of fbFeeds) {
    try {
      const parsed = await parser.parseURL(url);
      for (const item of parsed.items || []) {
        if (item.title) {
          const clean = item.title.replace(/\s*-\s*Facebook$/i, '').trim();
          if (clean) posts.push(clean);
        }
      }
    } catch {
      // Gracefully continue
    }
  }

  return posts;
}

// Query Gemini AI with Key Cascade
async function queryGemini(prompt) {
  const keys = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    process.env.GEMINI_API_KEY_2,
  ]
    .filter(Boolean)
    .flatMap((k) => k.split(','))
    .map((k) => k.trim())
    .filter(Boolean);

  const models = ['gemini-2.0-flash', 'gemini-1.5-flash'];

  for (const model of models) {
    for (const key of keys) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.15,
                maxOutputTokens: 8192,
              },
            }),
            signal: AbortSignal.timeout(25000),
          }
        );

        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return text.replace(/```json|```/g, '').trim();
          }
        }
      } catch {
        // Try next key/model
      }
    }
  }
  return null;
}

export function generateSlug(title) {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 9);
  const base = words.join('-') || 'dispatch';
  return `${base}-${Date.now().toString(36).slice(-4)}`;
}

export async function processPendingDraftsWithGemini(options = {}) {
  const limit = options.limit || 25;
  const sendToDraft = options.sendToDraft !== false; // default true

  console.log(`\n======================================================`);
  console.log(`🚀 KJCPL Gemini AI Newsroom & Facebook Deduplication`);
  console.log(`   Supabase: ${supabaseUrl}`);
  console.log(`   Target: Clean pending ai_drafts -> Send to draft articles`);
  console.log(`======================================================\n`);

  // 1. Fetch recent Facebook posts
  console.log('📡 Step 1: Checking KJCPL Facebook page (@kjcplnews / @kjinnews)...');
  const fbPosts = await fetchKJCPLFacebookPosts();
  console.log(`   Found ${fbPosts.length} recent posts from KJCPL Facebook page.`);

  // 2. Fetch recent published articles from website
  console.log('📡 Step 2: Fetching existing published website articles for deduplication...');
  const { data: existingArticles } = await sb
    .from('articles')
    .select('id, title, excerpt')
    .order('created_at', { ascending: false })
    .limit(150);

  const existingTitles = [
    ...fbPosts,
    ...(existingArticles || []).map((a) => a.title).filter(Boolean),
  ];
  console.log(`   Total reference stories for deduplication: ${existingTitles.length}`);

  // 3. Fetch pending AI drafts
  console.log(`📡 Step 3: Fetching pending AI drafts (limit: ${limit})...`);
  const { data: pendingDrafts, error: draftsErr } = await sb
    .from('ai_drafts')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (draftsErr) {
    console.error('Failed to fetch pending drafts:', draftsErr.message);
    return;
  }

  if (!pendingDrafts || pendingDrafts.length === 0) {
    console.log('✓ No pending AI drafts found in queue. All caught up!');
    return;
  }

  console.log(`   Found ${pendingDrafts.length} pending drafts to process.\n`);

  let duplicateCount = 0;
  let processedCount = 0;

  for (const draft of pendingDrafts) {
    const rawTitle = draft.source_title || '';
    const rawSummary = draft.summary || '';
    console.log(`------------------------------------------------------`);
    console.log(`Draft [${draft.id}]`);
    console.log(`Incoming Title: "${rawTitle}"`);

    // A. Check for duplicate against our Facebook posts & website articles
    const matchedDuplicate = existingTitles.find((known) =>
      areNewsTitlesDuplicate(rawTitle, known)
    );

    if (matchedDuplicate) {
      console.log(`⚠️  DUPLICATE DETECTED! Story already covered on KJCPL Facebook or Website:`);
      console.log(`   Matched: "${matchedDuplicate}"`);
      console.log(`   Action: Rejecting draft so it will not show again.`);

      await sb
        .from('ai_drafts')
        .update({
          status: 'rejected',
          reviewed_by: 'Gemini AI Facebook Deduplication Guard',
        })
        .eq('id', draft.id);

      duplicateCount++;
      continue;
    }

    // B. Rewrite with Gemini to purge competitor source names
    const prompt = `You are a senior investigative editor for KJCPL Newsroom (Jammu & Kashmir).
Your task is to take the factual information below and write an authoritative, original news report for KJCPL.

ABSOLUTE COPYRIGHT & BRAND PROTECTION RULES:
1. ZERO COMPETITOR NAMES: NEVER mention any external newspaper, wire agency, or media outlet name (e.g. Greater Kashmir, Daily Excelsior, The Tribune, Times of India, BBC, PTI, ANI, UNI, etc.) in the title or summary.
2. NO EXTERNAL ATTRIBUTION: Never say "According to Greater Kashmir" or "Daily Excelsior reported" or "(PTI)". Attribute facts exclusively to primary administrative authorities, police statements, official orders, or "KJCPL Ground Bureau".
3. HIGH-IMPACT HEADLINE: Write an original, magnetic, active news headline (max 150 chars).
4. ENGAGING SUMMARY: Write a captivating, 3-to-4 paragraph news report (180-280 words) separated by double newlines, starting with an ALL-CAPS local dateline (e.g. SRINAGAR —, JAMMU —, DODA —, KISHTWAR —, NEW DELHI —, GLOBAL DESK —).

Return valid JSON with:
{
  "headline": "Clean original headline with zero competitor names",
  "summary": "Clean 3-4 paragraph report with dateline and zero competitor names",
  "category": "Politics | Economy | Local News | Environment | Culture",
  "district": "srinagar | jammu | doda | kishtwar | etc. or null"
}

Draft Title: ${rawTitle}
Draft Summary: ${rawSummary}`;

    let parsed = null;
    const aiResponse = await queryGemini(prompt);
    if (aiResponse) {
      try {
        parsed = JSON.parse(aiResponse);
      } catch {
        parsed = null;
      }
    }

    // Multi-layer regex sanitizer failsafe
    const cleanHeadline = sanitizeHeadline(parsed?.headline || rawTitle);
    const cleanSummary = stripExternalSources(parsed?.summary || rawSummary);
    const normalizedSource = normalizeSourceName(draft.source_name, parsed?.category || draft.category, parsed?.district || draft.district);

    console.log(`✨ Sanitized Headline: "${cleanHeadline}"`);
    console.log(`   Bureau Attribution: "${normalizedSource}"`);

    // Update ai_drafts with completely sanitized content
    await sb
      .from('ai_drafts')
      .update({
        source_title: cleanHeadline,
        summary: cleanSummary,
        source_name: normalizedSource,
        category: parsed?.category || draft.category || 'Local News',
        district: parsed?.district ? String(parsed.district).toLowerCase() : draft.district,
      })
      .eq('id', draft.id);

    // C. Send to Draft in `articles` table if enabled
    if (sendToDraft) {
      const slug = generateSlug(cleanHeadline);
      const categoryName = parsed?.category || draft.category || 'Local News';
      const districtName = parsed?.district ? String(parsed.district).toLowerCase() : (draft.district ? String(draft.district).toLowerCase() : null);

      const { data: newArticle, error: artErr } = await sb
        .from('articles')
        .insert({
          title: cleanHeadline.slice(0, 250),
          slug,
          excerpt: cleanSummary.slice(0, 400),
          content: cleanSummary,
          category: categoryName,
          district: districtName,
          status: 'draft',
          author_display_name: 'KJCPL Ground Bureau',
          source_name: null, // Zero competitor source in articles!
          source_url: null,
        })
        .select('id')
        .single();

      if (artErr) {
        console.warn(`   ⚠️ Could not insert article draft: ${artErr.message}`);
      } else {
        console.log(`   ✓ Sent to Articles Draft [ID: ${newArticle.id}]`);

        // Mark ai_draft as approved so it moves out of pending
        await sb
          .from('ai_drafts')
          .update({
            status: 'approved',
            reviewed_by: 'Gemini AI Editorial Desk',
          })
          .eq('id', draft.id);

        existingTitles.push(cleanHeadline);
        processedCount++;
      }
    }

    // Rate-limit grace between API calls
    await new Promise((r) => setTimeout(r, 1000));
  }

  console.log(`\n======================================================`);
  console.log(`🏁 Finished Cycle:`);
  console.log(`   Processed & Sent to Drafts: ${processedCount}`);
  console.log(`   Duplicates Skipped: ${duplicateCount}`);
  console.log(`======================================================\n`);
}

// Direct CLI execution
if (process.argv[1] && process.argv[1].endsWith('process-ai-drafts-with-gemini.mjs')) {
  processPendingDraftsWithGemini().catch((err) => {
    console.error('Fatal error running Gemini draft processor:', err);
    process.exit(1);
  });
}
