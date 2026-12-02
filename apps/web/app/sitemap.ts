import { MetadataRoute } from 'next';
import { createServerAnonClient } from '@/lib/supabase-server';
import { SITE_URL } from '@/lib/config';
import { NEWS_CATEGORIES, JK_DISTRICTS, REGIONAL_DIVISIONS, getCategorySlug } from '@/lib/taxonomy';
import { KJIN_JOURNALISTS } from '@/lib/journalists';
import { ARTICLE_REDIRECTS } from '@/lib/article-redirects';

// Limit per sitemap file to comply with search engine standards and memory bounds
const SITEMAP_MAX_ARTICLES = 10000;

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createServerAnonClient();

  // 1. Fetch published articles (capped for scaling and memory bounds)
  const { data: articles } = await supabase
    .from('articles')
    .select('slug, category, updated_at, published_at')
    .eq('status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(SITEMAP_MAX_ARTICLES);

  const articleUrls: MetadataRoute.Sitemap = (articles || []).map((article) => ({
    article,
    categorySlug: getCategorySlug(article.category),
  }))
    .filter(({ article, categorySlug }) =>
      !ARTICLE_REDIRECTS.some(
        (redirect) =>
          redirect.sourceCategory === categorySlug &&
          redirect.sourceSlug === article.slug,
      ),
    )
    .map(({ article, categorySlug }) => ({
      url: `${SITE_URL}/en/${categorySlug}/${article.slug}`,
      lastModified: new Date(article.updated_at || article.published_at || Date.now()),
      changeFrequency: 'daily',
      priority: 0.8,
    }));

  // 2. Controlled Category feeds (exclude alias/duplicate category keys that have dedicated routes)
  const NON_CANONICAL_SITEMAP_CATEGORY_KEYS = new Set([
    'local-news',
    'problem',
    'science-technology',
    'national',
    'india',
    'international',
    'articles',
  ]);
  const categoryUrls: MetadataRoute.Sitemap = Object.keys(NEWS_CATEGORIES)
    .filter((cat) => !NON_CANONICAL_SITEMAP_CATEGORY_KEYS.has(cat))
    .map((cat) => ({
      url: `${SITE_URL}/en/category/${cat}`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 0.9,
    }));

  // 3. Controlled District feeds
  const districtUrls: MetadataRoute.Sitemap = Object.keys(JK_DISTRICTS).map((dist) => ({
    url: `${SITE_URL}/en/district/${dist}`,
    lastModified: new Date(),
    changeFrequency: 'hourly',
    priority: 0.85,
  }));

  // 4. Regional division feeds (Pir Panjal, Chenab Valley, Kashmir, Jammu, Leh)
  const regionUrls: MetadataRoute.Sitemap = Object.keys(REGIONAL_DIVISIONS).map((reg) => ({
    url: `${SITE_URL}/en/region/${reg}`,
    lastModified: new Date(),
    changeFrequency: 'hourly',
    priority: 0.9,
  }));

  // 5. Core Top-level Section URLs
  const coreUrls: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/en`,
      lastModified: new Date(),
      changeFrequency: 'always',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/en/war-tracker`,
      lastModified: new Date(),
      changeFrequency: 'always',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/en/ukraine-russia-war`,
      lastModified: new Date(),
      changeFrequency: 'always',
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/en/iran-conflict-map`,
      lastModified: new Date(),
      changeFrequency: 'always',
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/en/latest`,
      lastModified: new Date(),
      changeFrequency: 'always',
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/en/transit`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/en/india`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/en/international`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/en/map`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.85,
    },
  ];

  // 6. Accredited Author & Journalist Profile URLs
  const authorUrls: MetadataRoute.Sitemap = Object.keys(KJIN_JOURNALISTS).map((slug) => ({
    url: `${SITE_URL}/en/author/${slug}`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.85,
  }));

  return [
    ...coreUrls,
    ...regionUrls,
    ...categoryUrls,
    ...districtUrls,
    ...authorUrls,
    ...articleUrls,
  ];
}
