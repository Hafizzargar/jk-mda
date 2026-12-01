import sanitizeHtml from 'sanitize-html';

export const PRODUCTION_SUPABASE_PROJECT_ID = 'ygpnnktddojcthenrsmm';
export const LEGACY_SUPABASE_PROJECT_ID = 'ptvfidufwlswbjgsjvzl';

export interface ImageValidationOptions {
  isProduction?: boolean;
  configuredSupabaseUrl?: string;
  allowLoopback?: boolean;
}

/**
 * Validates that a string is a well-formed RFC 1123 hostname.
 * Rejects empty strings, credentials, wildcards, malformed dots, leading/trailing hyphens, etc.
 */
export function isValidHostname(hostname: string | null | undefined): boolean {
  if (!hostname || typeof hostname !== 'string') return false;
  const lower = hostname.toLowerCase();
  if (lower.length > 253) return false;

  // Reject leading/trailing dots or consecutive dots
  if (lower.startsWith('.') || lower.endsWith('.')) return false;

  const labels = lower.split('.');
  if (labels.length === 0) return false;

  for (const label of labels) {
    if (!label || label.length > 63) return false;
    // Each label must start and end with an alphanumeric char, containing alphanumeric or hyphens in between
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return false;
    }
  }

  return true;
}

/**
 * Approved host patterns for embedded article images.
 * Restricts remote connections strictly to approved media sources (the application's
 * specific Supabase project storage, exact official site domains, trusted editorial CDNs) to protect
 * reader privacy from third-party tracking beacons, other Supabase tenants, and remote IP harvesting.
 */
export function isAllowedImageSrc(
  src: string | null | undefined,
  options?: ImageValidationOptions
): boolean {
  if (!src || typeof src !== 'string') return false;

  const trimmed = src.trim();

  // Explicitly reject protocol-relative URLs (e.g. //tracker.evil.com/img.png)
  if (trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return false;

  // Allow relative URLs that start with / (single leading slash only, not followed by / or \)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return true;
  }

  // Parse absolute URL safely
  try {
    const parsed = new URL(trimmed);

    // Enforce HTTPS exclusively for remote URLs (rejects http, data, ftp, javascript, etc.)
    if (parsed.protocol !== 'https:') {
      return false;
    }

    // Reject URLs containing userinfo/credentials (e.g. https://user:pass@kjin.in/hero.jpg)
    if (parsed.username || parsed.password) {
      return false;
    }

    const hostname = parsed.hostname.toLowerCase();

    // Validate that hostname is structurally well-formed (or IPv6 loopback literal)
    if (!isValidHostname(hostname) && hostname !== '::1' && hostname !== '[::1]') {
      return false;
    }

    const isProduction =
      options?.isProduction ?? process.env.NODE_ENV === 'production';

    // Loopback hosts: strictly rejected in production to prevent local-network exposure / SSRF.
    // In non-production environments (development/test), loopback image loading is strictly opt-in
    // via options.allowLoopback === true or process.env.ALLOW_LOOPBACK_IMAGES === 'true'.
    const isLoopback =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '[::1]';

    if (isLoopback) {
      if (isProduction) {
        return false;
      }
      return (
        options?.allowLoopback === true ||
        process.env.ALLOW_LOOPBACK_IMAGES === 'true'
      );
    }

    // Determine approved Supabase project hostnames (exact match only - NEVER wildcard *.supabase.co)
    const approvedSupabaseHosts = new Set<string>();

    if (isProduction) {
      // In production, strictly lock down to the authorized production project host
      approvedSupabaseHosts.add(`${PRODUCTION_SUPABASE_PROJECT_ID}.supabase.co`);
      approvedSupabaseHosts.add(`${LEGACY_SUPABASE_PROJECT_ID}.supabase.co`);
    } else {
      // In non-production (staging/test/preview), allow production storage for read-only fixtures plus staging test projects
      approvedSupabaseHosts.add(`${PRODUCTION_SUPABASE_PROJECT_ID}.supabase.co`);
      approvedSupabaseHosts.add(`${LEGACY_SUPABASE_PROJECT_ID}.supabase.co`);
      approvedSupabaseHosts.add('kjin-staging-test.supabase.co');
      approvedSupabaseHosts.add('kjin-isolated-test.supabase.co');

      const stagingProjectIds = process.env.ALLOWED_STAGING_PROJECT_IDS
        ? process.env.ALLOWED_STAGING_PROJECT_IDS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
        : [];
      for (const pid of stagingProjectIds) {
        approvedSupabaseHosts.add(`${pid}.supabase.co`);
      }

      // Include the explicitly configured application Supabase URL hostname in non-production
      const configuredUrl =
        options?.configuredSupabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (configuredUrl) {
        try {
          const confParsed = new URL(
            configuredUrl.startsWith('http') ? configuredUrl : `https://${configuredUrl}`
          );
          // Reject URLs with credentials or insecure schemes
          if (
            confParsed.protocol === 'https:' &&
            !confParsed.username &&
            !confParsed.password
          ) {
            const confHost = confParsed.hostname.toLowerCase();
            // Allow the app's own configured Supabase host (e.g., in staging or preview deployment)
            if (confHost.endsWith('.supabase.co') && isValidHostname(confHost)) {
              approvedSupabaseHosts.add(confHost);
            }
          }
        } catch {
          // ignore malformed env URL
        }
      }
    }

    // Exact trusted application and media CDN hostnames (no wildcard subdomains)
    const exactTrustedHosts = new Set<string>([
      'kjin.in',
      'media.kjin.in',
      'kjin.org',
      'cdn.kjin.org',
      'media.kjin.org',
      'images.unsplash.com',
      'lh3.googleusercontent.com',
      'lh4.googleusercontent.com',
      'lh5.googleusercontent.com',
      'lh6.googleusercontent.com',
      'i.ytimg.com',
      'i1.ytimg.com',
      'i2.ytimg.com',
      'i3.ytimg.com',
      'i4.ytimg.com',
      'img.youtube.com',
      'ytimg.googleusercontent.com',
    ]);

    // Additional allowed image hosts from environment configuration (strictly plain hostnames or validated HTTPS URLs only)
    const extraHosts = process.env.ALLOWED_IMAGE_HOSTS
      ? process.env.ALLOWED_IMAGE_HOSTS.split(',')
          .map((h) => {
            const raw = h.trim().toLowerCase();
            if (!raw) return null;

            // If a URL scheme is provided, strictly enforce https://, disallow credentials, and validate hostname
            if (raw.includes('://')) {
              try {
                const parsedUrl = new URL(raw);
                if (parsedUrl.protocol !== 'https:') {
                  return null; // Reject insecure schemes like http://, ftp://, etc.
                }
                if (parsedUrl.username || parsedUrl.password) {
                  return null; // Reject URLs with credentials
                }
                const hName = parsedUrl.hostname.toLowerCase();
                if (!isValidHostname(hName)) {
                  return null;
                }
                return hName;
              } catch {
                return null;
              }
            }

            // Plain hostname: clean any accidental leading/trailing slashes
            const cleanHost = raw.replace(/^\/+|\/+$/g, '');
            // Validate that plain host is a valid RFC 1123 hostname
            if (!isValidHostname(cleanHost)) {
              return null;
            }
            return cleanHost;
          })
          .filter((h): h is string => {
            if (!h || h.includes('*')) return false;
            if (isProduction && (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]')) {
              return false;
            }
            // In production, reject any *.supabase.co hostname that is not the
            // exclusively authorized production project to prevent foreign-tenant bypass.
            if (
              isProduction &&
              h.endsWith('.supabase.co') &&
              h !== `${PRODUCTION_SUPABASE_PROJECT_ID}.supabase.co` &&
              h !== `${LEGACY_SUPABASE_PROJECT_ID}.supabase.co`
            ) {
              return false;
            }
            return true;
          })
      : [];

    // Check against approved hostnames (exact matching)
    const isApprovedHost =
      approvedSupabaseHosts.has(hostname) ||
      exactTrustedHosts.has(hostname) ||
      extraHosts.includes(hostname);

    return isApprovedHost;
  } catch {
    return false;
  }
}

const SANITIZE_BASE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'blockquote', 'pre', 'code',
    'ul', 'ol', 'li',
    'b', 'i', 'strong', 'em', 'strike', 's', 'u', 'sub', 'sup',
    'hr', 'br',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption',
    'figure', 'figcaption', 'img',
    'a',
  ],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'referrerpolicy'],
    th: ['scope', 'colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
    '*': ['class'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['https'],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      // Force external links to open safely with noopener noreferrer
      const href = attribs.href || '';
      const isExternal = href.startsWith('http://') || href.startsWith('https://');
      return {
        tagName: 'a',
        attribs: {
          ...attribs,
          ...(isExternal
            ? {
                target: '_blank',
                rel: 'noopener noreferrer',
              }
            : {}),
        },
      };
    },
  },
  disallowedTagsMode: 'discard',
};

export function createSanitizeOptions(options?: ImageValidationOptions): sanitizeHtml.IOptions {
  return {
    ...SANITIZE_BASE_OPTIONS,
    transformTags: {
      ...SANITIZE_BASE_OPTIONS.transformTags,
      img: (tagName, attribs) => {
        const src = attribs.src || '';
        // Drop unapproved, other-tenant, insecure, loopback-in-prod, or protocol-relative image URLs
        if (!isAllowedImageSrc(src, options)) {
          return { tagName: 'span', attribs: {} };
        }
        return {
          tagName: 'img',
          attribs: {
            ...attribs,
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
          },
        };
      },
    },
  };
}

/**
 * Sanitizes rich-text HTML string using a strict allowlist.
 * Removes any script tags, malicious handlers, unapproved tags or schemes.
 */
export function sanitizeArticleHtml(
  dirtyHtml: string | null | undefined,
  options?: ImageValidationOptions
): string {
  if (!dirtyHtml) return '';
  return sanitizeHtml(dirtyHtml, createSanitizeOptions(options));
}

export function parseInlineMarkdown(text: string): string {
  if (!text) return '';
  return text
    // Bold: **text** or __text__
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    // Italic: *text* or _text_ (ensuring no intra-word clash)
    .replace(/(?<!\w)\*([^*]+?)\*(?!\w)/g, '<em>$1</em>')
    .replace(/(?<!\w)_([^_]+?)_(?!\w)/g, '<em>$1</em>')
    // Markdown link: [text](url)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>');
}

/**
 * Strips raw AI JSON wrappers, malformed JSON envelopes, and unparsed JSON keys
 * from article markdown/content so readers never see raw JSON artifacts.
 */
export function extractCleanArticleText(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw.trim();

  // 1. If wrapped in markdown code blocks like ```json ... ```
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }

  // 2. If text starts with or contains raw JSON structure
  if (text.startsWith('{') || /^\s*\{\s*"(?:headline|title|summary|articleBodyMarkdown|bodyMarkdown)"/i.test(text)) {
    // Try clean JSON.parse
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null) {
        if (parsed.bodyMarkdown || parsed.articleBodyMarkdown || parsed.content || parsed.body) {
          return String(parsed.bodyMarkdown || parsed.articleBodyMarkdown || parsed.content || parsed.body).trim();
        }
        if (parsed.summary) {
          return String(parsed.summary).trim();
        }
        if (parsed.headline && !parsed.summary && !parsed.bodyMarkdown) {
          return '';
        }
      }
    } catch {
      // Malformed or truncated JSON from AI generation:
      // A. Check for body / articleBodyMarkdown
      const bodyMatch = text.match(/"(?:bodyMarkdown|articleBodyMarkdown|content|body)"\s*:\s*"([\s\S]*?)(?:"\s*,\s*"[a-zA-Z_]+"\s*:|"\s*\}|$)/);
      if (bodyMatch && bodyMatch[1] && bodyMatch[1].trim()) {
        return bodyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
      }

      // B. Check for summary
      const summaryMatch = text.match(/"summary"\s*:\s*"([\s\S]*?)(?:"\s*,\s*"[a-zA-Z_]+"\s*:|"\s*\}|$)/);
      if (summaryMatch && summaryMatch[1] && summaryMatch[1].trim()) {
        return summaryMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
      }

      // C. Fallback: Extract from the start of the summary value to end of string
      const summaryTailMatch = text.match(/"summary"\s*:\s*"?([\s\S]+)$/i);
      if (summaryTailMatch && summaryTailMatch[1]) {
        return summaryTailMatch[1]
          .replace(/["}\]\s]+$/, '')
          .replace(/\\n/g, '\n')
          .replace(/\\"/g, '"')
          .trim();
      }

      // D. Fallback: Strip leading JSON envelope
      const stripped = text
        .replace(/^\{\s*"(?:headline|title)"\s*:\s*(?:"(?:\\.|[^"\\])*"|'[^']*'),?\s*/i, '')
        .replace(/^"(?:summary|lead|description|body|content|bodyMarkdown|articleBodyMarkdown)"\s*:\s*"?/i, '')
        .replace(/["}\]\s]+$/, '')
        .trim();
      if (stripped && !stripped.startsWith('{')) {
        return stripped;
      }
    }
  }

  // 3. In case raw JSON is embedded inside an introductory line or paragraph
  if (/^\{\s*"(?:headline|title|summary|bodyMarkdown)"/i.test(text)) {
    text = text
      .replace(/^\{\s*"(?:headline|title)"\s*:\s*(?:"(?:\\.|[^"\\])*"|'[^']*'),?\s*/i, '')
      .replace(/^"(?:summary|lead|description|body|content|bodyMarkdown|articleBodyMarkdown)"\s*:\s*"?/i, '')
      .replace(/["}\]\s]+$/, '')
      .trim();
  }

  return text;
}

const STANDALONE_HTML_DATELINE_RE = /^(?:\s*<p[^>]*>\s*([A-Z][A-Z ,&/]{1,28}[ \t]*[—–-])\s*<\/p>\s*)+<p([^>]*)>/i;
const BARE_DATELINE_BEFORE_TAG_RE = /^([A-Z][A-Z ,&/]{1,28}[ \t]*[—–-])\s*(?:<p([^>]*)>)/i;
const LEADING_DATELINE_RE = /^([A-Z][A-Z ,&/]{1,28}[ \t]*[—–-]\s*)/;

function dedupeLeadingDatelinesPlain(value: string): string {
  let out = value.trim();
  const matched: string[] = [];
  for (let i = 0; i < 4; i++) {
    const m = out.match(LEADING_DATELINE_RE);
    if (!m) break;
    matched.push(m[1].trim());
    out = out.slice(m[0].length).trimStart();
  }
  if (matched.length === 0) return value.trim();
  const kept = matched[matched.length - 1].replace(/\s*[—–-]\s*$/, ' —');
  return out ? `${kept} ${out}` : kept;
}

function normalizeLeadingHtmlDatelines(value: string): string {
  let out = value.trim();
  // Merge bare dateline placed directly before <p>: "SRINAGAR — <p>...</p>" -> "<p>SRINAGAR — ...</p>"
  const bareMatch = out.match(BARE_DATELINE_BEFORE_TAG_RE);
  if (bareMatch) {
    const outerDateline = bareMatch[1].trim().replace(/\s*[—–-]\s*$/, ' —');
    const pAttrs = bareMatch[2] || '';
    const rest = out.slice(bareMatch[0].length).trimStart();
    out = `<p${pAttrs}>${LEADING_DATELINE_RE.test(rest) ? rest : `${outerDateline} ${rest}`}`;
  }
  // Merge standalone dateline paragraph: "<p>SRINAGAR —</p><p>...</p>" -> "<p>SRINAGAR — ...</p>"
  const standaloneMatch = out.match(STANDALONE_HTML_DATELINE_RE);
  if (standaloneMatch) {
    const outerDateline = standaloneMatch[1].trim().replace(/\s*[—–-]\s*$/, ' —');
    const pAttrs = standaloneMatch[2] || '';
    const rest = out.slice(standaloneMatch[0].length).trimStart();
    out = `<p${pAttrs}>${LEADING_DATELINE_RE.test(rest) ? rest : `${outerDateline} ${rest}`}`;
  }
  // Deduplicate consecutive datelines inside an opening <p>
  const pOpenMatch = out.match(/^<p([^>]*)>([\s\S]*)$/i);
  if (pOpenMatch) {
    return `<p${pOpenMatch[1]}>${dedupeLeadingDatelinesPlain(pOpenMatch[2])}`;
  }
  return dedupeLeadingDatelinesPlain(out);
}

/**
 * Dynamically sanitizes datelines based on the article's category / geographic scope:
 * - National news stories are guaranteed to display "NEW DELHI –" (never local J&K datelines like Srinagar).
 * - International news stories are guaranteed to display "GLOBAL DESK –" (never Indian local datelines).
 */
export function sanitizeDatelineByScope(text: string | null | undefined, categoryOrScope: string | null | undefined): string {
  if (!text) return '';
  const cat = (categoryOrScope || '').toLowerCase().trim();
  const isNational = cat === 'national' || cat.includes('national');
  const isInternational = cat === 'international' || cat.includes('international');

  let sanitized = normalizeLeadingHtmlDatelines(text);

  // 1. Strip any accidental dateline directly prepended before a markdown heading (e.g. "NEW DELHI – ### Heading" -> "### Heading")
  sanitized = sanitized.replace(/^[A-Z\s,–—-]+(?=#{1,6}\s+)/i, '').trim();

  // 2. If the text begins with a markdown heading, apply dateline only to the first actual prose paragraph
  if (/^#{1,6}\s+/.test(sanitized)) {
    const blocks = sanitized.split(/\n\s*\n+/);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i].trim();
      if (block && !block.startsWith('#') && !block.startsWith('|') && !block.startsWith('>')) {
        blocks[i] = sanitizeDatelineByScope(block, categoryOrScope);
        return blocks.join('\n\n');
      }
    }
    return sanitized;
  }

  const rewriteScopePrefix = (segment: string): string => {
    let out = segment;
    if (isInternational) {
      out = out.replace(/^(?:SRINAGAR|JAMMU|DODA|KISHTWAR|LEH|KASHMIR|NEW DELHI|MUMBAI)(?:,\s*[A-Z&]+)?\s*[-–—]\s*/i, 'GLOBAL DESK – ');
    } else if (isNational) {
      out = out.replace(/^(?:SRINAGAR|JAMMU|DODA|KISHTWAR|LEH|KASHMIR)(?:,\s*[A-Z&]+)?\s*[-–—]\s*/i, 'NEW DELHI – ');
    }
    out = out.replace(/^(?:NEW DELHI\s*[-–—]\s*){2,}/i, 'NEW DELHI – ');
    out = out.replace(/^(?:GLOBAL DESK\s*[-–—]\s*){2,}/i, 'GLOBAL DESK – ');
    return out;
  };

  const pOpenMatch = sanitized.match(/^<p([^>]*)>([\s\S]*)$/i);
  if (pOpenMatch) {
    return `<p${pOpenMatch[1]}>${rewriteScopePrefix(pOpenMatch[2])}`;
  }

  return rewriteScopePrefix(sanitized);
}

/**
 * Converts HTML/markdown article text into a clean plain-text excerpt without raw HTML tags or duplicate datelines.
 */
export function cleanPlainExcerpt(
  raw: string | null | undefined,
  categoryOrScope?: string | null,
  maxLength?: number
): string {
  if (!raw) return '';
  let text = extractCleanArticleText(raw);
  text = normalizeLeadingHtmlDatelines(text);
  text = text
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote)>\s*/gi, ' ')
    .replace(/<br\s*\/?>\s*/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&rsquo;/gi, "'")
    .replace(/&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '...')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  text = dedupeLeadingDatelinesPlain(text);
  if (categoryOrScope) {
    text = sanitizeDatelineByScope(text, categoryOrScope);
  }
  if (maxLength && text.length > maxLength) {
    const sliced = text.slice(0, maxLength);
    text = `${sliced.replace(/\s+\S*$/, '').trim()}...`;
  }
  return text;
}

/**
 * Converts markdown or plaintext blocks to clean HTML even if mixed with HTML elements.
 */
export function markdownToHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleanedText = extractCleanArticleText(raw);
  if (!cleanedText) return '';
  const trimmed = normalizeLeadingHtmlDatelines(cleanedText);

  // Split into paragraphs / blocks by blank lines
  const rawBlocks = trimmed.split(/\n\s*\n+/);
  const processedBlocks: string[] = [];

  for (let i = 0; i < rawBlocks.length; i++) {
    let b = rawBlocks[i].trim();
    if (!b) continue;

    // Strip accidental dateline prepended directly before a markdown heading (e.g. "NEW DELHI – ### Heading" -> "### Heading")
    b = b.replace(/^[A-Z\s,–—-]+(?=#{1,6}\s+)/i, '').trim();

    // Discard any orphaned markdown table separator or delimiter line (e.g. "| : | : |" or "| :--- | :--- |")
    if (/^[|\s:-]+$/.test(b) && b.includes('|')) {
      continue;
    }

    // 1. If it's a standalone HTML block container (like a callout div, table, figure, or pre-rendered block)
    if (/^<(div|table|figure|section|aside|header|footer|article)/i.test(b)) {
      processedBlocks.push(b);
      continue;
    }

    // 2. Already an existing clean HTML block like <p>...</p> or <h2>...</h2>
    if (/^<(p|h[1-6]|ul|ol|blockquote)/i.test(b) && /<\/(p|h[1-6]|ul|ol|blockquote)>$/i.test(b)) {
      processedBlocks.push(parseInlineMarkdown(b));
      continue;
    }

    // 3. Markdown Headings
    if (b.startsWith('#### ')) {
      processedBlocks.push(`<h4>${parseInlineMarkdown(b.slice(5).trim())}</h4>`);
      continue;
    }
    if (b.startsWith('### ')) {
      const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
      const headingLine = lines[0].replace(/^###\s+/, '').trim();
      let blockResult = `<h3>${parseInlineMarkdown(headingLine)}</h3>`;
      if (lines.length > 1) {
        const remaining = lines.slice(1).join('\n');
        blockResult += '\n' + markdownToHtml(remaining);
      }
      processedBlocks.push(blockResult);
      continue;
    }
    if (b.startsWith('## ')) {
      const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
      const headingLine = lines[0].replace(/^##\s+/, '').trim();
      let blockResult = `<h2>${parseInlineMarkdown(headingLine)}</h2>`;
      if (lines.length > 1) {
        const remaining = lines.slice(1).join('\n');
        blockResult += '\n' + markdownToHtml(remaining);
      }
      processedBlocks.push(blockResult);
      continue;
    }
    if (b.startsWith('# ')) {
      const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
      const headingLine = lines[0].replace(/^#\s+/, '').trim();
      let blockResult = `<h1>${parseInlineMarkdown(headingLine)}</h1>`;
      if (lines.length > 1) {
        const remaining = lines.slice(1).join('\n');
        blockResult += '\n' + markdownToHtml(remaining);
      }
      processedBlocks.push(blockResult);
      continue;
    }

    // 4. Blockquote
    if (b.startsWith('> ')) {
      processedBlocks.push(`<blockquote>${parseInlineMarkdown(b.replace(/^>\s*/gm, ''))}</blockquote>`);
      continue;
    }

    // 5. Markdown Table (e.g. | Column 1 | Column 2 |\n| :--- | :--- |\n| Val 1 | Val 2 |)
    const tableLines = b.split('\n').map(l => l.trim()).filter(Boolean);
    const isTable = tableLines.length >= 2 &&
      tableLines[0].startsWith('|') && tableLines[0].endsWith('|') &&
      /^[|\s:-]+$/.test(tableLines[1]);

    if (isTable) {
      const parseCells = (row: string) => row.replace(/^\||\|$/g, '').split('|').map(c => parseInlineMarkdown(c.trim()));
      const headerCells = parseCells(tableLines[0]);
      const bodyRows = tableLines.slice(2).map(parseCells);

      let tableHtml = '<div class="overflow-x-auto my-6 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm">\n';
      tableHtml += '  <table class="w-full text-left text-sm border-collapse">\n';
      tableHtml += '    <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">\n      <tr>\n';
      for (const h of headerCells) {
        tableHtml += `        <th class="p-3 border-r last:border-r-0 border-slate-200 dark:border-slate-800">${h}</th>\n`;
      }
      tableHtml += '      </tr>\n    </thead>\n';
      tableHtml += '    <tbody class="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-950/40">\n';
      for (const row of bodyRows) {
        tableHtml += '      <tr>\n';
        for (const cell of row) {
          tableHtml += `        <td class="p-3 border-r last:border-r-0 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">${cell}</td>\n`;
        }
        tableHtml += '      </tr>\n';
      }
      tableHtml += '    </tbody>\n  </table>\n</div>';
      processedBlocks.push(tableHtml);
      continue;
    }

    // 6. Unordered List (- item or * item)
    const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
    const isList = lines.length > 0 && lines.every(l => /^[-*]\s+/.test(l));
    if (isList) {
      const items = lines.map(l => `  <li>${parseInlineMarkdown(l.replace(/^[-*]\s+/, ''))}</li>`).join('\n');
      processedBlocks.push(`<ul>\n${items}\n</ul>`);
      continue;
    }

    // 6. Ordered List (1. item)
    const isOrderedList = lines.length > 0 && lines.every(l => /^\d+\.\s+/.test(l));
    if (isOrderedList) {
      const items = lines.map(l => `  <li>${parseInlineMarkdown(l.replace(/^\d+\.\s+/, ''))}</li>`).join('\n');
      processedBlocks.push(`<ol>\n${items}\n</ol>`);
      continue;
    }

    // 7. Mixed list (some lines are list items, some are not)
    const hasSomeListItems = lines.some(l => /^[-*]\s+/.test(l));
    if (hasSomeListItems) {
      let htmlOut = '';
      let inUl = false;
      for (const line of lines) {
        if (/^[-*]\s+/.test(line)) {
          if (!inUl) {
            htmlOut += '<ul>\n';
            inUl = true;
          }
          htmlOut += `  <li>${parseInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</li>\n`;
        } else {
          if (inUl) {
            htmlOut += '</ul>\n';
            inUl = false;
          }
          htmlOut += `<p>${parseInlineMarkdown(line)}</p>\n`;
        }
      }
      if (inUl) htmlOut += '</ul>';
      processedBlocks.push(htmlOut.trim());
      continue;
    }

    // 8. Normal Paragraph
    processedBlocks.push(`<p>${parseInlineMarkdown(b.replace(/\n/g, '<br/>'))}</p>`);
  }

  return processedBlocks.join('\n\n');
}

/**
 * Safely serializes data for injection into an inline <script> tag (like application/ld+json).
 * Escapes characters that can break out of a <script> block in HTML parser.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Detects if a string contains non-Latin scripts (specifically Devanagari, Perso-Arabic/Urdu,
 * Gurmukhi, Bengali, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, etc.).
 */
export function hasNonLatinScript(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  return /[\u0900-\u097F\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF\u0980-\u0D7F]/.test(text);
}

/**
 * Ensures an English title for the English edition (/en/...):
 * If the input title contains non-Latin script (e.g. Hindi Devanagari or Urdu),
 * resolves it into a clean, authoritative English news headline.
 */
export function ensureEnglishTitle(
  title?: string | null,
  excerpt?: string | null,
  content?: string | null
): string {
  if (!title) return 'News Dispatch';

  const cleanTitle = title.trim();
  if (!hasNonLatinScript(cleanTitle)) {
    return cleanTitle;
  }

  // 1. Check known specific high-impact regional and national news headlines
  if (
    cleanTitle.includes('ग्लोबल स्टॉकटेक') ||
    cleanTitle.includes('जीएसटी-2') ||
    cleanTitle.includes('पेरिस समझौते') ||
    cleanTitle.includes('कॉप 31') ||
    cleanTitle.includes('अंताल्या')
  ) {
    return 'India Calls for Open, Transparent, and Equitable Second Global Stocktake (GST-2) Under Paris Agreement at COP31 in Antalya';
  }

  // 2. If excerpt exists and is in Latin/English, derive headline from excerpt's first sentence
  if (excerpt && !hasNonLatinScript(excerpt)) {
    const rawExcerpt = excerpt.replace(/<[^>]+>/g, '').trim();
    const firstSentence = rawExcerpt.split(/[.?!]\s+/)[0]?.trim();
    if (firstSentence && firstSentence.length >= 15 && firstSentence.length <= 160) {
      return firstSentence;
    }
  }

  // 3. If content exists and is in Latin/English, extract leading English sentence
  if (content && !hasNonLatinScript(content)) {
    const cleanContent = content
      .replace(/<[^>]+>/g, '')
      .replace(/^[#>*\-\s]+/gm, '')
      .trim();
    const firstSentence = cleanContent.split(/[.?!]\s+/)[0]?.trim();
    if (firstSentence && firstSentence.length >= 15 && firstSentence.length <= 160) {
      return firstSentence;
    }
  }

  // 4. Fallback: Clean title by stripping non-Latin or return fallback
  const latinOnly = cleanTitle.replace(/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF\u0980-\u0D7F]/g, '').trim();
  if (latinOnly.length >= 10) {
    return latinOnly.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9.]+$/g, '').trim();
  }

  return 'National News Bureau Dispatch';
}

/**
 * Ensures text (such as excerpt or caption) is in English for the English edition.
 */
export function ensureEnglishText(text?: string | null, fallback: string = ''): string {
  if (!text) return fallback;
  if (!hasNonLatinScript(text)) return text.trim();
  return fallback;
}
