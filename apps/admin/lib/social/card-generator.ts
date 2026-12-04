import React from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePublicImageUrl } from './instagram';
import { resolveEditorialScopeAndDateline, LEADING_DATELINE_REGEX } from './dateline-helper';
import { getOfficialSiteUrl } from './constants';

export type NewsCardTemplateType = 'warning' | 'breaking' | 'civic' | 'standard';

export interface SocialCardOptions {
  title: string;
  category?: string | null;
  district?: string | null;
  imageUrl?: string | null;
  date?: string | null;
  articleId?: string | null;
  content?: string | null;
  excerpt?: string | null;
  templateType?: NewsCardTemplateType | 'auto';
  colorTheme?: string | null;
  logoUrl?: string | null;
  websiteDomain?: string | null;
}

/**
 * Automatically detects whether an article is a Warning, Breaking, Civic, or Standard report.
 * Tailored specifically for Jammu & Kashmir weather, highway alerts, advisories, and broadsheet news.
 */
export function detectNewsCardTemplate(title: string, category?: string | null): NewsCardTemplateType {
  const text = `${title} ${category || ''}`.toLowerCase();

  const warningKeywords = [
    'warning',
    'alert',
    'advisory',
    'caution',
    'danger',
    'avalanche',
    'cloudburst',
    'landslide',
    'snowfall',
    'heavy rain',
    'flash flood',
    'flood',
    'shooting stones',
    'highway closed',
    'highway shut',
    'highway blocked',
    'traffic blocked',
    'traffic suspended',
    'blocked',
    'stranded',
    'evacuate',
    'strike',
    'curfew',
    'shutdown',
  ];

  const breakingKeywords = [
    'breaking',
    'urgent',
    'just in',
    'killed',
    'injured',
    'dead',
    'death toll',
    'massive fire',
    'blast',
    'accident',
    'bus plunges',
    'encounter',
    'militant',
    'arrested',
    'collapsed',
    'seized',
  ];

  const civicKeywords = [
    'civic',
    'hospital',
    'doctors',
    'scheme',
    'bridge',
    'inaugurate',
    'tunnel',
    'railway',
    'exam',
    'education',
    'university',
    'election',
    'budget',
    'governance',
    'dc ',
    'deputy commissioner',
  ];

  if (warningKeywords.some((kw) => text.includes(kw))) {
    return 'warning';
  }

  if (breakingKeywords.some((kw) => text.includes(kw))) {
    return 'breaking';
  }

  if (civicKeywords.some((kw) => text.includes(kw))) {
    return 'civic';
  }

  return 'standard';
}

/**
 * Format story body content for social media captions and posts.
 * Strips HTML tags, entities, and produces clean journalistic paragraphs.
 */
export function formatSocialStoryContent(
  content?: string | null,
  excerpt?: string | null,
  maxChars = 1200,
  stripLeadingDateline = false
): string {
  let raw =
    content && content.trim().length > (excerpt?.trim().length || 0)
      ? content
      : excerpt || '';

  if (!raw || typeof raw !== 'string') {
    return '';
  }

  let clean = raw
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/p>|<\/div>|<br\s*\/?>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Strip any legacy or hallucinated leading dateline (e.g. "CHENAB VALLEY — ", "SRINAGAR — ")
  // when requested for social broadcasting
  if (stripLeadingDateline) {
    clean = clean.replace(LEADING_DATELINE_REGEX, '').trim();
  }

  if (clean.length <= maxChars) {
    return clean;
  }

  const truncated = clean.slice(0, maxChars);
  const lastPeriod = truncated.lastIndexOf('. ');
  if (lastPeriod > maxChars * 0.6) {
    return truncated.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = truncated.lastIndexOf(' ');
  return `${truncated.slice(0, lastSpace > 0 ? lastSpace : maxChars).trim()}...`;
}

/**
 * Format dateline for broadsheet card (e.g. "25 NOV 2026")
 */
export function formatDateline(dateStr?: string | null): string {
  if (!dateStr) {
    return new Date()
      .toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
      .toUpperCase();
  }

  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      return new Date()
        .toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
        .toUpperCase();
    }
    return d
      .toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
      .toUpperCase();
  } catch {
    return 'KJCPL NEWSROOM';
  }
}

export interface ColorPaletteConfig {
  name: string;
  accentColor: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  taglineColor: string;
  bannerBorderColor: string;
  ambientGlowColor: string;
  meshBackground: string;
  overlayGradient: string;
}

export const DYNAMIC_CARD_PALETTES: ColorPaletteConfig[] = [
  // 1. Cyber Emerald & Mint (Civic / Environment / Nature / Agriculture)
  {
    name: 'emerald',
    accentColor: '#34d399',
    badgeBg: '#047857',
    badgeBorder: 'rgba(52, 211, 153, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#6ee7b7',
    bannerBorderColor: 'rgba(16, 185, 129, 0.6)',
    ambientGlowColor: 'rgba(16, 185, 129, 0.35)',
    meshBackground: 'linear-gradient(135deg, #021a12 0%, #063826 40%, #03150e 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(2, 22, 16, 0.94) 0%, rgba(2, 22, 16, 0.45) 25%, rgba(2, 22, 16, 0.35) 45%, rgba(2, 18, 13, 0.96) 75%, rgba(1, 10, 7, 1) 100%)',
  },
  // 2. Midnight Royal Sapphire & Cyan (National / Governance / Fast Wire)
  {
    name: 'sapphire',
    accentColor: '#38bdf8',
    badgeBg: '#0284c7',
    badgeBorder: 'rgba(56, 189, 248, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#7dd3fc',
    bannerBorderColor: 'rgba(56, 189, 248, 0.6)',
    ambientGlowColor: 'rgba(14, 165, 233, 0.35)',
    meshBackground: 'linear-gradient(135deg, #030d22 0%, #08204d 40%, #020815 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(3, 13, 34, 0.94) 0%, rgba(3, 13, 34, 0.45) 25%, rgba(3, 13, 34, 0.35) 45%, rgba(2, 8, 22, 0.96) 75%, rgba(1, 4, 12, 1) 100%)',
  },
  // 3. Deep Amethyst & Electric Violet (Culture / Cinema / Lifestyle / Features)
  {
    name: 'violet',
    accentColor: '#c084fc',
    badgeBg: '#7c3aed',
    badgeBorder: 'rgba(192, 132, 252, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#d8b4fe',
    bannerBorderColor: 'rgba(147, 51, 234, 0.6)',
    ambientGlowColor: 'rgba(147, 51, 234, 0.35)',
    meshBackground: 'linear-gradient(135deg, #130424 0%, #290b4d 40%, #0c0217 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(19, 4, 36, 0.94) 0%, rgba(19, 4, 36, 0.45) 25%, rgba(19, 4, 36, 0.35) 45%, rgba(12, 2, 23, 0.96) 75%, rgba(6, 1, 12, 1) 100%)',
  },
  // 4. Crimson Ruby & Coral (Breaking / High Alert / Fast News)
  {
    name: 'crimson',
    accentColor: '#fb7185',
    badgeBg: '#be123c',
    badgeBorder: 'rgba(251, 113, 133, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#fda4af',
    bannerBorderColor: 'rgba(225, 29, 72, 0.6)',
    ambientGlowColor: 'rgba(225, 29, 72, 0.35)',
    meshBackground: 'linear-gradient(135deg, #20040a 0%, #460917 40%, #150206 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(32, 4, 10, 0.94) 0%, rgba(32, 4, 10, 0.45) 25%, rgba(32, 4, 10, 0.35) 45%, rgba(20, 2, 6, 0.96) 75%, rgba(10, 1, 3, 1) 100%)',
  },
  // 5. Sunset Amber & Gold (Public Advisory / Weather / Caution)
  {
    name: 'amber',
    accentColor: '#fbbf24',
    badgeBg: '#d97706',
    badgeBorder: 'rgba(251, 191, 36, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#fde68a',
    bannerBorderColor: 'rgba(245, 158, 11, 0.6)',
    ambientGlowColor: 'rgba(245, 158, 11, 0.35)',
    meshBackground: 'linear-gradient(135deg, #220f03 0%, #4d2307 40%, #160a02 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(34, 15, 3, 0.94) 0%, rgba(34, 15, 3, 0.45) 25%, rgba(34, 15, 3, 0.35) 45%, rgba(22, 10, 2, 0.96) 75%, rgba(11, 5, 1, 1) 100%)',
  },
  // 6. Abyssal Ocean Teal (Economy / Trade / Horticulture / Global)
  {
    name: 'teal',
    accentColor: '#2dd4bf',
    badgeBg: '#0f766e',
    badgeBorder: 'rgba(45, 212, 191, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#5eead4',
    bannerBorderColor: 'rgba(20, 184, 166, 0.6)',
    ambientGlowColor: 'rgba(20, 184, 166, 0.35)',
    meshBackground: 'linear-gradient(135deg, #021a1b 0%, #063739 40%, #011213 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(2, 26, 27, 0.94) 0%, rgba(2, 26, 27, 0.45) 25%, rgba(2, 26, 27, 0.35) 45%, rgba(1, 17, 18, 0.96) 75%, rgba(1, 9, 10, 1) 100%)',
  },
  // 7. Electric Neon Cyan (Modern Broadsheet / Youth Fast Wire)
  {
    name: 'cyan',
    accentColor: '#22d3ee',
    badgeBg: '#0891b2',
    badgeBorder: 'rgba(34, 211, 238, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#67e8f9',
    bannerBorderColor: 'rgba(6, 182, 212, 0.6)',
    ambientGlowColor: 'rgba(6, 182, 212, 0.35)',
    meshBackground: 'linear-gradient(135deg, #021722 0%, #07354c 40%, #011018 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(2, 23, 34, 0.94) 0%, rgba(2, 23, 34, 0.45) 25%, rgba(2, 23, 34, 0.35) 45%, rgba(1, 15, 23, 0.96) 75%, rgba(1, 8, 12, 1) 100%)',
  },
  // 8. Sunset Copper & Orange (Special Investigations / Exclusive)
  {
    name: 'copper',
    accentColor: '#fb923c',
    badgeBg: '#c2410c',
    badgeBorder: 'rgba(251, 146, 60, 0.7)',
    badgeText: '#ffffff',
    taglineColor: '#fdba74',
    bannerBorderColor: 'rgba(234, 88, 12, 0.6)',
    ambientGlowColor: 'rgba(234, 88, 12, 0.35)',
    meshBackground: 'linear-gradient(135deg, #210d04 0%, #491f0a 40%, #170902 100%)',
    overlayGradient:
      'linear-gradient(180deg, rgba(33, 13, 4, 0.94) 0%, rgba(33, 13, 4, 0.45) 25%, rgba(33, 13, 4, 0.35) 45%, rgba(21, 9, 2, 0.96) 75%, rgba(11, 4, 1, 1) 100%)',
  },
];

interface TemplateThemeConfig extends ColorPaletteConfig {
  badgeLabel: string;
  tagline: string;
  hazardBar?: boolean;
}

function selectPalette(
  template: NewsCardTemplateType,
  title: string,
  explicitTheme?: string | null
): ColorPaletteConfig {
  if (explicitTheme && explicitTheme.toLowerCase() === 'random') {
    const randIndex = Math.floor(Math.random() * DYNAMIC_CARD_PALETTES.length);
    return DYNAMIC_CARD_PALETTES[randIndex];
  }
  if (explicitTheme) {
    const found = DYNAMIC_CARD_PALETTES.find(
      (p) => p.name === explicitTheme.toLowerCase()
    );
    if (found) return found;
  }
  if (template === 'warning') {
    return DYNAMIC_CARD_PALETTES.find((p) => p.name === 'amber')!;
  }
  if (template === 'breaking') {
    return DYNAMIC_CARD_PALETTES.find((p) => p.name === 'crimson')!;
  }
  if (template === 'civic') {
    return DYNAMIC_CARD_PALETTES.find((p) => p.name === 'emerald')!;
  }

  // Standard template: deterministic hash on title so each article gets a unique vibrant theme
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash << 5) - hash + title.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash) % DYNAMIC_CARD_PALETTES.length;
  return DYNAMIC_CARD_PALETTES[idx];
}

function getTemplateTheme(
  template: NewsCardTemplateType,
  title: string,
  colorTheme?: string | null
): TemplateThemeConfig {
  const palette = selectPalette(template, title, colorTheme);

  switch (template) {
    case 'warning':
      return {
        ...palette,
        badgeLabel: '⚠️ URGENT ADVISORY',
        tagline: 'PUBLIC SAFETY & EMERGENCY DESK',
        hazardBar: true,
      };
    case 'breaking':
      return {
        ...palette,
        badgeLabel: '🚨 BREAKING NEWS',
        tagline: 'JAMMU & KASHMIR FAST WIRE',
        hazardBar: false,
      };
    case 'civic':
      return {
        ...palette,
        badgeLabel: '🏛️ CIVIC DISPATCH',
        tagline: 'REGIONAL GOVERNANCE & VOICES',
        hazardBar: false,
      };
    case 'standard':
    default:
      return {
        ...palette,
        badgeLabel: '● VERIFIED REPORT',
        tagline: 'JAMMU & KASHMIR BROADSHEET',
        hazardBar: false,
      };
  }
}

/**
 * Constructs the React element tree for the 1080x1080 KJCPL Branded News Card
 * using pure React.createElement for zero-transpilation compatibility.
 */
export function renderSocialCardElement(options: SocialCardOptions): React.ReactElement {
  const {
    title,
    category,
    district,
    imageUrl,
    date,
    templateType,
    colorTheme,
    logoUrl,
    websiteDomain,
  } = options;
  const cleanTitle = (title || 'KJCPL News Network Report').trim();
  const editorial = resolveEditorialScopeAndDateline({
    title: cleanTitle,
    category,
    district,
    content: options.content,
  });
  const districtLabel = editorial.cardDistrict;

  // Check if the image is from the hardcoded thematic stock library
  const isThematicStockPhoto = Boolean(
    imageUrl &&
    typeof imageUrl === 'string' &&
    (imageUrl.includes('/article-images/doda/') ||
     imageUrl.includes('/article-images/kishtwar/') ||
     imageUrl.includes('/article-images/jammu/') ||
     imageUrl.includes('/article-images/rajouri/') ||
     imageUrl.includes('/article-images/poonch/') ||
     imageUrl.includes('/article-images/kashmir/') ||
     imageUrl.includes('/article-images/ladakh/') ||
     imageUrl.includes('/article-images/accident/') ||
     imageUrl.includes('/article-images/fire/') ||
     imageUrl.includes('/article-images/war/') ||
     imageUrl.includes('/images/diplomacy/') ||
     imageUrl.includes('photo-1585829365295') ||
     imageUrl.includes('photo-1529107386315') ||
     imageUrl.includes('photo-1579783900882'))
  );

  // Check if an explicit, real photo was manually uploaded or linked by the user
  const hasExplicitImage = Boolean(
    imageUrl &&
    typeof imageUrl === 'string' &&
    imageUrl.trim() &&
    !isThematicStockPhoto
  );

  const rawDomain = (websiteDomain || 'kjcpl.site')
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const cleanDomain = (!rawDomain || rawDomain.includes('kjcpl') || rawDomain.includes('kjin') || rawDomain.includes('vercel') || rawDomain.includes('localhost'))
    ? 'kjcpl.site'
    : rawDomain;

  // =========================================================================
  // NO-IMAGE TEMPLATE: Broadsheet Dual-Tone Editorial Layout (Matching Screenshots 3 & 4)
  // =========================================================================
  if (!hasExplicitImage) {
    const categoryName = (category || (editorial.scope === 'International' ? 'International' : editorial.scope === 'National' ? 'National' : 'Local News')).trim().toUpperCase();
    const datelineStr = formatDateline(date);
    const scopeWire = editorial.scope === 'International' ? 'GLOBAL WIRE' : editorial.scope === 'National' ? 'NATIONAL WIRE' : `${(districtLabel || 'REGIONAL').toUpperCase()} WIRE`;

    return React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          width: '1080px',
          height: '1080px',
          backgroundColor: '#0B192C', // Deep navy top
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          overflow: 'hidden',
          position: 'relative',
        },
      },
      // 1. TOP SECTION: Deep Navy Header with Masthead & Sun Vector Graphic (420px height)
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '420px',
            backgroundColor: '#0B192C',
            padding: '48px 56px 0 56px',
            position: 'relative',
          },
        },
        // Top Masthead Bar
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              zIndex: 10,
            },
          },
          // Left: Brand Emblem & KJCPL NEWS
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '14px' } },
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  backgroundColor: '#e11d48',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '28px',
                },
              },
              'K'
            ),
            React.createElement(
              'div',
              { style: { display: 'flex', flexDirection: 'column' } },
              React.createElement(
                'span',
                {
                  style: {
                    fontSize: '24px',
                    fontWeight: 900,
                    letterSpacing: '0.12em',
                    color: '#ffffff',
                    textTransform: 'uppercase',
                  },
                },
                'KJCPL NEWS'
              ),
              React.createElement(
                'span',
                {
                  style: {
                    fontSize: '11px',
                    letterSpacing: '0.18em',
                    color: '#94a3b8',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                  },
                },
                'JOURNALISTIC FIELD PRESS'
              )
            )
          ),
          // Right: Verified Report Badge
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                border: '1.5px solid rgba(255, 255, 255, 0.25)',
                color: '#ffffff',
                padding: '8px 20px',
                borderRadius: '9999px',
                fontSize: '12px',
                fontWeight: 800,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
              },
            },
            'VERIFIED REPORT'
          )
        ),
        // Vector Sun & Waves Illustration in Top Center
        React.createElement(
          'div',
          {
            style: {
              position: 'absolute',
              bottom: '-20px',
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '320px',
              height: '320px',
            },
          },
          // Sun Outer Ring
          React.createElement('div', {
            style: {
              position: 'absolute',
              width: '260px',
              height: '260px',
              borderRadius: '9999px',
              border: '2px solid rgba(245, 158, 11, 0.35)',
            },
          }),
          // Golden Sun Disk
          React.createElement('div', {
            style: {
              position: 'absolute',
              width: '180px',
              height: '180px',
              borderRadius: '9999px',
              backgroundColor: '#f59e0b',
              boxShadow: '0 0 60px rgba(245, 158, 11, 0.5)',
            },
          }),
          // Geometric Waves Silhouette
          React.createElement(
            'svg',
            {
              width: '320',
              height: '100',
              viewBox: '0 0 320 100',
              fill: '#0B192C',
              style: {
                position: 'absolute',
                bottom: '10px',
              },
            },
            React.createElement('path', {
              d: 'M0,40 Q80,10 160,40 T320,40 L320,100 L0,100 Z',
              fill: '#0B192C',
            })
          )
        )
      ),

      // 2. BOTTOM SECTION: Off-White Broadsheet Panel (660px height)
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '660px',
            backgroundColor: '#FAF8F5',
            padding: '48px 56px 48px 56px',
            justifyContent: 'space-between',
            position: 'relative',
          },
        },
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column' } },
          // Red Accent Line + Category Name
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                marginBottom: '24px',
              },
            },
            React.createElement('div', {
              style: {
                width: '36px',
                height: '4px',
                backgroundColor: '#dc2626',
                borderRadius: '2px',
              },
            }),
            React.createElement(
              'span',
              {
                style: {
                  fontSize: '15px',
                  fontWeight: 900,
                  letterSpacing: '0.18em',
                  color: '#dc2626',
                  textTransform: 'uppercase',
                },
              },
              categoryName
            )
          ),
          // Big Bold Authoritative Broadsheet Serif Headline
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                fontSize:
                  cleanTitle.length > 120
                    ? '38px'
                    : cleanTitle.length > 85
                    ? '44px'
                    : '50px',
                fontWeight: 900,
                lineHeight: 1.25,
                color: '#0F172A',
                fontFamily: 'Georgia, Cambria, "Times New Roman", Times, serif',
                maxHeight: '360px',
                overflow: 'hidden',
              },
            },
            cleanTitle
          )
        ),

        // Bottom Footer Bar
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              marginTop: 'auto',
            },
          },
          // Divider Line
          React.createElement('div', {
            style: {
              width: '100%',
              height: '1.5px',
              backgroundColor: '#cbd5e1',
              marginBottom: '24px',
            },
          }),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
              },
            },
            // Dateline & Scope Wire
            React.createElement(
              'span',
              {
                style: {
                  fontSize: '14px',
                  fontWeight: 800,
                  letterSpacing: '0.1em',
                  color: '#475569',
                  textTransform: 'uppercase',
                },
              },
              `${datelineStr} • ${scopeWire}`
            ),
            // Read on KJCPL.SITE Button
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: '#0F172A',
                  color: '#ffffff',
                  padding: '12px 28px',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: 900,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                },
              },
              `READ ON ${cleanDomain.toUpperCase()} →`
            )
          )
        )
      )
    );
  }

  let bgImage = resolvePublicImageUrl(imageUrl, {
    title: cleanTitle,
    category,
    district: districtLabel || district,
    id: options.articleId || undefined,
    content: options.content,
    excerpt: options.excerpt,
  });
  if (bgImage && bgImage.startsWith('/')) {
    const siteUrl = getOfficialSiteUrl();
    bgImage = `${siteUrl}${bgImage}`;
  }

  const dateline = formatDateline(date);
  const categoryLabel = (category || (editorial.scope === 'International' ? 'International' : editorial.scope === 'National' ? 'National' : 'Special Report')).trim().toUpperCase();

  const resolvedTemplate: NewsCardTemplateType =
    !templateType || templateType === 'auto'
      ? detectNewsCardTemplate(cleanTitle, category)
      : templateType;

  const theme = getTemplateTheme(resolvedTemplate, cleanTitle, colorTheme);
  if (editorial.scope === 'International' || editorial.scope === 'National') {
    theme.tagline = editorial.cardTagline;
  }



  const children: React.ReactNode[] = [];

  // 1. Dynamic Ambient Radial Glows (adds atmospheric depth to background)
  children.push(
    React.createElement('div', {
      key: 'ambient-glow-top',
      style: {
        position: 'absolute',
        top: '-140px',
        right: '-140px',
        width: '650px',
        height: '650px',
        borderRadius: '9999px',
        background: `radial-gradient(circle, ${theme.ambientGlowColor} 0%, rgba(0, 0, 0, 0) 70%)`,
        opacity: 0.8,
        display: 'flex',
      },
    }),
    React.createElement('div', {
      key: 'ambient-glow-bottom',
      style: {
        position: 'absolute',
        bottom: '80px',
        left: '-140px',
        width: '580px',
        height: '580px',
        borderRadius: '9999px',
        background: `radial-gradient(circle, ${theme.ambientGlowColor} 0%, rgba(0, 0, 0, 0) 70%)`,
        opacity: 0.55,
        display: 'flex',
      },
    })
  );

  // 2. Background image (if present)
  if (bgImage) {
    children.push(
      React.createElement('img', {
        key: 'bg-img',
        src: bgImage,
        alt: cleanTitle,
        width: 1080,
        height: 1080,
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
        },
      })
    );
  }

  // 3. Layered contrast gradient scrim
  children.push(
    React.createElement('div', {
      key: 'scrim',
      style: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        background: theme.overlayGradient,
      },
    })
  );

  // 4. Warning hazard accent bar
  if (theme.hazardBar) {
    children.push(
      React.createElement('div', {
        key: 'hazard-bar',
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '8px',
          display: 'flex',
          backgroundColor: '#f59e0b',
          boxShadow: '0 0 20px rgba(245, 158, 11, 0.8)',
        },
      })
    );
  }

  // 5. Masthead Top Bar with Official Logo & Verified Brand
  const hasCustomLogo = Boolean(logoUrl && !logoUrl.includes('kjcpl-emblem.png'));
  const mastheadLeft = React.createElement(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
    hasCustomLogo
      ? React.createElement('img', {
          key: 'logo-img',
          src: logoUrl || `${getOfficialSiteUrl()}/kjcpl-emblem.png`,
          width: 58,
          height: 58,
          alt: 'KJCPL Emblem',
          style: {
            width: '58px',
            height: '58px',
            borderRadius: '16px',
            objectFit: 'contain',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            padding: '4px',
            border: `1.5px solid ${theme.bannerBorderColor}`,
            boxShadow: `0 8px 24px ${theme.bannerBorderColor}`,
          },
        })
      : React.createElement(
          'div',
          {
            key: 'logo-img',
            className: 'kjcpl-emblem',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '58px',
              height: '58px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '32px',
              fontFamily: 'sans-serif',
              border: `1.5px solid ${theme.bannerBorderColor}`,
              boxShadow: `0 8px 24px ${theme.bannerBorderColor}`,
            },
          },
          'K'
        ),
    React.createElement(
      'div',
      { style: { display: 'flex', flexDirection: 'column' } },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        React.createElement(
          'span',
          {
            style: {
              fontSize: '26px',
              fontWeight: 900,
              letterSpacing: '0.12em',
              color: '#ffffff',
              textTransform: 'uppercase',
            },
          },
          'KJCPL NEWS'
        ),
        React.createElement(
          'svg',
          {
            width: '16',
            height: '16',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: '#38bdf8',
            strokeWidth: '3.5',
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
          React.createElement('polyline', { points: '20 6 9 17 4 12' })
        )
      ),
      React.createElement(
        'span',
        {
          style: {
            fontSize: '12px',
            letterSpacing: '0.22em',
            color: theme.taglineColor,
            fontWeight: 700,
            textTransform: 'uppercase',
          },
        },
        theme.tagline
      )
    )
  );

  const mastheadRightBadges: React.ReactNode[] = [
    React.createElement(
      'div',
      {
        key: 'badge-website',
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          border: `1.5px solid ${theme.bannerBorderColor}`,
          color: '#ffffff',
          padding: '8px 18px',
          borderRadius: '9999px',
          fontSize: '13px',
          fontWeight: 800,
          letterSpacing: '0.08em',
          boxShadow: `0 4px 16px rgba(0, 0, 0, 0.4)`,
        },
      },
      React.createElement('span', { style: { color: theme.accentColor } }, '🌐'),
      React.createElement('span', null, cleanDomain)
    ),
    React.createElement(
      'div',
      {
        key: 'badge-main',
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          backgroundColor: theme.badgeBg,
          border: `1.5px solid ${theme.badgeBorder}`,
          color: theme.badgeText,
          padding: '8px 20px',
          borderRadius: '9999px',
          fontSize: '13px',
          fontWeight: 800,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          boxShadow: `0 4px 16px ${theme.badgeBorder}`,
        },
      },
      theme.badgeLabel
    ),
  ];

  if (districtLabel) {
    mastheadRightBadges.push(
      React.createElement(
        'div',
        {
          key: 'badge-district',
          style: {
            display: 'flex',
            alignItems: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            border: `1.5px solid ${theme.bannerBorderColor}`,
            color: theme.accentColor,
            padding: '8px 18px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          },
        },
        `📍 ${districtLabel}`
      )
    );
  }

  const mastheadRight = React.createElement(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
    ...mastheadRightBadges
  );

  children.push(
    React.createElement(
      'div',
      {
        key: 'top-masthead',
        style: {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          padding: '48px 56px 24px 56px',
        },
      },
      mastheadLeft,
      mastheadRight
    )
  );

  // 6. Lower Headline Card & Call-To-Action
  const categoryAccent = React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '20px',
      },
    },
    React.createElement('div', {
      style: {
        width: '44px',
        height: '5px',
        backgroundColor: theme.accentColor,
        borderRadius: '4px',
        boxShadow: `0 0 12px ${theme.accentColor}`,
      },
    }),
    React.createElement(
      'span',
      {
        style: {
          fontSize: '16px',
          fontWeight: 800,
          letterSpacing: '0.16em',
          color: theme.accentColor,
          textTransform: 'uppercase',
        },
      },
      `[ ${categoryLabel} ]`
    )
  );

  const headlineText = React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        fontSize:
          cleanTitle.length > 120
            ? '40px'
            : cleanTitle.length > 85
            ? '46px'
            : '52px',
        fontWeight: 900,
        lineHeight: 1.22,
        color: '#ffffff',
        marginBottom: '32px',
        textShadow: '0 4px 24px rgba(0, 0, 0, 0.98)',
      },
    },
    cleanTitle
  );

  const footerBar = React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        paddingTop: '24px',
        borderTop: '1px solid rgba(255, 255, 255, 0.16)',
      },
    },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          color: '#cbd5e1',
          fontSize: '15px',
          fontWeight: 700,
          letterSpacing: '0.08em',
        },
      },
      React.createElement('span', null, `📅 ${dateline}`),
      React.createElement('span', { style: { color: '#64748b' } }, '•'),
      React.createElement('span', null, districtLabel ? `📍 ${districtLabel}` : 'JAMMU & KASHMIR')
    ),
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '10px 24px',
          borderRadius: '12px',
          backgroundColor: theme.badgeBg,
          border: `1.5px solid ${theme.accentColor}`,
          color: '#ffffff',
          fontSize: '16px',
          fontWeight: 900,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          boxShadow: `0 4px 20px ${theme.bannerBorderColor}`,
        },
      },
      React.createElement(
        'span',
        { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
        'READ FULL STORY',
        React.createElement(
          'svg',
          {
            width: '16',
            height: '16',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: '2.5',
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
          React.createElement('line', { x1: '5', y1: '12', x2: '19', y2: '12' }),
          React.createElement('polyline', { points: '12 5 19 12 12 19' })
        )
      ),
      React.createElement('span', { style: { color: theme.accentColor } }, cleanDomain)
    )
  );

  children.push(
    React.createElement(
      'div',
      {
        key: 'headline-card',
        style: {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          marginTop: 'auto',
          padding: '40px 56px 56px 56px',
        },
      },
      categoryAccent,
      headlineText,
      footerBar
    )
  );

  // 7. Watermark in bottom corner
  children.push(
    React.createElement(
      'div',
      {
        key: 'watermark',
        style: {
          position: 'absolute',
          bottom: '14px',
          right: '56px',
          display: 'flex',
          fontSize: '11px',
          fontWeight: 700,
          letterSpacing: '0.18em',
          color: 'rgba(255, 255, 255, 0.35)',
          textTransform: 'uppercase',
        },
      },
      `${cleanDomain} • ${editorial.scope === 'International' ? 'Global News Network' : editorial.scope === 'National' ? 'National News Network' : 'Jammu & Kashmir News Network'}`
    )
  );

  return React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        width: '1080px',
        height: '1080px',
        backgroundColor: '#030712',
        backgroundImage: theme.meshBackground,
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      },
    },
    ...children
  );
}

/**
 * Returns a Next.js ImageResponse for the social news card.
 * Dynamically imports next/og to prevent webpack from resolving Node 'fs' in client bundles.
 */
export async function generateSocialCardResponse(options: SocialCardOptions): Promise<Response> {
  const { ImageResponse } = await import('next/og');
  const element = renderSocialCardElement(options);
  return new ImageResponse(element, {
    width: 1080,
    height: 1080,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
    },
  });
}

/**
 * Generates PNG buffer for the news card.
 */
export async function generateSocialCardBuffer(options: SocialCardOptions): Promise<Buffer> {
  const res = await generateSocialCardResponse(options);
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Resolves or uploads the KJCPL Branded News Card to Supabase Storage,
 * returning a publicly accessible HTTPS CDN URL that Meta Graph API can fetch reliably.
 */
export async function getOrUploadSocialCard(
  supabase: SupabaseClient,
  article: {
    id: string;
    title: string;
    slug?: string;
    image_url?: string | null;
    district?: string | null;
    category?: string | null;
    published_at?: string | null;
    content?: string | null;
    excerpt?: string | null;
  }
): Promise<string> {
  const siteUrl = getOfficialSiteUrl();
  const templateType = detectNewsCardTemplate(article.title, article.category);
  const dynamicCardUrl = `${siteUrl}/api/social/card?title=${encodeURIComponent(
    article.title
  )}&category=${encodeURIComponent(article.category || '')}&district=${encodeURIComponent(
    article.district || ''
  )}&date=${encodeURIComponent(article.published_at || '')}&image=${encodeURIComponent(
    article.image_url || ''
  )}&type=${encodeURIComponent(templateType)}`;

  try {
    const storagePath = `social-cards/${article.id}.png`;

    const cardBuffer = await generateSocialCardBuffer({
      title: article.title,
      category: article.category,
      district: article.district,
      imageUrl: article.image_url,
      date: article.published_at,
      articleId: article.id,
      content: article.content,
      excerpt: article.excerpt,
      templateType,
    });

    const { error: uploadError } = await supabase.storage
      .from('article-images')
      .upload(storagePath, cardBuffer, {
        contentType: 'image/png',
        upsert: true,
      });

    if (!uploadError) {
      const { data: urlData } = supabase.storage
        .from('article-images')
        .getPublicUrl(storagePath);

      if (urlData?.publicUrl) {
        return urlData.publicUrl;
      }
    } else {
      console.warn('[Social Card] Supabase upload failed, falling back:', uploadError.message);
    }
  } catch (err: any) {
    console.warn('[Social Card] Card generation or upload skipped:', err?.message);
  }

  if (siteUrl && !siteUrl.includes('localhost')) {
    return dynamicCardUrl;
  }

  return resolvePublicImageUrl(article.image_url, {
    title: article.title,
    category: article.category,
    district: article.district,
    id: article.id,
    content: article.content,
    excerpt: article.excerpt,
  });
}
