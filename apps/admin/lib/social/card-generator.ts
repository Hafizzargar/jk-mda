import React from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePublicImageUrl } from './instagram';

export type NewsCardTemplateType = 'warning' | 'breaking' | 'civic' | 'standard';

export interface SocialCardOptions {
  title: string;
  category?: string | null;
  district?: string | null;
  imageUrl?: string | null;
  date?: string | null;
  articleId?: string | null;
  templateType?: NewsCardTemplateType | 'auto';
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
  maxChars = 1200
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

interface TemplateThemeConfig {
  accentColor: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  badgeLabel: string;
  tagline: string;
  taglineColor: string;
  bannerBorderColor: string;
  overlayGradient: string;
  hazardBar?: boolean;
}

function getTemplateTheme(template: NewsCardTemplateType): TemplateThemeConfig {
  switch (template) {
    case 'warning':
      return {
        accentColor: '#f59e0b',
        badgeBg: '#dc2626',
        badgeBorder: 'rgba(245, 158, 11, 0.7)',
        badgeText: '#ffffff',
        badgeLabel: '⚠️ URGENT ADVISORY',
        tagline: 'PUBLIC SAFETY & EMERGENCY DESK',
        taglineColor: '#fbbf24',
        bannerBorderColor: 'rgba(239, 68, 68, 0.6)',
        overlayGradient:
          'linear-gradient(180deg, rgba(30, 10, 10, 0.94) 0%, rgba(15, 7, 7, 0.5) 25%, rgba(15, 7, 7, 0.4) 45%, rgba(15, 7, 7, 0.96) 75%, rgba(10, 4, 4, 1) 100%)',
        hazardBar: true,
      };
    case 'breaking':
      return {
        accentColor: '#ef4444',
        badgeBg: '#b91c1c',
        badgeBorder: 'rgba(239, 68, 68, 0.8)',
        badgeText: '#ffffff',
        badgeLabel: '🚨 BREAKING NEWS',
        tagline: 'JAMMU & KASHMIR FAST WIRE',
        taglineColor: '#f87171',
        bannerBorderColor: 'rgba(239, 68, 68, 0.7)',
        overlayGradient:
          'linear-gradient(180deg, rgba(20, 6, 6, 0.94) 0%, rgba(15, 5, 5, 0.45) 25%, rgba(15, 5, 5, 0.4) 45%, rgba(15, 5, 5, 0.96) 75%, rgba(8, 2, 2, 1) 100%)',
        hazardBar: false,
      };
    case 'civic':
      return {
        accentColor: '#10b981',
        badgeBg: '#047857',
        badgeBorder: 'rgba(52, 211, 153, 0.6)',
        badgeText: '#ffffff',
        badgeLabel: '🏛️ CIVIC DISPATCH',
        tagline: 'REGIONAL GOVERNANCE & VOICES',
        taglineColor: '#6ee7b7',
        bannerBorderColor: 'rgba(16, 185, 129, 0.5)',
        overlayGradient:
          'linear-gradient(180deg, rgba(6, 18, 14, 0.94) 0%, rgba(4, 14, 10, 0.45) 25%, rgba(4, 14, 10, 0.4) 45%, rgba(4, 14, 10, 0.96) 75%, rgba(2, 8, 6, 1) 100%)',
        hazardBar: false,
      };
    case 'standard':
    default:
      return {
        accentColor: '#38bdf8',
        badgeBg: '#0284c7',
        badgeBorder: 'rgba(56, 189, 248, 0.5)',
        badgeText: '#ffffff',
        badgeLabel: '● VERIFIED REPORT',
        tagline: 'JAMMU & KASHMIR BROADSHEET',
        taglineColor: '#38bdf8',
        bannerBorderColor: 'rgba(56, 189, 248, 0.4)',
        overlayGradient:
          'linear-gradient(180deg, rgba(3, 7, 18, 0.92) 0%, rgba(3, 7, 18, 0.45) 25%, rgba(3, 7, 18, 0.35) 45%, rgba(3, 7, 18, 0.95) 75%, rgba(3, 7, 18, 1) 100%)',
        hazardBar: false,
      };
  }
}

/**
 * Constructs the React element tree for the 1080x1080 KJCPL Branded News Card
 * using pure React.createElement for zero-transpilation compatibility.
 */
export function renderSocialCardElement(options: SocialCardOptions): React.ReactElement {
  const { title, category, district, imageUrl, date, templateType } = options;
  const bgImage = resolvePublicImageUrl(imageUrl);
  const dateline = formatDateline(date);
  const cleanTitle = (title || 'KJCPL News Network Report').trim();
  const categoryLabel = (category || 'Special Report').trim().toUpperCase();
  const districtLabel = district ? district.trim().toUpperCase() : null;

  const resolvedTemplate: NewsCardTemplateType =
    !templateType || templateType === 'auto'
      ? detectNewsCardTemplate(cleanTitle, category)
      : templateType;

  const theme = getTemplateTheme(resolvedTemplate);

  const children: React.ReactNode[] = [];

  // 1. Background image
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

  // 2. Layered contrast gradient scrim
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

  // 3. Warning hazard accent bar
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

  // 4. Masthead Top Bar
  const mastheadLeft = React.createElement(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '56px',
          height: '56px',
          borderRadius: '14px',
          backgroundColor: resolvedTemplate === 'warning' ? '#dc2626' : '#0284c7',
          color: '#ffffff',
          fontWeight: 900,
          fontSize: '32px',
          boxShadow: `0 8px 24px ${theme.bannerBorderColor}`,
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
            letterSpacing: '0.14em',
            color: '#f8fafc',
            textTransform: 'uppercase',
          },
        },
        'KJCPL NEWS'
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

  // 5. Lower Headline Card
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
        paddingTop: '22px',
        borderTop: '1px solid rgba(255, 255, 255, 0.16)',
      },
    },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          color: '#cbd5e1',
          fontSize: '15px',
          fontWeight: 700,
          letterSpacing: '0.08em',
        },
      },
      React.createElement('span', null, `📅 ${dateline}`),
      React.createElement('span', { style: { color: '#64748b' } }, '•'),
      React.createElement('span', null, 'KJCPL NEWSROOM')
    ),
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 18px',
          borderRadius: '8px',
          backgroundColor: 'rgba(255, 255, 255, 0.08)',
          border: `1px solid ${theme.bannerBorderColor}`,
          color: theme.accentColor,
          fontSize: '15px',
          fontWeight: 800,
          letterSpacing: '0.1em',
        },
      },
      React.createElement('span', null, '🌐 kjcpl.com')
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

  return React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        backgroundColor: '#030712',
        position: 'relative',
        fontFamily: 'sans-serif',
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
  }
): Promise<string> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://kjcpl.com').replace(/\/+$/, '');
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

  return resolvePublicImageUrl(article.image_url);
}
