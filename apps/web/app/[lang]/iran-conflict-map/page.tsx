import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/config';
import WarTrackerPage from '../war-tracker/page';

export async function generateMetadata(): Promise<Metadata> {
  const canonicalUrl = `${SITE_URL}/en/iran-conflict-map`;
  return {
    title: 'Iran-Israel-US Conflict Map & War Tracker | KJCPL Live OSINT',
    description:
      'Live situational map and multi-theater OSINT wire tracking strikes, air defense activity, maritime chokepoints, and regional developments across the Iran-Israel-US conflict.',
    alternates: { canonical: canonicalUrl },
    robots: { index: true, follow: true },
    openGraph: {
      title: 'Iran-Israel-US Conflict Map & War Tracker | KJCPL Live OSINT',
      description:
        'Live situational map and multi-theater OSINT wire tracking strikes, air defense activity, and maritime chokepoints.',
      url: canonicalUrl,
      type: 'website',
    },
  };
}

interface IranConflictPageProps {
  params: Promise<{ lang: string }>;
  searchParams?: Promise<{ theater?: string }>;
}

export default async function IranConflictPage(props: IranConflictPageProps) {
  const resolvedSearchParams = props.searchParams ? await props.searchParams : {};
  return WarTrackerPage({
    ...props,
    searchParams: Promise.resolve({
      ...resolvedSearchParams,
      theater: resolvedSearchParams.theater || 'iran',
    }),
  });
}
