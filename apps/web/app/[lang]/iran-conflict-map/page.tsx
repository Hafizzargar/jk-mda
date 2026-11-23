import { Metadata } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { getBrandSettings } from '@/lib/brand';
import { SITE_URL } from '@/lib/config';
import { IranConflictTracker } from '@/components/war-tracker/IranConflictTracker';

export const revalidate = 60; // 1-minute caching for fresh telemetry

interface IranConflictPageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: IranConflictPageProps): Promise<Metadata> {
  const { lang } = await params;
  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);

  const title = `Iran–US–Israel Conflict: Key Strikes Interactive Map (2024–2026) | ${brand.name}`;
  const description =
    'Interactive timeline and tactical strikes map tracking major engagements between Iran, Israel, and the United States across Tehran, Isfahan, Tel Aviv, Beirut, and the Strait of Hormuz from April 2024 to November 2026.';
  const url = `${SITE_URL}/${lang}/iran-conflict-map`;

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
          alt: 'Iran–US–Israel Conflict: Key Strikes Map',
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

export default async function IranConflictPage({ params }: IranConflictPageProps) {
  const { lang } = await params;
  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);

  return (
    <IranConflictTracker
      lang={lang}
      brandName={brand.name || 'KJCPL'}
    />
  );
}
