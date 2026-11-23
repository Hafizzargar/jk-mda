import { Metadata } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { getBrandSettings } from '@/lib/brand';
import { SITE_URL } from '@/lib/config';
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

  const title =
    theater === 'iran' || theater === 'middle-east'
      ? `Middle East & Iran Conflict Map | ${brand.name}`
      : theater === 'ukraine'
      ? `Russia–Ukraine War Frontline & Territory Tracker | ${brand.name}`
      : `One Map: All Global Wars, Frontlines & Catastrophes | ${brand.name}`;

  const description =
    'Unified interactive global crisis map tracking active armed conflicts (Russia-Ukraine 1,200km contact line, Iran-US-Israel Middle East theater, Red Sea maritime chokepoints), missile strikes, natural disasters, and diplomatic summits.';

  const url = `${SITE_URL}/${lang}/war-tracker${theater ? `?theater=${theater}` : ''}`;

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      images: [
        {
          url: '/kcpjln-wide-banner.webp',
          width: 1200,
          height: 630,
          alt: 'Global Crisis & War Tracker - One Map All Wars',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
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

  return (
    <WarTrackerHub
      lang={lang}
      brandName={brand.name || 'KJCPL'}
      initialTheater={initialTheater}
    />
  );
}
