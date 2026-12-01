import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import {
  NEWS_LATEST_CACHE_KEY,
  NEWS_LATEST_CACHE_MAX_AGE_MS,
  paginateFreshRawNews,
  refreshRawNewsFeedCache,
  type RawNewsFeedResult,
} from '@/lib/newsroom/raw-feed-cache';
import { normalizeNewsFreshnessHours } from '@/lib/newsroom/news-intel';

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const url = new URL(request.url);
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const requestedPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '10', 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 10;
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    let customRange: { fromMs: number; toMs: number } | undefined;
    if (from !== null || to !== null) {
      const fromMs = from ? Date.parse(from) : NaN;
      const toMs = to ? Date.parse(to) : NaN;
      if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
        return Response.json(
          { error: 'Custom News Latest ranges need valid start and end times, with the start before the end.' },
          { status: 400 }
        );
      }
      customRange = { fromMs, toMs };
    }

    const { data: settings, error: settingsError } = await auth.service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    if (settingsError) {
      throw new Error(`Could not read newsroom freshness settings: ${settingsError.message}`);
    }
    const freshnessHours = normalizeNewsFreshnessHours(settings?.value?.freshness_hours);

    let result: RawNewsFeedResult | null = null;
    if (!forceRefresh) {
      const { data, error } = await auth.service
        .from('site_settings')
        .select('value')
        .eq('key', NEWS_LATEST_CACHE_KEY)
        .maybeSingle();

      if (error) {
        throw new Error(`Could not read News Latest feed cache: ${error.message}`);
      }

      const cached = data?.value as Partial<RawNewsFeedResult> | undefined;
      const cacheAge = cached?.fetchedAt ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;
      if (
        Array.isArray(cached?.items) &&
        Number.isFinite(cacheAge) &&
        cacheAge >= 0 &&
        cacheAge < NEWS_LATEST_CACHE_MAX_AGE_MS
      ) {
        result = {
          items: cached.items,
          errors: cached.errors || [],
          fetchedAt: cached.fetchedAt || new Date().toISOString(),
        };
      }
    }

    if (!result) {
      result = await refreshRawNewsFeedCache(auth.service);
    }

    return Response.json({
      success: true,
      ...paginateFreshRawNews(result.items, page, limit, freshnessHours, Date.now(), customRange),
      errors: result.errors,
      fetchedAt: result.fetchedAt,
      freshnessHours,
    });
  } catch (error) {
    console.error('[RawFeeds] API error:', error);
    return Response.json(
      { error: error instanceof Error ? error.message : 'News Latest feed refresh failed.' },
      { status: 500 }
    );
  }
}
