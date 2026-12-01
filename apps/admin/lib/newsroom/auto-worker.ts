import { createClient } from '@supabase/supabase-js';
import { refreshRawNewsFeedCache } from './raw-feed-cache';

let hasStarted = false;
let timerId: NodeJS.Timeout | null = null;

async function getSavedIntervalMinutes(service: any): Promise<{ intervalMinutes: number; enabled: boolean }> {
  try {
    const { data } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    if (data?.value) {
      const minutes = Number(data.value.interval_minutes);
      const enabled = data.value.auto_pilot_enabled !== false;
      if (!isNaN(minutes) && minutes > 0) {
        return { intervalMinutes: minutes, enabled };
      }
    }
  } catch (err) {
    // fallback
  }
  return { intervalMinutes: 30, enabled: true };
}

async function recordScanTimestamp(service: any, intervalMinutes: number) {
  try {
    const now = new Date();
    const nextScan = new Date(now.getTime() + intervalMinutes * 60 * 1000);
    const { data: existing } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: {
        ...(existing?.value || {}),
        last_scan_at: now.toISOString(),
        last_news_latest_refresh_at: now.toISOString(),
        next_scan_at: nextScan.toISOString(),
        interval_minutes: intervalMinutes,
      },
      updated_at: now.toISOString(),
    });
  } catch (e) {
    console.warn('[AutoNewsWorker] Failed to record scan timestamp:', e);
  }
}

function scheduleNextRun(service: any, delayMs: number) {
  if (timerId) clearTimeout(timerId);

  timerId = setTimeout(async () => {
    try {
      const settings = await getSavedIntervalMinutes(service);
      if (settings.enabled) {
        console.log(`[AutoNewsWorker] Refreshing News Latest RSS feeds (interval: ${settings.intervalMinutes}m)...`);
        const result = await refreshRawNewsFeedCache(service);
        await recordScanTimestamp(service, settings.intervalMinutes);
        console.log(`[AutoNewsWorker] Cached ${result.items.length} raw RSS stories for News Latest.`);
      }
      const nextDelay = Math.max(60_000, settings.intervalMinutes * 60_000);
      scheduleNextRun(service, nextDelay);
    } catch (err) {
      console.error('[AutoNewsWorker] Periodic background worker error:', err);
      scheduleNextRun(service, 5 * 60_000);
    }
  }, delayMs);
}

export function initBackgroundNewsWorker() {
  if (hasStarted) return;
  hasStarted = true;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.log('[AutoNewsWorker] Background scheduler skipped (missing SUPABASE credentials).');
    return;
  }

  const service = createClient(url, key, { auth: { persistSession: false } });

  console.log('[AutoNewsWorker] Initialized RSS-only News Latest feed worker.');

  // Populate News Latest shortly after boot.
  setTimeout(async () => {
    try {
      const settings = await getSavedIntervalMinutes(service);
      if (settings.enabled) {
        console.log(`[AutoNewsWorker] Running initial News Latest RSS refresh (interval: ${settings.intervalMinutes}m)...`);
        const result = await refreshRawNewsFeedCache(service);
        await recordScanTimestamp(service, settings.intervalMinutes);
        console.log(`[AutoNewsWorker] Cached ${result.items.length} raw RSS stories for News Latest.`);
      }
      const nextDelay = Math.max(60_000, settings.intervalMinutes * 60_000);
      scheduleNextRun(service, nextDelay);
    } catch (err) {
      console.error('[AutoNewsWorker] Initial background execution error:', err);
      scheduleNextRun(service, 5 * 60_000);
    }
  }, 15_000);
}
