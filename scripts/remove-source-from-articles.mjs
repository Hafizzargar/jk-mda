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

async function cleanSourceFromArticles() {
  const { data: arts, error } = await sb
    .from('articles')
    .select('id, title, content')
    .ilike('content', '%Source:%');

  if (error) {
    console.error('Error fetching articles:', error);
    return;
  }

  console.log(`Found ${arts?.length || 0} articles containing 'Source:' in content.`);
  for (const a of arts || []) {
    console.log(`- Article ID: ${a.id}, Title: ${a.title}`);
    console.log(`  Tail of content:`, JSON.stringify(a.content.slice(-200)));
  }

  let updatedCount = 0;
  for (const art of arts || []) {
    // Remove lines like:
    // > *Source: Daily Excelsior*
    // > Source: Daily Excelsior
    // \n> *Source: ...*
    // \n> Source: ...
    const newContent = art.content
      .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
      .replace(/\n\s*---\s*\n*$/g, '') // clean trailing divider if left empty
      .trim();

    if (newContent !== art.content.trim()) {
      const { error: updErr } = await sb
        .from('articles')
        .update({ content: newContent })
        .eq('id', art.id);

      if (updErr) {
        console.error(`Failed to update article ${art.id}:`, updErr.message);
      } else {
        console.log(`✓ Cleaned source line from: "${art.title}" (${art.id})`);
        updatedCount++;
      }
    }
  }

  // Also clean article_versions
  const { data: versions } = await sb
    .from('article_versions')
    .select('id, content')
    .ilike('content', '%Source:%');

  console.log(`Found ${versions?.length || 0} article_versions containing 'Source:'.`);
  for (const v of versions || []) {
    const newContent = v.content
      .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
      .replace(/\n\s*---\s*\n*$/g, '')
      .trim();

    if (newContent !== v.content.trim()) {
      await sb.from('article_versions').update({ content: newContent }).eq('id', v.id);
    }
  }

  // Also clean ai_drafts summary if it contains Source:
  const { data: drafts } = await sb
    .from('ai_drafts')
    .select('id, summary')
    .ilike('summary', '%Source:%');

  console.log(`Found ${drafts?.length || 0} ai_drafts containing 'Source:'.`);
  for (const d of drafts || []) {
    const newSummary = (d.summary || '')
      .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
      .trim();
    if (newSummary !== (d.summary || '').trim()) {
      await sb.from('ai_drafts').update({ summary: newSummary }).eq('id', d.id);
    }
  }

  // Also check any articles or drafts mentioning Excelsior
  const { data: excelsiorArts } = await sb
    .from('articles')
    .select('id, title, content')
    .or('content.ilike.%Excelsior%,content.ilike.%Daily Excelsior%');

  console.log(`Found ${excelsiorArts?.length || 0} articles mentioning Excelsior.`);
  for (const art of excelsiorArts || []) {
    const newContent = art.content
      .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
      .replace(/\s*>\s*Source:\s*Daily\s*Excelsior/gi, '')
      .replace(/\n\s*---\s*\n*$/g, '')
      .trim();

    if (newContent !== art.content.trim()) {
      await sb.from('articles').update({ content: newContent }).eq('id', art.id);
      console.log(`✓ Cleaned Excelsior source from: "${art.title}" (${art.id})`);
    }
  }

  // Also check ai_drafts
  const { data: excelsiorDrafts } = await sb
    .from('ai_drafts')
    .select('id, source_title, summary')
    .or('summary.ilike.%Excelsior%,summary.ilike.%Daily Excelsior%');

  console.log(`Found ${excelsiorDrafts?.length || 0} ai_drafts mentioning Excelsior.`);
  for (const d of excelsiorDrafts || []) {
    const newSummary = (d.summary || '')
      .replace(/\s*>\s*\*?Source:[^\n]+/gi, '')
      .replace(/\s*>\s*Source:\s*Daily\s*Excelsior/gi, '')
      .trim();

    if (newSummary !== (d.summary || '').trim()) {
      await sb.from('ai_drafts').update({ summary: newSummary }).eq('id', d.id);
      console.log(`✓ Cleaned Excelsior source from draft: "${d.source_title}" (${d.id})`);
    }
  }

  console.log(`\nSuccessfully cleaned ${updatedCount} articles!`);
}

cleanSourceFromArticles().catch(console.error);
