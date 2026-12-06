/**
 * KJCPL AI Newsroom Autonomous Quality & Compliance Evaluator
 * 
 * Implements the 3-Tier Automated AI Inspection Pipeline:
 * 1. Automatic AI Checks:
 *    - Quality: Minimum length, rich sentence structure, authoritative dateline, no gibberish.
 *    - Copyright & Brand Integrity: 100% competitor-free (zero mentions of Greater Kashmir, Excelsior, PTI, etc.).
 *    - Relevance: Proper news taxonomy, legitimate regional/civic interest, zero promotional spam.
 * 2. Decision Routing:
 *    - Passes all 3 checks? -> Auto approved (eligible for autonomous publish / timer buffer).
 *    - Fails any check? -> Routed to Manual: Editor Reviews (requires human decision).
 */

import { COMPETITOR_OUTLETS } from './source-sanitizer';
import { evaluateNewsImportance } from './editorial-importance';

export type EditorialPriority =
  | 'P1_JAMMU_KASHMIR'
  | 'P2_NATIONAL_ACCIDENTS'
  | 'P3_STRATEGIC_INDIA_CHINA'
  | 'P4_INTERNATIONAL';

export interface AiCheckDetail {
  passed: boolean;
  score: number; // 0 to 100
  details: string;
}

export interface AiEvaluationReport {
  passed: boolean;
  decision: 'auto_approved' | 'manual_review_required';
  editorialPriority: EditorialPriority;
  priorityLabel: string;
  priorityScore: number;
  checks: {
    quality: AiCheckDetail;
    copyright: AiCheckDetail;
    relevance: AiCheckDetail;
  };
  reasons: string[];
  evaluatedAt: string;
}

/**
 * Classifies the editorial importance into KJCPL's 4-Tier Strategic Priority Hierarchy:
 * Priority 1: Jammu & Kashmir Local & Regional News (core mission, highest priority)
 * Priority 2: National Breaking Accidents, Highway Emergencies & Public Safety
 * Priority 3: Strategic Bilateral & Frontier Defense (India-China border, LAC, Galwan, defense standoff)
 * Priority 4: Major International News Wire
 */
export function detectEditorialPriority(
  headline: string,
  summary: string,
  category: string,
  district?: string | null
): {
  priority: EditorialPriority;
  priorityScore: number;
  priorityLabel: string;
} {
  const combined = `${headline} ${summary} ${category} ${district || ''}`.toLowerCase();
  const cat = (category || '').toLowerCase().trim();

  // 1. Priority 3: Strategic Frontier & Bilateral Events (India-China Border / LAC / Galwan / Defense Standoff)
  // Evaluated before generic J&K Ladakh checks so strategic China-India military/border talks are explicitly classified P3
  const isIndiaChinaOrBorder =
    /\b(india[\s-]china|indo[\s-]china|lac\b|line of actual control|galwan|pla\b|chinese troops|chinese army|ladakh border|eastern ladakh|disengagement|border standoff|arunachal border|military commander talks|bilateral border|frontier defense)\b/i.test(combined);

  if (isIndiaChinaOrBorder) {
    return {
      priority: 'P3_STRATEGIC_INDIA_CHINA',
      priorityScore: 85,
      priorityLabel: 'Priority 3: India-China & Strategic Frontier Dispatch',
    };
  }

  // 2. Priority 1: Jammu & Kashmir Ground & Regional News (core regional focus)
  const isJk =
    Boolean(district && district.trim().length > 0) ||
    cat.includes('local') ||
    cat.includes('problem') ||
    /\b(srinagar|kashmir|jammu|doda|kishtwar|ramban|bhaderwah|banihal|rajouri|poonch|anantnag|baramulla|pulwama|kupwara|shopian|kulgam|ganderbal|budgam|bandipora|reasi|udhampur|kathua|samba|leh|kargil|ladakh|j&k|dal lake|lal chowk|nh44|nh244|mughal road|zojila|sinthan)\b/i.test(combined);

  if (isJk) {
    return {
      priority: 'P1_JAMMU_KASHMIR',
      priorityScore: 100,
      priorityLabel: 'Priority 1: Jammu & Kashmir Regional Dispatch',
    };
  }

  // 3. Priority 2: National Breaking Accidents, Emergencies & Disasters
  const isNationalAccident =
    /\b(accident|bus plunges|train derail|derailment|collision|plane crash|helicopter crash|fire breaks out|massive blaze|landslide kills|building collapse|bridge collapse|died in accident|killed in crash|injured in mishap|cylinder blast|gas leak|floods kill|cyclone|boat capsizes|highway tragedy|rescue operation)\b/i.test(combined);

  if (isNationalAccident) {
    return {
      priority: 'P2_NATIONAL_ACCIDENTS',
      priorityScore: 90,
      priorityLabel: 'Priority 2: National Breaking Accident & Emergency',
    };
  }

  // Check if specifically International
  const isInternational =
    cat === 'international' ||
    cat.includes('international') ||
    cat.includes('global') ||
    cat.includes('world') ||
    combined.startsWith('international report') ||
    /\b(gaza|israel|palestine|white house|pentagon|united nations|un security council|biden|trump|putin|zelenskyy|kyiv|moscow|tehran|beijing|taiwan|bangladesh|nepal|sri lanka)\b/i.test(combined);

  if (isInternational) {
    return {
      priority: 'P4_INTERNATIONAL',
      priorityScore: 70,
      priorityLabel: 'Priority 4: International Wire Dispatch',
    };
  }

  // 4. Other National news
  const isNational =
    (cat.includes('national') && !cat.includes('international')) ||
    /\b(union cabinet|parliament|lok sabha|rajya sabha|supreme court|election commission|pmo|prime minister modi|new delhi|central government)\b/i.test(combined);

  if (isNational) {
    return {
      priority: 'P2_NATIONAL_ACCIDENTS',
      priorityScore: 80,
      priorityLabel: 'Priority 2: National Broadsheet Report',
    };
  }

  // Default to International
  return {
    priority: 'P4_INTERNATIONAL',
    priorityScore: 70,
    priorityLabel: 'Priority 4: International Wire Dispatch',
  };
}

const COMMERCIAL_SPAM_PATTERNS = [
  /\b(?:buy\s+now|order\s+now|click\s+here\s+to\s+buy|discount\s+code|coupon|affiliate\s+link|sponsored\s+post|cashback|promo\s+code)\b/i,
  /\b(?:casino|betting|slot\s+machine|crypto\s+airdrop|forex\s+trading\s+bot)\b/i,
];

const VALID_DATELINE_PATTERN = /^[A-Z\s&,-]{2,30}\s*—\s*/;

/**
 * Executes the full automated inspection on a synthesized news draft.
 */
export function runAutomaticAiChecks(input: {
  headline: string;
  summary: string;
  category: string;
  district?: string | null;
  claims?: string[];
  sourceUrl?: string;
  rawSourceTitle?: string;
  isAiRewritten?: boolean;
}): AiEvaluationReport {
  const reasons: string[] = [];
  const evaluatedAt = new Date().toISOString();

  const headline = (input.headline || '').trim();
  const summary = (input.summary || '').trim();
  const category = (input.category || '').trim();
  const claims = Array.isArray(input.claims) ? input.claims : [];

  // ==========================================
  // 1. QUALITY CHECK
  // ==========================================
  let qualityPassed = true;
  let qualityScore = 100;
  const qualityNotes: string[] = [];

  // Headline quality
  if (headline.length < 20) {
    qualityPassed = false;
    qualityScore -= 40;
    qualityNotes.push('Headline too short (<20 chars)');
  } else if (headline.length > 250) {
    qualityScore -= 10;
    qualityNotes.push('Headline excessively long (>250 chars)');
  }

  // Check headline is not screaming all-caps
  const headlineLetters = headline.replace(/[^A-Za-z]/g, '');
  if (headlineLetters.length > 10 && headlineLetters === headlineLetters.toUpperCase()) {
    qualityPassed = false;
    qualityScore -= 30;
    qualityNotes.push('Headline written in all-caps');
  }

  // Summary quality & depth (strip HTML tags and leading dateline before measuring)
  const plainSummary = summary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const bodyWithoutDateline = plainSummary.replace(/^(?:[A-Z][A-Z\s&.,'/-]{1,35})\s*(?:—|–|-|:)\s*/, '').trim();
  if (plainSummary.length < 150) {
    qualityPassed = false;
    qualityScore -= 50;
    qualityNotes.push('Summary content insufficient / 1-line stub (<150 chars)');
  }

  // Reject if body is just the headline repeated without actual reporting
  const normHeadCheck = headline.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normBodyCheck = bodyWithoutDateline.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (
    normHeadCheck &&
    normBodyCheck &&
    (normBodyCheck === normHeadCheck ||
      (normBodyCheck.includes(normHeadCheck) && normBodyCheck.length - normHeadCheck.length < 60))
  ) {
    qualityPassed = false;
    qualityScore -= 50;
    qualityNotes.push('Article body only repeats the headline without multi-paragraph reporting');
  }

  // Dateline check
  if (!VALID_DATELINE_PATTERN.test(summary)) {
    // Missing standard dateline
    qualityScore -= 15;
    qualityNotes.push('Missing authoritative uppercase dateline (e.g. SRINAGAR —)');
  }

  // Minimum sentences
  const sentenceCount = plainSummary.split(/[.?!]\s+/).filter(Boolean).length;
  if (sentenceCount < 2) {
    qualityPassed = false;
    qualityScore -= 30;
    qualityNotes.push('Summary has fewer than 2 sentences');
  }

  // Strict AI (Gemini) Originality & Transformation Guard
  if (input.isAiRewritten === false) {
    qualityPassed = false;
    qualityScore -= 50;
    qualityNotes.push('Story has not been rewritten by AI (Gemini touch required)');
  }

  if (input.rawSourceTitle) {
    const normRaw = input.rawSourceTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normHead = headline.toLowerCase().replace(/[^a-z0-9]/g, '');
    const rawWords = input.rawSourceTitle.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
    const headWords = new Set(headline.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3));
    const shared = rawWords.filter((w) => headWords.has(w)).length;
    const union = new Set([...rawWords, ...headWords]).size;
    const jaccard = union > 0 ? shared / union : 0;
    if (normRaw && (normHead === normRaw || (rawWords.length >= 4 && jaccard >= 0.8))) {
      qualityPassed = false;
      qualityScore -= 50;
      qualityNotes.push('Headline copies or closely mirrors raw wire source title');
    }
  }

  if (qualityScore < 70) {
    qualityPassed = false;
  }

  const qualityDetail: AiCheckDetail = {
    passed: qualityPassed,
    score: Math.max(0, qualityScore),
    details: qualityPassed
      ? 'Meets broadsheet journalism standards (headline, dateline, rich narrative)'
      : `Quality thresholds not met: ${qualityNotes.join('; ')}`,
  };

  if (!qualityPassed) {
    reasons.push(...qualityNotes);
  }

  // ==========================================
  // 2. COPYRIGHT & BRAND INTEGRITY CHECK
  // ==========================================
  let copyrightPassed = true;
  let copyrightScore = 100;
  const detectedCompetitors: string[] = [];

  const textToScan = `${headline} ${summary} ${claims.join(' ')}`;
  for (const outlet of COMPETITOR_OUTLETS) {
    const escaped = outlet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(textToScan)) {
      copyrightPassed = false;
      copyrightScore -= 50;
      detectedCompetitors.push(outlet);
    }
  }

  const copyrightDetail: AiCheckDetail = {
    passed: copyrightPassed,
    score: Math.max(0, copyrightScore),
    details: copyrightPassed
      ? '100% clean of external competitor bylines and wire attributions'
      : `Competitor media mentions detected: ${detectedCompetitors.join(', ')}`,
  };

  if (!copyrightPassed) {
    reasons.push(`Competitor attribution found: ${detectedCompetitors.join(', ')}`);
  }

  // ==========================================
  // 3. RELEVANCE & POLICY CHECK
  // ==========================================
  let relevancePassed = true;
  let relevanceScore = 100;
  const relevanceNotes: string[] = [];

  // Check commercial spam
  for (const pattern of COMMERCIAL_SPAM_PATTERNS) {
    if (pattern.test(headline) || pattern.test(summary)) {
      relevancePassed = false;
      relevanceScore = 0;
      relevanceNotes.push('Detected promotional / commercial spam keywords');
      break;
    }
  }

  // Check promotional fluff / non-important corporate business PR
  const importanceEval = evaluateNewsImportance(headline, summary, category);
  if (importanceEval.blockedAsFluff) {
    relevancePassed = false;
    relevanceScore = 0;
    relevanceNotes.push(
      importanceEval.reason || 'Low-priority business promotion or entertainment fluff (not public-interest news)'
    );
  }

  // Check category validity
  if (!category || category === 'Uncategorized') {
    relevanceScore -= 30;
    relevanceNotes.push('Category is unset or invalid');
  }

  if (relevanceScore < 70) {
    relevancePassed = false;
  }

  const relevanceDetail: AiCheckDetail = {
    passed: relevancePassed,
    score: Math.max(0, relevanceScore),
    details: relevancePassed
      ? 'Legitimate public interest news story matching editorial policy'
      : `Relevance checks failed: ${relevanceNotes.join('; ')}`,
  };

  if (!relevancePassed) {
    reasons.push(...relevanceNotes);
  }

  // ==========================================
  // FINAL DECISION & EDITORIAL PRIORITY
  // ==========================================
  const priorityInfo = detectEditorialPriority(headline, summary, category, input.district);
  const allPassed = qualityPassed && copyrightPassed && relevancePassed;

  return {
    passed: allPassed,
    decision: allPassed ? 'auto_approved' : 'manual_review_required',
    editorialPriority: priorityInfo.priority,
    priorityLabel: priorityInfo.priorityLabel,
    priorityScore: priorityInfo.priorityScore,
    checks: {
      quality: qualityDetail,
      copyright: copyrightDetail,
      relevance: relevanceDetail,
    },
    reasons,
    evaluatedAt,
  };
}
