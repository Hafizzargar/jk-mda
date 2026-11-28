export const runtime = 'edge';

import { Metadata } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { getBrandSettings } from '@/lib/brand';
import { SITE_URL } from '@/lib/config';
import { safeJsonLd } from '@/lib/sanitize';
import { WarTrackerHub } from '@/components/war-tracker/WarTrackerHub';

export const revalidate = 7200; // 2-hour autonomous ISR refresh cycle

interface WarTrackerPageProps {
  params: Promise<{ lang: string }>;
  searchParams?: Promise<{ theater?: string }>;
}

export async function generateMetadata({ params, searchParams }: WarTrackerPageProps): Promise<Metadata> {
  const { lang } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const theater = resolvedSearchParams?.theater;

  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);
  const brandName = brand.name || 'KJCPL';

  const title =
    theater === 'iran' || theater === 'middle-east'
      ? 'Middle East & Iran Conflict Map: Live Missile Strikes & Escalation Tracker'
      : theater === 'ukraine'
      ? 'Russia–Ukraine War Frontline Map: Real-Time Combat & Territory Tracker'
      : theater === 'south-asia' || theater === 'india'
      ? 'South Asia & Himalayan Fronts: India–China LAC & Pak–Afghan Border Monitor'
      : theater === 'caucasus' || theater === 'armenia' || theater === 'azerbaijan'
      ? 'Armenia–Azerbaijan & Caucasus Conflict Map: Border Demarcation & Peace Tracker'
      : 'Live War Tracker: Interactive World Conflict Map, Strikes & Frontlines';

  const description =
    'Interactive world conflict and crisis monitor. Curated geographic tracking of active frontlines (Russia-Ukraine, Middle East, Red Sea, India-China Line of Actual Control, Durand Line, and South Caucasus demarcation), verified strike reports, and critical transit incidents compiled from published international news wires.';

  const canonicalUrl = `${SITE_URL}/en/war-tracker`;

  const keywords = [
    'live war tracker',
    'world war map',
    'live conflict map',
    'russia ukraine war live map',
    'middle east conflict tracker',
    'iran israel war map',
    'red sea shipping map',
    'india china lac map',
    'pakistan afghanistan border clashes',
    'durand line border conflict',
    'armenia azerbaijan border map',
    'south caucasus peace treaty',
    'global crisis monitor',
    'live frontlines map',
    'interactive war map',
    'international conflict dispatches',
    'one map all wars',
    'breaking war news map',
    'un news conflict reporting',
  ];

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    keywords,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: canonicalUrl,
        'x-default': canonicalUrl,
      },
    },
    robots: {
      index: true,
      follow: true,
      nocache: false,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      siteName: brandName,
      locale: 'en_US',
      images: [
        {
          url: '/kcpjln-wide-banner.webp',
          width: 1200,
          height: 630,
          alt: 'Live War Tracker: One Map All Wars - Global Crisis Monitor',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/kcpjln-wide-banner.webp'],
    },
  };
}

export default async function WarTrackerPage({ params, searchParams }: WarTrackerPageProps) {
  const { lang } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const th = resolvedSearchParams?.theater;
  const initialTheater =
    th === 'iran' || th === 'middle-east'
      ? 'middle-east'
      : th === 'americas' || th === 'usa'
      ? 'americas'
      : th === 'ukraine'
      ? 'ukraine'
      : th === 'red-sea'
      ? 'red-sea'
      : th === 'asia-pacific'
      ? 'asia-pacific'
      : 'world';

  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);
  const brandName = brand.name || 'KJCPL Information Network';

  // 1. Google Rich Results Schema: LiveBlogPosting (signals active live news event to Google)
  const liveBlogPostingSchema = {
    '@context': 'https://schema.org',
    '@type': 'LiveBlogPosting',
    headline: 'Live Global War Tracker & World Conflict Monitor',
    description:
      'Curated continuous tracking of armed conflicts, frontline engagements, and major international security developments compiled from published news agency dispatches and official briefings.',
    coverageStartTime: '2026-11-20T00:00:00Z',
    coverageEndTime: '2026-11-24T23:59:59Z',
    url: `${SITE_URL}/${lang}/war-tracker`,
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: brandName,
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/kjcpl-emblem.png`,
      },
    },
    about: [
      {
        '@type': 'Thing',
        name: 'Russia–Ukraine Armed Conflict',
        description:
          'Continuous tracking of military engagements, frontline shifts, and airspace security developments across Eastern Europe.',
        sameAs: 'https://en.wikipedia.org/wiki/Russo-Ukrainian_War',
      },
      {
        '@type': 'Thing',
        name: 'Middle East & Red Sea Maritime Conflict',
        description:
          'Real-time monitoring of missile launches, drone intercepts, and maritime transit security across the Middle East and Red Sea corridor.',
        sameAs: 'https://en.wikipedia.org/wiki/Red_Sea_crisis',
      },
    ],
  };

  // 2. Google Search Dataset & Map Action Schema
  const datasetSchema = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Curated Global Armed Conflicts & Critical Incidents Log',
    description:
      'Geocoded geographic dataset of active frontlines, verified strike locations, and maritime transit reports reviewed by KJCPL editors from public wire reporting.',
    url: `${SITE_URL}/${lang}/war-tracker`,
    license: 'https://creativecommons.org/licenses/by/4.0/',
    isAccessibleForFree: true,
    keywords: [
      'war tracker',
      'world war map',
      'conflict dispatches',
      'frontlines map',
      'international security reports',
    ],
    creator: {
      '@type': 'Organization',
      name: brandName,
      url: SITE_URL,
    },
    publisher: {
      '@type': 'Organization',
      name: brandName,
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/logo.png`,
      },
    },
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_URL}/api/war-tracker/feed`,
      },
    ],
    spatialCoverage: {
      '@type': 'Place',
      name: 'Global',
    },
    temporalCoverage: '2026-01-01/..',
  };

  // 3. BreadcrumbList Schema for Google Search snippet hierarchy
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: `${SITE_URL}/${lang}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'International Desk',
        item: `${SITE_URL}/${lang}/international`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Live War Tracker (One Map All Wars)',
        item: `${SITE_URL}/${lang}/war-tracker`,
      },
    ],
  };

  return (
    <>
      {/* Schema.org Structured Data for Top Google Search Ranking */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(liveBlogPostingSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(datasetSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbSchema) }}
      />

      <WarTrackerHub
        lang={lang}
        brandName={brandName}
        initialTheater={initialTheater}
      />
    </>
  );
}
