import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { isGeminiInCooldown } from '@/lib/newsroom/gemini-circuit-breaker';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service } = auth;

    const [
      pilotRes,
      breaker,
      pendingCountRes,
      readyCountRes,
      nextDraftRes,
      latestApprovedRes,
    ] = await Promise.all([
      service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle(),
      isGeminiInCooldown(service),
      service
        .from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending'),
      service
        .from('ai_drafts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'ready'),
      service
        .from('ai_drafts')
        .select('id, source_title, status, district, created_at, claims')
        .in('status', ['ready', 'pending'])
        .order('status', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(2),
      service
        .from('ai_drafts')
        .select('id, source_title, reviewed_by, created_at')
        .eq('status', 'approved')
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    const pilot = pilotRes.data?.value || {};
    const autoApproveEnabled = Boolean(pilot.auto_publish_enabled);
    const lastRunAt = pilot.last_execution_started_at || null;
    const isRecentlyRunning =
      lastRunAt && Date.now() - new Date(lastRunAt).getTime() < 90_000;

    const nextQueue = nextDraftRes.data || [];
    const currentItem = nextQueue[0] || null;
    const nextUpItem = nextQueue[1] || null;
    const lastCompleted = latestApprovedRes.data?.[0] || null;

    let state: 'working' | 'resting' | 'auto_idle' | 'manual' = 'manual';
    if (isRecentlyRunning) {
      state = 'working';
    } else if (breaker.inCooldown) {
      state = 'resting';
    } else if (autoApproveEnabled) {
      state = 'auto_idle';
    }

    return Response.json({
      success: true,
      state,
      autoApproveEnabled,
      geminiCooldown: {
        inCooldown: breaker.inCooldown,
        remainingMinutes: breaker.remainingMinutes,
        reason: breaker.failureReason,
      },
      lastRunAt,
      counts: {
        pending: pendingCountRes.count || 0,
        ready: readyCountRes.count || 0,
      },
      currentNews: currentItem
        ? {
            id: currentItem.id,
            title: currentItem.source_title,
            status: currentItem.status,
            district: currentItem.district,
            autoApproved: Boolean(currentItem.claims?.auto_approved),
          }
        : null,
      nextNews: nextUpItem
        ? {
            id: nextUpItem.id,
            title: nextUpItem.source_title,
            status: nextUpItem.status,
            district: nextUpItem.district,
          }
        : null,
      lastCompleted: lastCompleted
        ? {
            id: lastCompleted.id,
            title: lastCompleted.source_title,
            by: lastCompleted.reviewed_by,
          }
        : null,
    });
  } catch (err) {
    console.error('[AI Status API Error]:', err);
    return Response.json({ error: 'Failed to load AI status.' }, { status: 500 });
  }
}
