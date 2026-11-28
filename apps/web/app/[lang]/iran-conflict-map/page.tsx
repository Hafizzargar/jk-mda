export const runtime = 'edge';

import WarTrackerPage, { generateMetadata } from '../war-tracker/page';

export { generateMetadata };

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
