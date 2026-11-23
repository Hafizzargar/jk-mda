import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

let envText = fs.readFileSync('apps/admin/.env.local', 'utf8');
let env = {};
envText.split('\n').forEach((l) => {
  const line = l.trim();
  if (!line || line.startsWith('#')) return;
  const idx = line.indexOf('=');
  if (idx > 0) env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
});

const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Missing Supabase credentials');
  process.exit(1);
}

const sb = createClient(url, key);

function stripEditorialFooters(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    // Strip trailing footer blocks with --- and Reported & Filed by
    .replace(/\s*---\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*Reported & Filed by:\*\*[\s\S]*$/gi, '')
    .replace(/\s*---\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*रिपोर्टिंग[\s\S]*$/gi, '')
    .replace(/\s*---\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*\*رپورٹنگ[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*?Verified against official administrative bulletins[\s\S]*$/gi, '')
    .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
    .replace(/\s*>\s*Source:\s*Daily\s*Excelsior[^\n]*/gi, '')
    .replace(/\n\s*---\s*$/g, '')
    .trim();
}

async function cleanSourceFromArticles() {
  const { data: arts, error } = await sb
    .from('articles')
    .select('id, title, content');

  if (error) {
    console.error('Error fetching articles:', error);
    return;
  }

  console.log(`Scanning ${arts?.length || 0} articles for editorial footer blocks...`);

  let updatedCount = 0;
  for (const art of arts || []) {
    const cleaned = stripEditorialFooters(art.content);
    if (cleaned !== (art.content || '').trim()) {
      const { error: updErr } = await sb
        .from('articles')
        .update({ content: cleaned })
        .eq('id', art.id);

      if (updErr) {
        console.error(`Failed to update article ${art.id}:`, updErr.message);
      } else {
        console.log(`✓ Stripped footer from: "${art.title}" (${art.id})`);
        updatedCount++;
      }
    }
  }

  // Also clean article_versions
  const { data: versions } = await sb
    .from('article_versions')
    .select('id, content');

  console.log(`Scanning ${versions?.length || 0} article_versions...`);
  let vCount = 0;
  for (const v of versions || []) {
    const cleaned = stripEditorialFooters(v.content);
    if (cleaned !== (v.content || '').trim()) {
      await sb.from('article_versions').update({ content: cleaned }).eq('id', v.id);
      vCount++;
    }
  }

  // Also clean article_translations
  const { data: trans } = await sb
    .from('article_translations')
    .select('id, content');

  console.log(`Scanning ${trans?.length || 0} article_translations...`);
  let tCount = 0;
  for (const t of trans || []) {
    const cleaned = stripEditorialFooters(t.content);
    if (cleaned !== (t.content || '').trim()) {
      await sb.from('article_translations').update({ content: cleaned }).eq('id', t.id);
      tCount++;
    }
  }

  // Also clean ai_drafts summary if it contains footer
  const { data: drafts } = await sb
    .from('ai_drafts')
    .select('id, summary, summary_hi, summary_ur');

  console.log(`Scanning ${drafts?.length || 0} ai_drafts...`);
  let dCount = 0;
  for (const d of drafts || []) {
    const clEn = stripEditorialFooters(d.summary);
    const clHi = stripEditorialFooters(d.summary_hi);
    const clUr = stripEditorialFooters(d.summary_ur);

    if (clEn !== (d.summary || '').trim() || clHi !== (d.summary_hi || '').trim() || clUr !== (d.summary_ur || '').trim()) {
      await sb.from('ai_drafts').update({
        summary: clEn,
        summary_hi: clHi,
        summary_ur: clUr,
      }).eq('id', d.id);
      dCount++;
    }
  }

  // Also nullify source_url and source_name from articles so external links are never shown
  const { data: artsWithSource } = await sb
    .from('articles')
    .select('id, title, source_name, source_url')
    .or('source_url.not.is.null,source_name.not.is.null');

  console.log(`Scanning ${artsWithSource?.length || 0} articles with external source metadata...`);
  let sCount = 0;
  for (const a of artsWithSource || []) {
    await sb
      .from('articles')
      .update({ source_name: null, source_url: null })
      .eq('id', a.id);
    sCount++;
  }

  console.log(`\nSuccessfully cleaned:`);
  console.log(`  Articles (footers): ${updatedCount}`);
  console.log(`  Articles (external sources nullified): ${sCount}`);
  console.log(`  Versions: ${vCount}`);
  console.log(`  Translations: ${tCount}`);
  console.log(`  AI Drafts: ${dCount}`);
}

cleanSourceFromArticles().catch(console.error);
