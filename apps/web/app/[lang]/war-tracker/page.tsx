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
  const isIran = resolvedSearchParams?.theater === 'iran';

  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);

  const title = isIran
    ? `Iran–US–Israel Conflict: Key Strikes Interactive Map | ${brand.name}`
    : `Russia–Ukraine War Interactive Conflict & Territory Tracker | ${brand.name}`;

  const description = isIran
    ? 'Interactive timeline and strikes map tracking major engagements between Iran, Israel, and the United States across Tehran, Isfahan, Tel Aviv, Beirut, and the Strait of Hormuz from April 2024 to November 2026.'
    : 'Interactive tactical conflict map and timeline tracking the Russia-Ukraine war from February 2022 to November 2026. Explore territorial control changes, verified strikes, frontline operations, and strategic assessments.';

  const url = `${SITE_URL}/${lang}/war-tracker${isIran ? '?theater=iran' : ''}`;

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
          alt: isIran ? 'Iran–US–Israel Conflict Map' : 'Russia–Ukraine War Interactive Conflict Tracker',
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
  const initialTheater = resolvedSearchParams?.theater === 'iran' ? 'iran' : 'ukraine';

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
