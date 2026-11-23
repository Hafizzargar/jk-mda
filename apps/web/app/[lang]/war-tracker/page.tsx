import { Metadata } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { getBrandSettings } from '@/lib/brand';
import { SITE_URL } from '@/lib/config';
import { UkraineWarTracker } from '@/components/war-tracker/UkraineWarTracker';

export const revalidate = 60; // 1-minute caching for fresh telemetry

interface WarTrackerPageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: WarTrackerPageProps): Promise<Metadata> {
  const { lang } = await params;
  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);

  const title = `Russia–Ukraine War Interactive Conflict & Territory Tracker | ${brand.name}`;
  const description =
    'Interactive tactical conflict map and timeline tracking the Russia-Ukraine war from February 2022 to November 2026. Explore territorial control changes, verified strikes, frontline operations, and strategic assessments.';
  const url = `${SITE_URL}/${lang}/war-tracker`;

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
          alt: 'Russia–Ukraine War Interactive Conflict Tracker',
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

export default async function WarTrackerPage({ params }: WarTrackerPageProps) {
  const { lang } = await params;
  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);

  return (
    <UkraineWarTracker
      lang={lang}
      brandName={brand.name || 'KJCPL'}
    />
  );
}
