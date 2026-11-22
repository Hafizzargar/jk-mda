export const dynamic = 'force-dynamic';

import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import {
  DEFAULT_GEMINI_COOLDOWN_MINUTES,
  GEMINI_COOLDOWN_OPTIONS,
  normalizeGeminiCooldownMinutes,
  updateActiveCircuitBreakerCooldown,
} from '@/lib/newsroom/gemini-circuit-breaker';

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service } = auth;
    const { data } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    const intervalMinutes = data?.value?.interval_minutes !== undefined && !isNaN(Number(data.value.interval_minutes))
      ? Math.max(1, Number(data.value.interval_minutes))
      : 3;
    const autoPilotEnabled = data?.value?.auto_pilot_enabled !== false;
    const autoPublishEnabled = Boolean(data?.value?.auto_publish_enabled);
    const autoPublishDelayMinutes = Math.max(1, Number(data?.value?.auto_publish_delay_minutes) || 5);
    const scheduledQueue = Array.isArray(data?.value?.scheduled_queue) ? data.value.scheduled_queue : [];
    const beatQuotas = data?.value?.beat_quotas || null;
    const civicMaxDaily = data?.value?.civic_max_daily !== undefined
      ? Math.max(1, Math.min(10, Number(data.value.civic_max_daily)))
      : 2;
    const civicIntervalHours = data?.value?.civic_interval_hours !== undefined
      ? Math.max(1, Math.min(24, Number(data.value.civic_interval_hours)))
      : 6;
    const freshnessHours = data?.value?.freshness_hours !== undefined && !isNaN(Number(data.value.freshness_hours))
      ? Math.max(0.08, Math.min(72, Number(data.value.freshness_hours)))
      : 6;
    const geminiCooldownMinutes = normalizeGeminiCooldownMinutes(data?.value?.gemini_cooldown_minutes);

    const nowMs = Date.now();
    const lastScanAt = data?.value?.last_scan_at || null;
    let nextScanAt = data?.value?.next_scan_at || null;

    // Calculate reliable server-side countdown window
    if (!nextScanAt || new Date(nextScanAt).getTime() <= nowMs) {
      if (lastScanAt) {
        const lastMs = new Date(lastScanAt).getTime();
        const cycleMs = intervalMinutes * 60 * 1000;
        const cyclesPassed = Math.floor((nowMs - lastMs) / cycleMs);
        nextScanAt = new Date(lastMs + (cyclesPassed + 1) * cycleMs).toISOString();
      } else {
        nextScanAt = new Date(nowMs + intervalMinutes * 60 * 1000).toISOString();
      }
    }

    const remainingSeconds = Math.max(0, Math.ceil((new Date(nextScanAt).getTime() - nowMs) / 1000));

    const scanLogs = Array.isArray(data?.value?.scan_logs) ? data.value.scan_logs.slice(0, 10) : [];

    return Response.json({
      interval_minutes: intervalMinutes,
      auto_pilot_enabled: autoPilotEnabled,
      auto_publish_enabled: autoPublishEnabled,
      auto_publish_delay_minutes: autoPublishDelayMinutes,
      scheduled_queue: scheduledQueue,
      beat_quotas: beatQuotas,
      civic_max_daily: civicMaxDaily,
      civic_interval_hours: civicIntervalHours,
      freshness_hours: freshnessHours,
      gemini_cooldown_minutes: geminiCooldownMinutes,
      last_scan_at: lastScanAt,
      next_scan_at: nextScanAt,
      remaining_seconds: remainingSeconds,
      scan_logs: scanLogs,
      server_time: new Date().toISOString(),
    });
  } catch (err: any) {
    return Response.json({ error: err.message || 'Failed to load settings.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const body = await request.json();
    const intervalMinutes = body.interval_minutes !== undefined
      ? Math.max(1, Number(body.interval_minutes) || 3)
      : undefined;
    const autoPilotEnabled = body.auto_pilot_enabled !== undefined
      ? body.auto_pilot_enabled !== false
      : undefined;
    const beatQuotas = body.beat_quotas !== undefined ? body.beat_quotas : undefined;
    const autoPublishEnabled = body.auto_publish_enabled !== undefined ? Boolean(body.auto_publish_enabled) : undefined;
    const autoPublishDelayMinutes = body.auto_publish_delay_minutes !== undefined ? Math.max(1, Number(body.auto_publish_delay_minutes) || 5) : undefined;
    const civicMaxDaily = body.civic_max_daily !== undefined ? Math.max(1, Math.min(10, Number(body.civic_max_daily))) : undefined;
    const civicIntervalHours = body.civic_interval_hours !== undefined ? Math.max(1, Math.min(24, Number(body.civic_interval_hours))) : undefined;
    const freshnessHours = body.freshness_hours !== undefined && !isNaN(Number(body.freshness_hours)) ? Math.max(0.08, Math.min(72, Number(body.freshness_hours))) : undefined;
    const geminiCooldownMinutes = body.gemini_cooldown_minutes !== undefined
      ? Number(body.gemini_cooldown_minutes)
      : undefined;
    if (
      geminiCooldownMinutes !== undefined &&
      !GEMINI_COOLDOWN_OPTIONS.some((option) => option === geminiCooldownMinutes)
    ) {
      return Response.json({
        error: `Gemini cooldown must be one of: ${GEMINI_COOLDOWN_OPTIONS.join(', ')} minutes.`,
      }, { status: 400 });
    }
    const nextScanAt = body.next_scan_at !== undefined ? body.next_scan_at : undefined;
    const lastScanAt = body.last_scan_at !== undefined ? body.last_scan_at : undefined;

    const { service, profile } = auth;

    // Load existing settings to merge safely
    const { data: existing } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    const mergedValue: Record<string, any> = {
      ...(existing?.value || {}),
    };
    if (intervalMinutes !== undefined) {
      mergedValue.interval_minutes = intervalMinutes;
    }
    if (autoPilotEnabled !== undefined) {
      mergedValue.auto_pilot_enabled = autoPilotEnabled;
    }
    if (nextScanAt !== undefined) {
      mergedValue.next_scan_at = nextScanAt;
    }
    if (lastScanAt !== undefined) {
      mergedValue.last_scan_at = lastScanAt;
    }
    if (beatQuotas !== undefined) {
      mergedValue.beat_quotas = beatQuotas;
    }
    if (autoPublishEnabled !== undefined) {
      mergedValue.auto_publish_enabled = autoPublishEnabled;
    }
    if (autoPublishDelayMinutes !== undefined) {
      mergedValue.auto_publish_delay_minutes = autoPublishDelayMinutes;
    }
    if (civicMaxDaily !== undefined) {
      mergedValue.civic_max_daily = civicMaxDaily;
    }
    if (civicIntervalHours !== undefined) {
      mergedValue.civic_interval_hours = civicIntervalHours;
    }
    if (freshnessHours !== undefined) {
      mergedValue.freshness_hours = freshnessHours;
    }
    if (geminiCooldownMinutes !== undefined) {
      mergedValue.gemini_cooldown_minutes = geminiCooldownMinutes;
    }

    const { error } = await service.from('site_settings').upsert({
      key: 'newsroom_auto_pilot',
      value: mergedValue,
      description: 'Newsroom YouTube Autonomous Surveillance Auto-Pilot schedule configuration, beat quotas and auto-publish',
      updated_at: new Date().toISOString(),
      updated_by: profile.id,
    });

    if (error) {
      throw error;
    }

    const activeCooldownUpdated = geminiCooldownMinutes !== undefined
      ? await updateActiveCircuitBreakerCooldown(service, geminiCooldownMinutes)
      : false;

    return Response.json({
      success: true,
      interval_minutes: mergedValue.interval_minutes ?? 3,
      auto_pilot_enabled: mergedValue.auto_pilot_enabled !== false,
      auto_publish_enabled: mergedValue.auto_publish_enabled ?? false,
      auto_publish_delay_minutes: mergedValue.auto_publish_delay_minutes ?? 5,
      beat_quotas: mergedValue.beat_quotas || null,
      freshness_hours: mergedValue.freshness_hours ?? 6,
      gemini_cooldown_minutes: normalizeGeminiCooldownMinutes(
        mergedValue.gemini_cooldown_minutes ?? DEFAULT_GEMINI_COOLDOWN_MINUTES
      ),
      active_cooldown_updated: activeCooldownUpdated,
    });
  } catch (err: any) {
    return Response.json({ error: err.message || 'Failed to update settings.' }, { status: 500 });
  }
}
