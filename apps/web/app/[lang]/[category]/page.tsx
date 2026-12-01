import { notFound, permanentRedirect } from 'next/navigation';
import { isValidCategory } from '@/lib/taxonomy';

interface DynamicCategoryRouteProps {
  params: Promise<{
    lang: string;
    category: string;
  }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function DynamicCategoryRoute({ params, searchParams }: DynamicCategoryRouteProps) {
  const { lang, category } = await params;
  const resolvedSearchParams = await searchParams;
  const rawCat = (category || '').toLowerCase().trim();
  const langPrefix = `/${lang && lang === 'en' ? lang : 'en'}`;

  // Forward query parameters like ?page=2
  const queryParams = new URLSearchParams();
  for (const [key, value] of Object.entries(resolvedSearchParams)) {
    if (value !== undefined) {
      if (Array.isArray(value)) {
        value.forEach((v) => queryParams.append(key, v));
      } else {
        queryParams.set(key, value);
      }
    }
  }
  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';

  if (rawCat === 'articles' || rawCat === 'latest' || rawCat === 'search') {
    permanentRedirect(`${langPrefix}/latest${queryString}`);
  }

  if (rawCat === 'india' || rawCat === 'national') {
    permanentRedirect(`${langPrefix}/india${queryString}`);
  }

  if (rawCat === 'international') {
    permanentRedirect(`${langPrefix}/international${queryString}`);
  }

  if (rawCat === 'local-news') {
    permanentRedirect(`${langPrefix}/category/local${queryString}`);
  }

  if (rawCat === 'problem' || rawCat === 'problems') {
    permanentRedirect(`${langPrefix}/category/problems${queryString}`);
  }

  if (rawCat === 'science-technology') {
    permanentRedirect(`${langPrefix}/category/science${queryString}`);
  }

  if (isValidCategory(rawCat)) {
    permanentRedirect(`${langPrefix}/category/${rawCat}${queryString}`);
  }

  // Return true 404 for unknown top-level slugs instead of soft-404 redirect to homepage
  notFound();
}
