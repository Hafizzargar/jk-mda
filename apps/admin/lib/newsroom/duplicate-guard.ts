import type { SupabaseClient } from '@supabase/supabase-js';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'referrer',
  'ocid',
  'ncid',
  'oc',
  'guccounter',
  'guce_referrer',
  'guce_referrer_sig',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'igshid',
  'si',
  'feature',
  'share',
  'ved',
  'usg',
]);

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
  'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves',
  'says', 'said', 'amid', 'report', 'reports', 'reported', 'according', 'story', 'article', 'news',
  'update', 'updates', 'latest', 'today', 'recent', 'recently', 'sources', 'added', 'stated', 'noted',
  'told', 'meanwhile', 'however', 'moreover', 'additionally', 'further', 'across', 'around', 'within',
  'following', 'even', 'just', 'also', 'many', 'much', 'still', 'back', 'make', 'makes', 'made',
  'indications', 'indicate', 'ground', 'communications', 'matter', 'developments',
]);

// High-frequency regional or editorial desk terms that should not trigger false duplicate hits on their own.
const GENERIC_DESK_OR_GEO_TOKENS = new Set([
  'srinagar', 'jammu', 'kashmir', 'doda', 'kishtwar', 'ramban', 'poonch', 'rajouri',
  'anantnag', 'baramulla', 'pulwama', 'kupwara', 'budgam', 'ganderbal', 'shopian',
  'kulgam', 'bandipora', 'kathua', 'udhampur', 'samba', 'reasi', 'leh', 'kargil', 'ladakh',
  'marwah', 'warwan', 'bhaderwah', 'banihal', 'sopore', 'handwara', 'pahalgam', 'sonamarg',
  'gulmarg', 'gurez', 'drass', 'uri', 'katra', 'bunjwah', 'chenab', 'valley', 'india',
  'indian', 'delhi', 'new', 'state', 'district', 'union', 'territory', 'government',
  'govt', 'administration', 'police', 'minister', 'chief', 'official', 'officials',
  'authorities', 'department', 'active', 'review', 'under', 'local', 'national',
  'international', 'world', 'global', 'desk', 'bureau', 'kjcpl', 'people', 'public',
  'residents', 'citizens', 'region', 'regional', 'area', 'areas', 'situation', 'measures',
  'efforts', 'ensure', 'ensuring', 'watch', 'video', 'court', 'high', 'supreme', 'seeks',
  'seek', 'order', 'orders', 'directed', 'directs', 'calls', 'called', 'urges', 'urged',
  'demands', 'demand', 'demanding', 'launches', 'launch', 'launched', 'holds', 'held',
  'hosts', 'hosted', 'meets', 'meeting', 'visits', 'visit', 'visited', 'slams', 'backs',
  'backed', 'plans', 'planned', 'announces', 'announced', 'questions', 'warns', 'warned',
  'highlights', 'highlighted', 'reaffirms', 'issue', 'issues', 'concern', 'concerns',
  'action', 'steps', 'process', 'support', 'response', 'session', 'important', 'significant',
  'critical', 'major', 'key', 'comprehensive', 'strategic', 'development', 'developments',
  'stakeholders', 'community', 'welfare', 'services', 'service', 'sector', 'system',
  'policy', 'project', 'program', 'programme', 'initiative', 'campaign', 'drive',
  'immediate', 'necessary', 'appropriate', 'resolution', 'resolved', 'addressed', 'address',
  'affecting', 'impact', 'ongoing', 'continued', 'continue', 'various', 'several',
  'multiple', 'first', 'second', 'third', 'political', 'leader', 'leaders', 'party',
  'parties', '2025', '2026', 'november', 'december', 'january', 'february', 'october',
  'hill', 'council', 'elections', 'election', 'polls', 'snowbound', 'winter',
]);

const BOILERPLATE_SENTENCES_RE = [
  /ground reports and official communications indicate that[^.!?]*[.!?]?/gi,
  /verified dispatches indicate significant developments regarding[^.!?]*[.!?]?/gi,
  /ground dispatches confirm that regulatory frameworks[^.!?]*[.!?]?/gi,
  /during official deliberations, legal representatives[^.!?]*[.!?]?/gi,
  /the bench reiterated the imperative of upholding[^.!?]*[.!?]?/gi,
  /official bulletins indicate that field committees[^.!?]*[.!?]?/gi,
  /official communications confirm that specialized field committees[^.!?]*[.!?]?/gi,
  /these reports are expected to be submitted[^.!?]*[.!?]?/gi,
  /departmental spokespersons confirmed that stakeholder consultations[^.!?]*[.!?]?/gi,
  /concurrently, discussions are underway with all relevant stakeholders[^.!?]*[.!?]?/gi,
  /the goal is to ensure that any proposed solutions[^.!?]*[.!?]?/gi,
  /looking ahead, regional stakeholders and ground observers[^.!?]*[.!?]?/gi,
  /regional observers and those closely involved anticipate[^.!?]*[.!?]?/gi,
  /the ongoing efforts reflect a broader commitment[^.!?]*[.!?]?/gi,
  /citizens and sector participants have been advised[^.!?]*[.!?]?/gi,
  /kjcpl news network advises citizens[^.!?]*[.!?]?/gi,
  /authorities and regional observers are monitoring[^.!?]*[.!?]?/gi,
  /authorities are monitoring the situation and engaging[^.!?]*[.!?]?/gi,
  /in response to the evolving situation, various government agencies[^.!?]*[.!?]?/gi,
  /their primary objective is to ensure that all actions[^.!?]*[.!?]?/gi,
  /furthermore, inter-departmental collaboration has been significantly[^.!?]*[.!?]?/gi,
  /this coordinated effort aims to align all initiatives[^.!?]*[.!?]?/gi,
  /in light of this situation[^.!?]*[.!?]?/gi,
  /concerned authorities and relevant stakeholders[^.!?]*[.!?]?/gi,
  /further developments are awaited[^.!?]*[.!?]?/gi,
  /officials confirmed that necessary steps[^.!?]*[.!?]?/gi,
  /authorities have urged citizens[^.!?]*[.!?]?/gi,
  /this matter remains under active review[^.!?]*[.!?]?/gi,
  /the situation is being closely monitored[^.!?]*[.!?]?/gi,
];

function stripBodyBoilerplate(text: unknown): string {
  let clean = stripHtmlToPlainText(text).replace(/^[A-Z][A-Z\s&.,'/-]{1,28}\s*(?:—|–|-|:)\s*/, ' ');
  for (const re of BOILERPLATE_SENTENCES_RE) {
    clean = clean.replace(re, ' ');
  }
  return clean.replace(/\s+/g, ' ').trim();
}

function extractBodyFiveGrams(text: unknown): Set<string> {
  const clean = stripBodyBoilerplate(text);
  const words = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const grams = new Set<string>();
  for (let i = 0; i <= words.length - 5; i++) {
    grams.add(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]} ${words[i + 4]}`);
  }
  return grams;
}

export interface ExistingStoryRecord {
  id?: string;
  source: 'article' | 'draft' | 'staged';
  status?: string | null;
  title: string;
  rawTitle?: string | null;
  body?: string | null;
  sourceUrl?: string | null;
}

export interface CandidateStoryInput {
  title?: string | null;
  rawTitle?: string | null;
  body?: string | null;
  sourceUrl?: string | null;
}

export interface DuplicateMatchResult {
  duplicate: boolean;
  matchedTitle?: string;
  matchedSource?: 'article' | 'draft' | 'staged';
  matchedId?: string;
  reason?: string;
}

export interface ExistingNewsFingerprintSet {
  urls: Set<string>;
  records: ExistingStoryRecord[];
  recentTitles: string[];
}

export function stripHtmlToPlainText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes a source URL so tracking query parameters, hash fragments,
 * www subdomain differences, and trailing slashes do not bypass duplicate checks.
 */
export function canonicalizeSourceUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    if (pathname !== '/' && pathname.endsWith('/index.html')) {
      pathname = pathname.slice(0, -'/index.html'.length) || '/';
    }

    const keptParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lowerKey)) {
        return;
      }
      keptParams.push([lowerKey, value.trim()]);
    });
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

    const query = keptParams.length > 0
      ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';

    return `${parsed.protocol.toLowerCase()}//${host}${pathname}${query}`;
  } catch {
    return trimmed
      .toLowerCase()
      .split('#')[0]
      .replace(/^https?:\/\/www\./, 'https://')
      .replace(/\/+$/, '');
  }
}

/**
 * Removes AI-added label prefixes ("Srinagar Update:", "Indian Football League:")
 * and trailing wire source suffixes ("- Greater Kashmir") before comparing headlines.
 */
export function stripHeadlineBoilerplate(title: unknown): string {
  if (typeof title !== 'string') return '';
  let clean = stripHtmlToPlainText(title);

  // Strip up to 2 repetitive editorial desk/category/wire label prefixes
  for (let i = 0; i < 2; i++) {
    clean = clean
      .replace(
        /^(?:[A-Za-z0-9&.'/\-\s]{2,36}(?:Update|Updates|Brief|Desk|Dispatch|Watch|Wire|News|Report|League|Edition)|Breaking(?:\s+News)?|Exclusive|Live|Watch|Video|Developing|Urgent|Analysis)\s*:\s*/i,
        ''
      )
      .trim();
  }

  // Strip leading dateline if pasted into headline or title field
  clean = clean.replace(/^[A-Z][A-Z\s&.,'/-]{1,28}\s*(?:—|–)\s*/, '').trim();

  // Strip trailing publication suffix like " - Greater Kashmir" or " | Reuters"
  clean = clean.replace(/\s+(?:-|\||–)\s+[A-Z][A-Za-z0-9\s.&']{2,35}$/, '').trim();

  return clean;
}

export function normalizeCompactAlnum(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Extracts significant content tokens (preserving Unicode scripts such as Urdu/Hindi,
 * scorelines like "2-1", and multi-digit numbers).
 */
export function extractSignificantTokens(text: unknown): Set<string> {
  const plain = stripHtmlToPlainText(text)
    // Strip leading dateline before tokenizing body text
    .replace(/^[A-Z][A-Z\s&.,'/-]{1,28}\s*(?:—|–|-|:)\s*/, ' ');

  if (!plain) return new Set();

  const scoreTokens: string[] = [];
  const scoreMatches = plain.match(/\b\d{1,2}\s*[-–]\s*\d{1,2}\b/g);
  if (scoreMatches) {
    for (const match of scoreMatches) {
      scoreTokens.push(match.replace(/\s+/g, '').replace(/[–-]/g, '_'));
    }
  }

  const rawWords = plain
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens = new Set<string>(scoreTokens);
  for (const word of rawWords) {
    if (STOPWORDS.has(word)) continue;
    const isNumber = /^\d+$/.test(word);
    const hasNonAscii = /[^\x00-\x7F]/.test(word);
    if (isNumber) {
      if (word.length >= 2) tokens.add(word);
      continue;
    }
    if (hasNonAscii) {
      if (word.length >= 2) tokens.add(word);
      continue;
    }
    if (word.length >= 3) {
      const normalized = /^[a-z]+$/.test(word) && word.length >= 7
        ? word.replace(/(?:ings?|ed)$/, '')
        : word;
      tokens.add(normalized.length >= 4 ? normalized : word);
    }
  }

  return tokens;
}

function countIntersection(a: Set<string>, b: Set<string>): { total: number; specific: number } {
  if (a.size === 0 || b.size === 0) return { total: 0, specific: 0 };
  let total = 0;
  let specific = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const token of smaller) {
    if (larger.has(token)) {
      total++;
      if (!GENERIC_DESK_OR_GEO_TOKENS.has(token)) {
        specific++;
      }
    }
  }
  return { total, specific };
}

function areBasicTitlesSimilar(titleA: string, titleB: string): boolean {
  const tokensA = extractSignificantTokens(titleA);
  const tokensB = extractSignificantTokens(titleB);
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  const { total } = countIntersection(tokensA, tokensB);
  const union = tokensA.size + tokensB.size - total;
  const jaccard = total / Math.max(1, union);
  const overlapMin = total / Math.min(tokensA.size, tokensB.size);

  return total >= 4 || (total >= 3 && overlapMin >= 0.5) || jaccard >= 0.4;
}

function titlesMatch(titleA: string, titleB: string): { matched: boolean; reason?: string; intersectionCount: number; specificCount: number } {
  const cleanA = stripHeadlineBoilerplate(titleA);
  const cleanB = stripHeadlineBoilerplate(titleB);

  const compactA = normalizeCompactAlnum(cleanA);
  const compactB = normalizeCompactAlnum(cleanB);
  if (compactA.length >= 12 && compactB.length >= 12) {
    if (compactA === compactB) {
      return { matched: true, reason: 'exact_headline', intersectionCount: 10, specificCount: 10 };
    }
    if (
      Math.min(compactA.length, compactB.length) >= 24 &&
      (compactA.includes(compactB) || compactB.includes(compactA))
    ) {
      return { matched: true, reason: 'contained_headline', intersectionCount: 8, specificCount: 8 };
    }
  }

  if (areBasicTitlesSimilar(cleanA, cleanB) || areBasicTitlesSimilar(titleA, titleB)) {
    const tokensA = extractSignificantTokens(cleanA || titleA);
    const tokensB = extractSignificantTokens(cleanB || titleB);
    const { total, specific } = countIntersection(tokensA, tokensB);
    // Require at least 2 distinguishing tokens (or score/Urdu tokens) so same-district distinct events do not collide.
    if (specific >= 2 || total >= 4) {
      return { matched: true, reason: 'headline_overlap', intersectionCount: total, specificCount: specific };
    }
  }

  const tokensA = extractSignificantTokens(cleanA || titleA);
  const tokensB = extractSignificantTokens(cleanB || titleB);
  if (tokensA.size === 0 || tokensB.size === 0) {
    return { matched: false, intersectionCount: 0, specificCount: 0 };
  }

  const { total, specific } = countIntersection(tokensA, tokensB);
  const minSize = Math.min(tokensA.size, tokensB.size);
  const unionSize = tokensA.size + tokensB.size - total;
  const containment = total / Math.max(1, minSize);
  const jaccard = total / Math.max(1, unionSize);

  const strongOverlap =
    (specific >= 3 && ((total >= 4 && containment >= 0.60) || jaccard >= 0.50)) ||
    (specific === 2 && total >= 3 && containment >= 0.72) ||
    // Preserve non-Latin Unicode overlap (e.g., Urdu/Hindi) when >= 40% Jaccard
    ((/[^\x00-\x7F]/.test(cleanA) || /[^\x00-\x7F]/.test(cleanB)) &&
      total >= 3 &&
      (containment >= 0.55 || jaccard >= 0.45));

  return {
    matched: strongOverlap,
    reason: strongOverlap ? 'stripped_headline_overlap' : undefined,
    intersectionCount: total,
    specificCount: specific,
  };
}

/**
 * Evaluates whether a candidate story duplicates any existing published/queued/rejected record
 * using canonical URLs, prefix-stripped headlines, and body fact token overlap.
 */
export function areStoriesDuplicate(
  candidate: CandidateStoryInput,
  existingRecords: ExistingStoryRecord[],
  knownUrls?: Set<string>
): DuplicateMatchResult {
  const candidateCanonUrl = canonicalizeSourceUrl(candidate.sourceUrl);
  if (candidateCanonUrl && knownUrls?.has(candidateCanonUrl)) {
    const matchedRecord = existingRecords.find(
      (r) => canonicalizeSourceUrl(r.sourceUrl) === candidateCanonUrl
    );
    return {
      duplicate: true,
      matchedTitle: matchedRecord?.title || candidate.title || candidateCanonUrl,
      matchedSource: matchedRecord?.source,
      matchedId: matchedRecord?.id,
      reason: 'source_url',
    };
  }

  const candidateTitles = [candidate.title, candidate.rawTitle]
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter(Boolean);

  const candidateCleanBody = stripBodyBoilerplate(candidate.body);
  const candidateBodyTokens = extractSignificantTokens(candidateCleanBody);
  const candidateFiveGrams = extractBodyFiveGrams(candidateCleanBody);
  const candidateTitleTokens = extractSignificantTokens(
    stripHeadlineBoilerplate(candidateTitles.join(' '))
  );

  for (const existing of existingRecords) {
    const existingCanonUrl = canonicalizeSourceUrl(existing.sourceUrl);
    if (candidateCanonUrl && existingCanonUrl && candidateCanonUrl === existingCanonUrl) {
      return {
        duplicate: true,
        matchedTitle: existing.title,
        matchedSource: existing.source,
        matchedId: existing.id,
        reason: 'source_url',
      };
    }

    const existingTitles = [existing.title, existing.rawTitle]
      .map((t) => (typeof t === 'string' ? t.trim() : ''))
      .filter(Boolean);

    let bestTitleSpecific = 0;
    for (const cTitle of candidateTitles) {
      for (const eTitle of existingTitles) {
        const res = titlesMatch(cTitle, eTitle);
        if (res.matched) {
          return {
            duplicate: true,
            matchedTitle: existing.title,
            matchedSource: existing.source,
            matchedId: existing.id,
            reason: res.reason,
          };
        }
        if (res.specificCount > bestTitleSpecific) {
          bestTitleSpecific = res.specificCount;
        }
      }
    }

    // Precision cross-headline factual check: requires clean stripped body + 5-gram shingle match OR strong symmetric lead Jaccard
    if (existing.body) {
      const existingCleanBody = stripBodyBoilerplate(existing.body);
      if (candidateFiveGrams.size >= 15) {
        const existingFiveGrams = extractBodyFiveGrams(existingCleanBody);
        if (existingFiveGrams.size >= 15) {
          const [smallerGrams, largerGrams] =
            candidateFiveGrams.size <= existingFiveGrams.size
              ? [candidateFiveGrams, existingFiveGrams]
              : [existingFiveGrams, candidateFiveGrams];
          let gramMatches = 0;
          for (const gram of smallerGrams) {
            if (largerGrams.has(gram)) gramMatches++;
          }
          const gramOverlap = gramMatches / Math.max(1, smallerGrams.size);
          if (gramMatches >= 8 && gramOverlap >= 0.35) {
            return {
              duplicate: true,
              matchedTitle: existing.title,
              matchedSource: existing.source,
              matchedId: existing.id,
              reason: 'body_fact_overlap',
            };
          }
        }
      }

      if (candidateBodyTokens.size >= 18) {
        const existingBodyTokens = extractSignificantTokens(existingCleanBody);
        if (existingBodyTokens.size >= 18) {
          const { total, specific } = countIntersection(candidateBodyTokens, existingBodyTokens);
          const union = Math.max(1, candidateBodyTokens.size + existingBodyTokens.size - total);
          const jaccard = total / union;

          if ((specific >= 14 && jaccard >= 0.58) || (bestTitleSpecific >= 2 && specific >= 9 && jaccard >= 0.45 && candidateTitleTokens.size > 0)) {
            return {
              duplicate: true,
              matchedTitle: existing.title,
              matchedSource: existing.source,
              matchedId: existing.id,
              reason: bestTitleSpecific >= 2 ? 'title_and_body_overlap' : 'body_fact_overlap',
            };
          }
        }
      }
    }
  }

  return { duplicate: false };
}

/**
 * Loads up to 1,000 recent articles (all statuses) and 600 ai_drafts from Supabase
 * to prevent duplicate queuing, rewriting, auto-approval, or publishing.
 */
export async function loadExistingNewsFingerprintSet(
  service: SupabaseClient,
  options: {
    includeRejectedDrafts?: boolean;
    ignoreDraftId?: string;
    articleLimit?: number;
    draftLimit?: number;
  } = {}
): Promise<ExistingNewsFingerprintSet> {
  const includeRejected = options.includeRejectedDrafts !== false;
  const articleLimit = options.articleLimit ?? 1000;
  const draftLimit = options.draftLimit ?? 600;

  const [{ data: articles }, { data: drafts }] = await Promise.all([
    service
      .from('articles')
      .select('id, title, excerpt, content, source_url, status')
      .in('status', ['published', 'archived', 'draft', 'review'])
      .order('created_at', { ascending: false })
      .limit(articleLimit),
    service
      .from('ai_drafts')
      .select('id, status, source_title, source_url, summary, claims')
      .order('created_at', { ascending: false })
      .limit(draftLimit),
  ]);

  const urls = new Set<string>();
  const records: ExistingStoryRecord[] = [];
  const recentTitles: string[] = [];
  const seenRecentTitleSet = new Set<string>();

  const pushRecentTitle = (title?: string | null) => {
    const clean = (title || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seenRecentTitleSet.has(key)) {
      seenRecentTitleSet.add(key);
      recentTitles.push(clean);
    }
  };

  for (const row of articles || []) {
    const canonUrl = canonicalizeSourceUrl(row.source_url);
    if (canonUrl) urls.add(canonUrl);

    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const body = `${stripHtmlToPlainText(row.excerpt)} ${stripHtmlToPlainText(row.content)}`.trim();

    if (title || canonUrl) {
      records.push({
        id: row.id,
        source: 'article',
        status: row.status,
        title: title || '(untitled article)',
        body,
        sourceUrl: row.source_url,
      });
    }
    if (title && (row.status === 'published' || row.status === 'review' || row.status === 'draft')) {
      pushRecentTitle(title);
    }
  }

  for (const draft of drafts || []) {
    if (options.ignoreDraftId && draft.id === options.ignoreDraftId) {
      continue;
    }
    const status = typeof draft.status === 'string' ? draft.status.toLowerCase() : '';
    if (!includeRejected && status === 'rejected') {
      continue;
    }

    const claims = draft.claims && typeof draft.claims === 'object' ? (draft.claims as Record<string, any>) : {};
    const rawTitle =
      typeof claims.raw_source_title === 'string'
        ? claims.raw_source_title.trim()
        : typeof claims.ai_evaluation?.rawSourceTitle === 'string'
        ? claims.ai_evaluation.rawSourceTitle.trim()
        : '';

    const canonUrl = canonicalizeSourceUrl(draft.source_url);
    if (canonUrl) urls.add(canonUrl);

    const title = typeof draft.source_title === 'string' ? draft.source_title.trim() : '';
    const body = `${stripHtmlToPlainText(claims.excerpt)} ${stripHtmlToPlainText(draft.summary)}`.trim();

    if (title || rawTitle || canonUrl) {
      records.push({
        id: draft.id,
        source: 'draft',
        status,
        title: title || rawTitle || '(untitled draft)',
        rawTitle: rawTitle || null,
        body,
        sourceUrl: draft.source_url,
      });
    }

    if (title && status !== 'rejected') {
      pushRecentTitle(title);
    }
  }

  return {
    urls,
    records,
    recentTitles: recentTitles.slice(0, 80),
  };
}
