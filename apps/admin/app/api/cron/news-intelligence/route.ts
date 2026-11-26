import { createClient } from '@supabase/supabase-js';
import { runAutonomousNewsDiscovery, processPendingAutoPublishes } from '@/lib/newsroom/autonomous-discovery';
import { runYouTubeHourlySync } from '@/lib/newsroom/youtube-monitor';
import { runNewsIntelCycle, processDueAiDrafts } from '@/lib/newsroom/news-intel';

export const maxDuration = 60; // Allow up to 60s for background execution on Vercel
export const dynamic = 'force-dynamic';

function verifyCronAuthorization(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  // If CRON_SECRET is not configured in environment, allow local/internal calls
  if (!cronSecret) return true;

  const authHeader = request.headers.get('Authorization');
  const cronHeader = request.headers.get('x-cron-secret');

  if (cronHeader === cronSecret) return true;
  if (authHeader && authHeader.replace(/^Bearer\s+/i, '').trim() === cronSecret) return true;

  return false;
}

export async function GET(request: Request) {
  return handleCronExecution(request);
}

export async function POST(request: Request) {
  return handleCronExecution(request);
}

async function handleCronExecution(request: Request) {
  try {
    if (!verifyCronAuthorization(request)) {
      return Response.json({ error: 'Unauthorized: Invalid cron secret.' }, { status: 401 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      return Response.json({ error: 'Supabase credentials not configured in environment.' }, { status: 500 });
    }

    const service = createClient(url, key, { auth: { persistSession: false } });

    console.log('[NewsroomCron] Checking KJCPL News Intelligence cycle...');

    // CPU Protection: Check when full internet discovery last executed
    let shouldRunFullScan = true;
    let currentSettingsValue: Record<string, any> = {};
    try {
      const { data: currentSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      currentSettingsValue = currentSettings?.value || {};

      // 1. Concurrency Mutex Lock: Prevent multiple parallel cron executions from racing
      const nowMs = Date.now();
      const lastExecutionStartedAt = currentSettingsValue.last_execution_started_at
        ? new Date(currentSettingsValue.last_execution_started_at).getTime()
        : 0;

      if (nowMs - lastExecutionStartedAt < 30 * 1000) {
        console.log('[NewsroomCron] Parallel cron cycle already executing within last 30s. Skipping redundant request.');
        return Response.json({
          success: true,
          skipped: true,
          message: 'Concurrent cron execution detected within 30s window. Redundant run dropped.',
        });
      }

      // Immediately record start timestamp to lock out subsequent concurrent triggers
      try {
        await service.from('site_settings').upsert({
          key: 'newsroom_auto_pilot',
          value: {
            ...currentSettingsValue,
            last_execution_started_at: new Date(nowMs).toISOString(),
          },
        });
      } catch {
        // Non-blocking timestamp update
      }

      const lastFullScanAt = currentSettingsValue.last_full_scan_at
        ? new Date(currentSettingsValue.last_full_scan_at).getTime()
        : 0;

      // Throttle heavy external crawling to once every 60 minutes to prevent Vercel Fluid CPU exhaustion
      if (Date.now() - lastFullScanAt < 60 * 60 * 1000) {
        shouldRunFullScan = false;
      }
    } catch {
      // Continue with default
    }

    let discoveryResult: any = null;
    let broadcastResult: any = null;
    let wireFeedsResult: any = null;

    if (shouldRunFullScan) {
      console.log('[NewsroomCron] Running parallel external discovery & wire ingestion cycle...');
      const [discRes, ytRes, wireRes] = await Promise.allSettled([
        // 1. Autonomous Web Discovery (Google Search Grounding across beats)
        runAutonomousNewsDiscovery(service),
        // 2. Broadcast Surveillance (YouTube public feeds & video search)
        runYouTubeHourlySync(service, { autoPublish: false }),
        // 3. Official Wire Feeds Ingestion & AI Synthesis (max 2 stories per cycle to keep execution fast)
        runNewsIntelCycle(service, { maxStories: 2 }),
      ]);

      if (discRes.status === 'fulfilled') discoveryResult = discRes.value;
      if (ytRes.status === 'fulfilled') broadcastResult = ytRes.value;
      if (wireRes.status === 'fulfilled') wireFeedsResult = wireRes.value;
    } else {
      console.log('[NewsroomCron] Skipping heavy external crawl (ran recently). Running fast auto-publish cycle only.');
    }

    // 4. Always process pending auto-publishes whose 5-min grace window has completed (fast, lightweight parallel execution)
    const [pubRes, dueRes] = await Promise.allSettled([
      processPendingAutoPublishes(service),
      processDueAiDrafts(service),
    ]);
    const autoPublishResult = pubRes.status === 'fulfilled' ? pubRes.value : { processed: 0, publishedIds: [] };
    const dueAiDraftsResult = dueRes.status === 'fulfilled' ? dueRes.value : { published: 0, errors: [] };

    // Record persistent scan execution in site_settings
    try {
      const now = new Date();
      const intervalMinutes = Number(currentSettingsValue.interval_minutes) || 60;
      const nextScanAt = new Date(now.getTime() + intervalMinutes * 60 * 1000).toISOString();

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettingsValue,
          last_scan_at: now.toISOString(),
          ...(shouldRunFullScan ? { last_full_scan_at: now.toISOString() } : {}),
          next_scan_at: nextScanAt,
        },
        updated_at: now.toISOString(),
      });
    } catch {
      // Non-fatal
    }

    return Response.json({
      success: true,
      timestamp: new Date().toISOString(),
      worker: 'Railway Scheduled Worker (60m cadence)',
      policy: 'Autonomous News Intelligence Engine',
      discovery: discoveryResult,
      broadcastSurveillance: broadcastResult,
      wireFeeds: wireFeedsResult,
      autoPublish: autoPublishResult,
    });
  } catch (error: any) {
    console.error('[RailwayScheduledWorker] Cron execution failed:', error);
    return Response.json(
      {
        success: false,
        error: error.message || 'Cron execution failed.',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

