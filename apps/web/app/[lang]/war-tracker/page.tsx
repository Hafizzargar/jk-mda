import { Metadata } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { getBrandSettings } from '@/lib/brand';
import { SITE_URL } from '@/lib/config';
import { safeJsonLd } from '@/lib/sanitize';
import { WarTrackerHub } from '@/components/war-tracker/WarTrackerHub';

export const revalidate = 60; // 1-minute caching for fresh telemetry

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
      : 'Live War Tracker: Interactive World Conflict Map, Strikes & Frontlines';

  const description =
    'Real-time live war tracker and interactive world conflict map. Autonomous satellite and radar telemetry tracking active frontlines (Russia-Ukraine 1,200km line of contact, Iran-US-Israel Middle East theater, Red Sea shipping chokepoints), hypersonic missile strikes, ship crashes, and disaster zones.';

  const canonicalUrl = `${SITE_URL}/en/war-tracker`;

  const keywords = [
    'live war tracker',
    'world war map',
    'live conflict map',
    'russia ukraine war live map',
    'middle east conflict tracker',
    'iran israel war map',
    'red sea missile tracker',
    'global crisis monitor',
    'live frontlines map',
    'interactive war map',
    'ship collisions live tracker',
    'plane emergencies radar',
    'one map all wars',
    'satellite conflict telemetry',
    'breaking war news map',
    'drone strikes live radar',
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
      'Continuous autonomous satellite and radar tracking of armed conflicts, frontline combat, hypersonic missile trajectories, maritime shipping strikes, and aviation emergencies worldwide.',
    coverageStartTime: '2026-11-19T00:00:00Z',
    coverageEndTime: '2026-11-23T23:59:59Z',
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
        '@type': 'Event',
        name: 'Russia–Ukraine Armed Conflict',
        startDate: '2022-02-24',
        location: {
          '@type': 'Place',
          name: 'Eastern Europe / Ukraine',
        },
      },
      {
        '@type': 'Event',
        name: 'Middle East & Red Sea Maritime Conflict',
        startDate: '2023-10-07',
        location: {
          '@type': 'Place',
          name: 'Middle East / Red Sea',
        },
      },
    ],
  };

  // 2. Google Search Dataset & Map Action Schema
  const datasetSchema = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Real-Time Global Armed Conflicts & Critical Incidents Telemetry',
    description:
      'Geocoded geographic dataset of active frontlines, missile strike arcs, maritime vessel collisions, and aviation emergencies updated continuously.',
    url: `${SITE_URL}/${lang}/war-tracker`,
    keywords: [
      'war tracker',
      'world war map',
      'frontlines telemetry',
      'ballistic trajectories',
      'maritime casualties',
    ],
    creator: {
      '@type': 'Organization',
      name: brandName,
    },
    spatialCoverage: {
      '@type': 'Place',
      name: 'Global',
    },
    temporalCoverage: '2026-11-19/2026-11-23',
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
