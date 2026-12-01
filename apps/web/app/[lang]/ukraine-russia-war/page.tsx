import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/config';
import WarTrackerPage from '../war-tracker/page';

export async function generateMetadata(): Promise<Metadata> {
  const canonicalUrl = `${SITE_URL}/en/ukraine-russia-war`;
  return {
    title: 'Ukraine-Russia Frontline Map & War Tracker | KJCPL Live OSINT',
    description:
      'Live frontline telemetry and verified OSINT updates tracking the Ukraine-Russia theater, territorial shifts, and defense developments.',
    alternates: { canonical: canonicalUrl },
    robots: { index: true, follow: true },
    openGraph: {
      title: 'Ukraine-Russia Frontline Map & War Tracker | KJCPL Live OSINT',
      description:
        'Live frontline telemetry and verified OSINT updates tracking the Ukraine-Russia theater.',
      url: canonicalUrl,
      type: 'website',
    },
  };
}
export default WarTrackerPage;
