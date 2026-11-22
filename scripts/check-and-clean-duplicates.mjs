import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

let envText = fs.readFileSync('apps/admin/.env.local', 'utf8');
let env = {};
envText.split('\n').forEach(l => {
  const line = l.trim();
  if (!line || line.startsWith('#')) return;
  const idx = line.indexOf('=');
  if (idx > 0) env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
});

const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
console.log('Connecting to Supabase at:', url);
const sb = createClient(url, key);

const STOPWORDS = new Set(['a','about','above','after','again','against','all','am','an','and','any','are','as','at','be','because','been','before','being','below','between','both','but','by','cannot','could','did','do','does','doing','down','during','each','few','for','from','further','had','has','have','having','he','her','here','hers','herself','him','himself','his','how','i','if','in','into','is','it','its','itself','me','more','most','my','myself','no','nor','not','of','off','on','once','only','or','other','ought','our','ours','ourselves','out','over','own','same','she','should','so','some','such','than','that','the','their','theirs','them','themselves','then','there','these','they','this','those','through','to','too','under','until','up','very','was','we','were','what','when','where','which','while','who','whom','why','with','would','you','your','yours','yourself','yourselves','says','said','amid','report','reports','herald']);

export function getTokens(str) {
  return (str || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOPWORDS.has(w));
}

export function areTitlesDuplicate(titleA, titleB) {
  const tokensA = new Set(getTokens(titleA));
  const tokensB = new Set(getTokens(titleB));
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

async function run() {
  const { data: drafts, error: dErr } = await sb.from('ai_drafts').select('id, source_title, source_name, status, created_at').order('created_at', { ascending: false });
  const { data: articles, error: aErr } = await sb.from('articles').select('id, title, published_at').order('published_at', { ascending: false }).limit(50);

  if (dErr) console.error('Drafts fetch error:', dErr);
  if (aErr) console.error('Articles fetch error:', aErr);

  console.log(`Checking ${drafts?.length || 0} drafts against ${articles?.length || 0} published articles...`);

  const duplicatesToDelete = [];

  for (const draft of drafts || []) {
    if (draft.status !== 'pending') continue;

    // Check against published articles
    const dupArticle = (articles || []).find(art => areTitlesDuplicate(draft.source_title, art.title));
    if (dupArticle) {
      console.log(`[DUP OF PUBLISHED] "${draft.source_title}" matches article "${dupArticle.title}"`);
      duplicatesToDelete.push(draft.id);
      continue;
    }

    // Check against other drafts in queue
    const otherDraft = (drafts || []).find(d => d.id !== draft.id && !duplicatesToDelete.includes(d.id) && areTitlesDuplicate(draft.source_title, d.source_title));
    if (otherDraft) {
      console.log(`[DUP OF OTHER DRAFT] "${draft.source_title}" matches draft "${otherDraft.source_title}"`);
      // keep the earlier one or the one with more details
      if (new Date(draft.created_at) > new Date(otherDraft.created_at)) {
        duplicatesToDelete.push(draft.id);
      }
    }
  }

  console.log(`Found ${duplicatesToDelete.length} duplicates to remove from pending queue.`);
  if (duplicatesToDelete.length > 0) {
    const { error: delErr } = await sb.from('ai_drafts').delete().in('id', duplicatesToDelete);
    if (delErr) {
      console.error('Delete error:', delErr);
    } else {
      console.log('Successfully removed duplicate pending drafts from database!');
    }
  }
}

run();
