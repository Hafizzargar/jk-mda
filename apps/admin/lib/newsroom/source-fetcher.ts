import { stripExternalSourcesFromText } from './source-sanitizer';
import { validateSourceUrl } from './ssrf-guard';

const SOURCE_FETCH_TIMEOUT_MS = 5_000;
const MIN_RICH_CONTEXT_CHARS = 900;
const MAX_FETCHED_CONTEXT_CHARS = 4_500;

function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractArticleParagraphsFromHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(?:nav|header|footer|aside|form)[\s\S]*?<\/(?:nav|header|footer|aside|form)>/gi, ' ');

  const scopedMatch = cleanedHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const targetHtml = scopedMatch ? scopedMatch[1] : cleanedHtml;

  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null = null;
  while ((match = pRegex.exec(targetHtml)) !== null) {
    const plain = decodeBasicHtmlEntities(match[1].replace(/<[^>]*>/g, ' '));
    const sanitized = stripExternalSourcesFromText(plain);
    if (sanitized.length >= 45 && !/^(cookie|subscribe|sign up|follow us|copyright|all rights reserved)/i.test(sanitized)) {
      paragraphs.push(sanitized);
    }
    if (paragraphs.join('\n\n').length >= MAX_FETCHED_CONTEXT_CHARS) break;
  }

  return paragraphs.join('\n\n').slice(0, MAX_FETCHED_CONTEXT_CHARS).trim();
}

/**
 * Enriches short RSS blurbs by safely fetching verified paragraphs from the source article URL
 * when fallback text does not yet contain enough facts for a 7-15 sentence article.
 */
export async function fetchSourceArticleContext(
  sourceUrl: string | null | undefined,
  fallbackText: string
): Promise<string> {
  const base = stripExternalSourcesFromText(fallbackText || '').trim();
  if (!sourceUrl || base.length >= MIN_RICH_CONTEXT_CHARS) {
    return base;
  }

  const check = validateSourceUrl(sourceUrl);
  if (!check.isValid || !check.normalizedUrl) {
    return base;
  }

  try {
    const isGoogleWrapper = new URL(check.normalizedUrl).hostname.toLowerCase() === 'news.google.com';
    const response = await fetch(check.normalizedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
      redirect: isGoogleWrapper ? 'follow' : 'error',
      signal: AbortSignal.timeout(SOURCE_FETCH_TIMEOUT_MS),
    });

    if (!response.ok) return base;
    if (response.url) {
      const finalCheck = validateSourceUrl(response.url);
      if (!finalCheck.isValid) return base;
    }
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return base;
    }

    const html = await response.text();
    const extracted = extractArticleParagraphsFromHtml(html);
    if (extracted.length > base.length + 120) {
      return base ? `${base}\n\n${extracted}`.slice(0, MAX_FETCHED_CONTEXT_CHARS) : extracted;
    }
  } catch {
    // Non-fatal: fall back cleanly to the provided RSS summary.
  }

  return base;
}
