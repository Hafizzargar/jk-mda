import type { AiHistoryEntry } from './ai-history-logger';

export type AiHistoryExportFormat = 'json' | 'csv' | 'tsv' | 'txt' | 'md' | 'html' | 'doc' | 'xml';

function toEntryList(input: AiHistoryEntry | AiHistoryEntry[]): AiHistoryEntry[] {
  return Array.isArray(input) ? input : [input];
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportAiHistoryAsJson(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2,
  );
}

export function exportAiHistoryAsCsv(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const headers = [
    'ID',
    'Time (IST)',
    'Time (UTC)',
    'Outcome',
    'Trigger Source',
    'Event Type',
    'Summary',
    'Headline',
    'Original Headline',
    'Excerpt',
    'Highlights',
    'Body Preview',
    'Source Name',
    'Source URL',
    'Category',
    'District',
    'Editorial Priority',
    'Priority Score',
    'AI Model',
    'Duration (ms)',
    'Article ID',
    'Draft ID',
    'Error',
    'Failures',
    'Counts',
    'Actor',
    'Extra Details',
  ];

  const rows = entries.map((e) =>
    [
      e.id,
      e.istTime,
      e.createdAt,
      e.outcome,
      e.triggerSource,
      e.eventType,
      e.summary,
      e.headline,
      e.originalHeadline,
      e.excerpt,
      e.highlights.join(' | '),
      e.bodyPreview,
      e.sourceName,
      e.sourceUrl,
      e.category,
      e.district,
      e.editorialPriority,
      e.priorityScore ?? '',
      e.model,
      e.durationMs ?? '',
      e.articleId ?? '',
      e.draftId ?? '',
      e.error,
      e.failures.join(' | '),
      JSON.stringify(e.counts),
      e.actorLabel,
      JSON.stringify(e.rawDetails),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  // UTF-8 BOM ensures Excel opens Unicode cleanly
  return `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
}

export function exportAiHistoryAsTxt(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const header = [
    'KJCPL AI NEWSROOM HISTORY REPORT',
    `Exported At: ${new Date().toISOString()}`,
    `Total Records: ${entries.length}`,
    '='.repeat(72),
  ].join('\n');

  const sections = entries.map((e, idx) => {
    const lines = [
      `[${idx + 1}] RECORD #${e.id} | ${e.istTime} (${e.createdAt})`,
      `Trigger       : ${e.triggerSource} (${e.actorLabel})`,
      `Outcome       : ${e.outcome.toUpperCase()} (${e.auditResult})`,
      `Event         : ${e.action}`,
      `Summary       : ${e.summary}`,
      e.headline ? `Headline      : ${e.headline}` : '',
      e.originalHeadline && e.originalHeadline !== e.headline ? `Orig Headline : ${e.originalHeadline}` : '',
      e.sourceName || e.sourceUrl ? `Source        : ${e.sourceName || 'N/A'}${e.sourceUrl ? ` (${e.sourceUrl})` : ''}` : '',
      e.category || e.district ? `Desk / Geo    : ${e.category || 'N/A'} | ${e.district || 'N/A'}` : '',
      e.editorialPriority || e.priorityScore !== null
        ? `Priority      : ${e.editorialPriority || 'N/A'}${e.priorityScore !== null ? ` (Score: ${e.priorityScore})` : ''}`
        : '',
      e.model || e.durationMs !== null
        ? `AI Execution  : Model=${e.model || 'N/A'} | Latency=${e.durationMs !== null ? `${e.durationMs}ms` : 'N/A'}`
        : '',
      e.articleId || e.draftId
        ? `References    : ${e.articleId ? `Article=${e.articleId} ` : ''}${e.draftId ? `Draft=${e.draftId}` : ''}`
        : '',
      e.excerpt ? `Excerpt       : ${e.excerpt}` : '',
      e.highlights.length > 0 ? `Highlights    :\n  - ${e.highlights.join('\n  - ')}` : '',
      e.bodyPreview ? `Body Preview  : ${e.bodyPreview}` : '',
      e.error ? `ERROR         : ${e.error}` : '',
      e.failures.length > 0 ? `Failures      :\n  * ${e.failures.join('\n  * ')}` : '',
      Object.keys(e.counts).length > 0 ? `Counts        : ${JSON.stringify(e.counts)}` : '',
      Object.keys(e.rawDetails).length > 0 ? `Raw Details   : ${JSON.stringify(e.rawDetails)}` : '',
      '-'.repeat(72),
    ].filter(Boolean);
    return lines.join('\n');
  });

  return `${header}\n\n${sections.join('\n\n')}\n`;
}

export function exportAiHistoryAsMarkdown(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const title = entries.length === 1 ? `# AI Newsroom Event #${entries[0].id}` : '# AI Newsroom History Report';
  const meta = `> Exported: \`${new Date().toISOString()}\` | Records: **${entries.length}**\n`;

  const blocks = entries.map((e) => {
    const parts = [
      `## #${e.id} — ${e.headline || e.summary}`,
      `- **Time (IST):** ${e.istTime} (\`${e.createdAt}\`)`,
      `- **Outcome:** \`${e.outcome}\` (${e.auditResult})`,
      `- **Trigger / Actor:** \`${e.triggerSource}\` — ${e.actorLabel}`,
      `- **Summary:** ${e.summary}`,
      e.sourceName || e.sourceUrl ? `- **Source:** ${e.sourceName || 'N/A'} ${e.sourceUrl ? `([link](${e.sourceUrl}))` : ''}` : '',
      e.category || e.district ? `- **Category / District:** ${e.category || 'N/A'} / ${e.district || 'N/A'}` : '',
      e.editorialPriority || e.priorityScore !== null
        ? `- **Priority:** ${e.editorialPriority || 'N/A'} ${e.priorityScore !== null ? `(Score ${e.priorityScore})` : ''}`
        : '',
      e.model || e.durationMs !== null
        ? `- **AI Model & Latency:** \`${e.model || 'N/A'}\` (${e.durationMs !== null ? `${e.durationMs} ms` : 'N/A'})`
        : '',
      e.articleId ? `- **Article ID:** \`${e.articleId}\`` : '',
      e.draftId ? `- **Draft ID:** \`${e.draftId}\`` : '',
      e.excerpt ? `\n**Excerpt:**\n> ${e.excerpt}` : '',
      e.highlights.length > 0 ? `\n**Highlights:**\n${e.highlights.map((h) => `- ${h}`).join('\n')}` : '',
      e.bodyPreview ? `\n**Body Preview:**\n\n${e.bodyPreview}` : '',
      e.error ? `\n**Error:**\n\`\`\`\n${e.error}\n\`\`\`` : '',
      e.failures.length > 0 ? `\n**Failure Notes:**\n${e.failures.map((f) => `- ${f}`).join('\n')}` : '',
      Object.keys(e.counts).length > 0 ? `\n**Metrics / Counts:** \`${JSON.stringify(e.counts)}\`` : '',
      Object.keys(e.rawDetails).length > 0
        ? `\n**Raw Details:**\n\`\`\`json\n${JSON.stringify(e.rawDetails, null, 2)}\n\`\`\``
        : '',
      '\n---',
    ].filter(Boolean);
    return parts.join('\n');
  });

  return `${title}\n\n${meta}\n${blocks.join('\n\n')}\n`;
}

export function exportAiHistoryAsHtml(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const title =
    entries.length === 1
      ? `AI Newsroom Event #${entries[0].id} — ${entries[0].headline || entries[0].summary}`
      : `AI Newsroom History Report (${entries.length} records)`;

  const cards = entries
    .map((e) => {
      const badgeColor =
        e.outcome === 'failed'
          ? '#ef4444'
          : e.outcome.startsWith('skipped') || e.outcome === 'quota_reached' || e.outcome === 'source_insufficient'
            ? '#f59e0b'
            : '#10b981';
      return `<article class="card">
  <div class="card-head">
    <div>
      <span class="badge" style="background:${badgeColor}20;color:${badgeColor};border:1px solid ${badgeColor}50">${escapeHtml(e.outcome.toUpperCase())}</span>
      <span class="meta">#${escapeHtml(e.id)} · ${escapeHtml(e.istTime)} · ${escapeHtml(e.triggerSource)}</span>
    </div>
    ${e.model ? `<span class="meta">Model: ${escapeHtml(e.model)}${e.durationMs !== null ? ` · ${e.durationMs}ms` : ''}</span>` : ''}
  </div>
  <h2>${escapeHtml(e.headline || e.summary)}</h2>
  <p class="summary">${escapeHtml(e.summary)}</p>
  <div class="grid">
    <div><strong>Source:</strong> ${escapeHtml(e.sourceName || 'N/A')}${e.sourceUrl ? ` — <a href="${escapeHtml(e.sourceUrl)}">${escapeHtml(e.sourceUrl)}</a>` : ''}</div>
    <div><strong>Category / District:</strong> ${escapeHtml(e.category || 'N/A')} / ${escapeHtml(e.district || 'N/A')}</div>
    <div><strong>Priority:</strong> ${escapeHtml(e.editorialPriority || 'N/A')}${e.priorityScore !== null ? ` (${e.priorityScore})` : ''}</div>
    <div><strong>Actor:</strong> ${escapeHtml(e.actorLabel)}</div>
    <div><strong>Article ID:</strong> ${escapeHtml(e.articleId || '—')}</div>
    <div><strong>Draft ID:</strong> ${escapeHtml(e.draftId || '—')}</div>
  </div>
  ${e.excerpt ? `<div class="box"><strong>Excerpt:</strong><p>${escapeHtml(e.excerpt)}</p></div>` : ''}
  ${e.highlights.length > 0 ? `<div class="box"><strong>Highlights:</strong><ul>${e.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul></div>` : ''}
  ${e.bodyPreview ? `<div class="box"><strong>Body Preview:</strong><p>${escapeHtml(e.bodyPreview)}</p></div>` : ''}
  ${e.error || e.failures.length > 0 ? `<div class="box error"><strong>Failures / Errors:</strong>${e.error ? `<p>${escapeHtml(e.error)}</p>` : ''}${e.failures.length > 0 ? `<ul>${e.failures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : ''}</div>` : ''}
  <details><summary>Raw Details JSON</summary><pre>${escapeHtml(JSON.stringify({ counts: e.counts, rawDetails: e.rawDetails }, null, 2))}</pre></details>
</article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #0b1120; color: #e2e8f0; margin: 0; padding: 24px; line-height: 1.5; }
  header { max-width: 1000px; margin: 0 auto 24px; border-bottom: 1px solid #1e293b; padding-bottom: 16px; }
  h1 { margin: 0 0 6px; font-size: 22px; color: #f8fafc; }
  .sub { color: #94a3b8; font-size: 13px; }
  main { max-width: 1000px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 18px; }
  .card-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  .badge { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; margin-right: 8px; }
  .meta { font-size: 12px; color: #94a3b8; }
  h2 { margin: 4px 0 8px; font-size: 17px; color: #ffffff; }
  .summary { margin: 0 0 12px; color: #cbd5e1; font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; font-size: 12px; color: #cbd5e1; margin-bottom: 10px; }
  .box { background: #1e293b60; border: 1px solid #334155; border-radius: 8px; padding: 10px 12px; margin-top: 8px; font-size: 13px; }
  .box.error { background: #7f1d1d30; border-color: #ef444460; color: #fecaca; }
  pre { background: #020617; padding: 10px; border-radius: 6px; overflow-x: auto; font-size: 12px; }
  a { color: #38bdf8; }
  @media print { body { background: #fff; color: #000; } .card { background: #fff; border-color: #cbd5e1; page-break-inside: avoid; } h1, h2 { color: #000; } .summary, .grid, .meta { color: #334155; } }
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(title)}</h1>
  <div class="sub">Exported at ${escapeHtml(new Date().toISOString())} · Print to PDF via browser (Ctrl+P / Cmd+P)</div>
</header>
<main>${cards}</main>
</body>
</html>`;
}

export function exportAiHistoryAsTsv(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const headers = [
    'ID',
    'Time (IST)',
    'Time (UTC)',
    'Outcome',
    'Trigger Source',
    'Event Type',
    'Summary',
    'Headline',
    'Source Name',
    'Source URL',
    'Category',
    'District',
    'AI Model',
    'Duration (ms)',
    'Article ID',
    'Draft ID',
    'Error',
    'Highlights',
  ];
  const sanitizeTsv = (v: unknown) =>
    String(v ?? '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim();

  const rows = entries.map((e) =>
    [
      e.id,
      e.istTime,
      e.createdAt,
      e.outcome,
      e.triggerSource,
      e.eventType,
      e.summary,
      e.headline,
      e.sourceName,
      e.sourceUrl,
      e.category,
      e.district,
      e.model,
      e.durationMs ?? '',
      e.articleId ?? '',
      e.draftId ?? '',
      e.error,
      e.highlights.join(' | '),
    ]
      .map(sanitizeTsv)
      .join('\t'),
  );
  return `\uFEFF${[headers.join('\t'), ...rows].join('\n')}\n`;
}

export function exportAiHistoryAsXml(input: AiHistoryEntry | AiHistoryEntry[]): string {
  const entries = toEntryList(input);
  const itemsXml = entries
    .map(
      (e) => `  <event id="${escapeHtml(e.id)}">
    <createdAt>${escapeHtml(e.createdAt)}</createdAt>
    <istTime>${escapeHtml(e.istTime)}</istTime>
    <outcome>${escapeHtml(e.outcome)}</outcome>
    <auditResult>${escapeHtml(e.auditResult)}</auditResult>
    <triggerSource>${escapeHtml(e.triggerSource)}</triggerSource>
    <action>${escapeHtml(e.action)}</action>
    <summary>${escapeHtml(e.summary)}</summary>
    <headline>${escapeHtml(e.headline)}</headline>
    <originalHeadline>${escapeHtml(e.originalHeadline)}</originalHeadline>
    <excerpt>${escapeHtml(e.excerpt)}</excerpt>
    <sourceName>${escapeHtml(e.sourceName)}</sourceName>
    <sourceUrl>${escapeHtml(e.sourceUrl)}</sourceUrl>
    <category>${escapeHtml(e.category)}</category>
    <district>${escapeHtml(e.district)}</district>
    <model>${escapeHtml(e.model)}</model>
    <durationMs>${e.durationMs ?? ''}</durationMs>
    <articleId>${escapeHtml(e.articleId || '')}</articleId>
    <draftId>${escapeHtml(e.draftId || '')}</draftId>
    <error>${escapeHtml(e.error)}</error>
    <highlights>
${e.highlights.map((h) => `      <highlight>${escapeHtml(h)}</highlight>`).join('\n')}
    </highlights>
    <failures>
${e.failures.map((f) => `      <failure>${escapeHtml(f)}</failure>`).join('\n')}
    </failures>
  </event>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<aiNewsroomHistory exportedAt="${escapeHtml(new Date().toISOString())}" count="${entries.length}">\n${itemsXml}\n</aiNewsroomHistory>\n`;
}

export function buildAiHistoryExport(
  input: AiHistoryEntry | AiHistoryEntry[],
  format: AiHistoryExportFormat,
  filenamePrefix = 'kjcpl-ai-newsroom-history',
): { content: string; mimeType: string; extension: string; filename: string } {
  const safePrefix = filenamePrefix.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
  const stamp = new Date().toISOString().slice(0, 10);

  switch (format) {
    case 'json':
      return {
        content: exportAiHistoryAsJson(input),
        mimeType: 'application/json;charset=utf-8',
        extension: 'json',
        filename: `${safePrefix}-${stamp}.json`,
      };
    case 'csv':
      return {
        content: exportAiHistoryAsCsv(input),
        mimeType: 'text/csv;charset=utf-8',
        extension: 'csv',
        filename: `${safePrefix}-${stamp}.csv`,
      };
    case 'tsv':
      return {
        content: exportAiHistoryAsTsv(input),
        mimeType: 'text/tab-separated-values;charset=utf-8',
        extension: 'tsv',
        filename: `${safePrefix}-${stamp}.tsv`,
      };
    case 'txt':
      return {
        content: exportAiHistoryAsTxt(input),
        mimeType: 'text/plain;charset=utf-8',
        extension: 'txt',
        filename: `${safePrefix}-${stamp}.txt`,
      };
    case 'md':
      return {
        content: exportAiHistoryAsMarkdown(input),
        mimeType: 'text/markdown;charset=utf-8',
        extension: 'md',
        filename: `${safePrefix}-${stamp}.md`,
      };
    case 'html':
      return {
        content: exportAiHistoryAsHtml(input),
        mimeType: 'text/html;charset=utf-8',
        extension: 'html',
        filename: `${safePrefix}-${stamp}.html`,
      };
    case 'doc':
      return {
        content: exportAiHistoryAsHtml(input),
        mimeType: 'application/msword;charset=utf-8',
        extension: 'doc',
        filename: `${safePrefix}-${stamp}.doc`,
      };
    case 'xml':
      return {
        content: exportAiHistoryAsXml(input),
        mimeType: 'application/xml;charset=utf-8',
        extension: 'xml',
        filename: `${safePrefix}-${stamp}.xml`,
      };
  }
}
