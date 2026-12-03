import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import {
  buildAutoFeedUrlForFacebookChannel,
  getConfiguredFacebookChannels,
  type ManagedFacebookChannel,
} from '@/lib/newsroom/facebook-channels';
import {
  countTodaysStoriesBySource,
  getCountForFeedToday,
  normalizeDailyLimit,
} from '@/lib/newsroom/editorial-importance';
import { validateSourceUrl } from '@/lib/newsroom/ssrf-guard';
import { recordAiHistoryEvent } from '@/lib/newsroom/ai-history-logger';

export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDisabledList(settings: Record<string, unknown>): string[] {
  return Array.isArray(settings.disabled_facebook_channels)
    ? settings.disabled_facebook_channels.filter((x): x is string => typeof x === 'string')
    : [];
}

function isFacebookHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com' || host.endsWith('.fb.com');
  } catch {
    return false;
  }
}

async function loadAutoPilotSettings(service: any): Promise<Record<string, unknown>> {
  const { data, error } = await service
    .from('site_settings')
    .select('value')
    .eq('key', 'newsroom_auto_pilot')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return isRecord(data?.value) ? data.value : {};
}

async function saveFacebookSettings(
  service: any,
  currentSettings: Record<string, unknown>,
  channels: ManagedFacebookChannel[],
  profileId: string
): Promise<void> {
  const disabledIds = channels.filter((c) => c.status === 'disabled').map((c) => c.id);
  const { error } = await service.from('site_settings').upsert(
    {
      key: 'newsroom_auto_pilot',
      value: {
        ...currentSettings,
        managed_facebook_channels: channels,
        disabled_facebook_channels: disabledIds,
      },
      updated_at: new Date().toISOString(),
      updated_by: profileId,
    },
    { onConflict: 'key' }
  );
  if (error) throw new Error(error.message);
}

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) return auth;

    const { service } = auth;
    const settings = await loadAutoPilotSettings(service);
    const channels = getConfiguredFacebookChannels(settings);
    const todayUsage = await countTodaysStoriesBySource(service);

    const enriched = channels.map((ch) => ({
      ...ch,
      usedToday: getCountForFeedToday({ name: ch.name, url: ch.feedUrl }, todayUsage),
    }));

    return Response.json({
      channels: enriched,
      activeCount: enriched.filter((c) => c.status === 'active').length,
    });
  } catch (err: any) {
    console.error('[FacebookChannelsAPI] GET error:', err);
    return Response.json({ error: err?.message || 'Failed to load Facebook channels.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) return auth;

    if (!['owner', 'superadmin', 'admin', 'editor'].includes(auth.profile.role_key)) {
      return Response.json({ error: 'Only editors and administrators can add Facebook channels.' }, { status: 403 });
    }

    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const rawFbUrl = typeof body.facebookUrl === 'string' ? body.facebookUrl.trim() : '';
    const rawFeedUrl = typeof body.feedUrl === 'string' ? body.feedUrl.trim() : '';
    const region = typeof body.region === 'string' && body.region.trim() ? body.region.trim() : 'Chenab Valley';
    const district = typeof body.district === 'string' && body.district.trim() ? body.district.trim().toLowerCase() : null;
    const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Local News';
    const tierNum = Number(body.priorityTier);
    const priorityTier: 1 | 2 | 3 | 4 =
      Number.isInteger(tierNum) && tierNum >= 1 && tierNum <= 4 ? (tierNum as 1 | 2 | 3 | 4) : 1;
    const dailyLimit = normalizeDailyLimit(body.dailyLimit, 5);
    const blockPromotions = body.blockPromotions !== false;
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : undefined;

    if (!name || name.length > 200) {
      return Response.json({ error: 'Channel name is required (max 200 characters).' }, { status: 400 });
    }

    const fbValidation = validateSourceUrl(rawFbUrl);
    if (!fbValidation.isValid || !fbValidation.normalizedUrl) {
      return Response.json({ error: `Invalid Facebook URL: ${fbValidation.error || 'Invalid URL'}` }, { status: 400 });
    }

    let resolvedFeedUrl = rawFeedUrl;
    if (!resolvedFeedUrl || isFacebookHost(resolvedFeedUrl)) {
      resolvedFeedUrl = buildAutoFeedUrlForFacebookChannel({
        name,
        facebookUrl: fbValidation.normalizedUrl,
        region,
        district,
      });
    } else {
      const feedValidation = validateSourceUrl(resolvedFeedUrl);
      if (!feedValidation.isValid || !feedValidation.normalizedUrl) {
        return Response.json({ error: `Invalid RSS/Feed URL: ${feedValidation.error || 'Invalid URL'}` }, { status: 400 });
      }
      resolvedFeedUrl = feedValidation.normalizedUrl;
    }

    const settings = await loadAutoPilotSettings(auth.service);
    const channels = getConfiguredFacebookChannels(settings);

    if (channels.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return Response.json({ error: `A Facebook channel named "${name}" already exists.` }, { status: 409 });
    }

    const newChannel: ManagedFacebookChannel = {
      id: `fb-${crypto.randomUUID().slice(0, 8)}`,
      name,
      facebookUrl: fbValidation.normalizedUrl,
      feedUrl: resolvedFeedUrl,
      region: region.slice(0, 100),
      district,
      category: category.slice(0, 100),
      priorityTier,
      dailyLimit,
      status: 'active',
      blockPromotions,
      notes,
    };

    const updated = [newChannel, ...channels];
    await saveFacebookSettings(auth.service, settings, updated, auth.profile.id);

    await recordAiHistoryEvent({
      service: auth.service,
      actorProfileId: auth.profile.id,
      actorLabel: auth.user.email || 'Admin',
      eventType: 'fb_channel_added',
      triggerSource: 'system',
      outcome: 'cron_run',
      summary: `Added FB Channel "${newChannel.name}" (${newChannel.region}${newChannel.district ? ` · ${newChannel.district}` : ''}, Limit ${newChannel.dailyLimit}/day)`,
      sourceName: newChannel.name,
      sourceUrl: newChannel.facebookUrl,
      category: newChannel.category,
      district: newChannel.district,
    });

    return Response.json({ success: true, channel: newChannel, message: `Added "${newChannel.name}".` }, { status: 201 });
  } catch (err: any) {
    console.error('[FacebookChannelsAPI] POST error:', err);
    return Response.json({ error: err?.message || 'Failed to add Facebook channel.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) return auth;

    if (!['owner', 'superadmin', 'admin', 'editor'].includes(auth.profile.role_key)) {
      return Response.json({ error: 'Only editors and administrators can update Facebook channels.' }, { status: 403 });
    }

    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return Response.json({ error: 'Channel ID is required.' }, { status: 400 });
    }

    const settings = await loadAutoPilotSettings(auth.service);
    const channels = getConfiguredFacebookChannels(settings);
    const idx = channels.findIndex((c) => c.id === id);
    if (idx === -1) {
      return Response.json({ error: 'Facebook channel not found.' }, { status: 404 });
    }

    const existing = channels[idx];
    const next = { ...existing };

    if (body.action === 'toggle_status' || body.status === 'active' || body.status === 'disabled') {
      next.status =
        body.status === 'disabled'
          ? 'disabled'
          : body.status === 'active'
            ? 'active'
            : existing.status === 'active'
              ? 'disabled'
              : 'active';
    }

    if (body.dailyLimit !== undefined) {
      next.dailyLimit = normalizeDailyLimit(body.dailyLimit, existing.dailyLimit);
    }

    if (typeof body.name === 'string' && body.name.trim()) {
      next.name = body.name.trim().slice(0, 200);
    }

    if (typeof body.facebookUrl === 'string' && body.facebookUrl.trim()) {
      const fbCheck = validateSourceUrl(body.facebookUrl.trim());
      if (!fbCheck.isValid || !fbCheck.normalizedUrl) {
        return Response.json({ error: `Invalid Facebook URL: ${fbCheck.error || 'Invalid URL'}` }, { status: 400 });
      }
      next.facebookUrl = fbCheck.normalizedUrl;
    }

    if (typeof body.region === 'string' && body.region.trim()) {
      next.region = body.region.trim().slice(0, 100);
    }
    if (body.district !== undefined) {
      next.district = typeof body.district === 'string' && body.district.trim()
        ? body.district.trim().toLowerCase()
        : null;
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      next.category = body.category.trim().slice(0, 100);
    }
    if (body.priorityTier !== undefined) {
      const tierNum = Number(body.priorityTier);
      if (Number.isInteger(tierNum) && tierNum >= 1 && tierNum <= 4) {
        next.priorityTier = tierNum as 1 | 2 | 3 | 4;
      }
    }
    if (body.blockPromotions !== undefined) {
      next.blockPromotions = Boolean(body.blockPromotions);
    }
    if (body.notes !== undefined) {
      next.notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : undefined;
    }

    if (typeof body.feedUrl === 'string') {
      const trimmedFeed = body.feedUrl.trim();
      if (!trimmedFeed || isFacebookHost(trimmedFeed)) {
        next.feedUrl = buildAutoFeedUrlForFacebookChannel({
          name: next.name,
          facebookUrl: next.facebookUrl,
          region: next.region,
          district: next.district,
        });
      } else {
        const feedCheck = validateSourceUrl(trimmedFeed);
        if (!feedCheck.isValid || !feedCheck.normalizedUrl) {
          return Response.json({ error: `Invalid RSS/Feed URL: ${feedCheck.error || 'Invalid URL'}` }, { status: 400 });
        }
        next.feedUrl = feedCheck.normalizedUrl;
      }
    }

    const updated = [...channels];
    updated[idx] = next;

    // Also update disabled list cleanly
    const prevDisabled = new Set(getDisabledList(settings));
    if (next.status === 'disabled') prevDisabled.add(next.id);
    else prevDisabled.delete(next.id);

    await saveFacebookSettings(
      auth.service,
      { ...settings, disabled_facebook_channels: Array.from(prevDisabled) },
      updated,
      auth.profile.id
    );

    return Response.json({ success: true, channel: next, message: `Updated "${next.name}".` });
  } catch (err: any) {
    console.error('[FacebookChannelsAPI] PATCH error:', err);
    return Response.json({ error: err?.message || 'Failed to update Facebook channel.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) return auth;

    if (!['owner', 'superadmin', 'admin', 'editor'].includes(auth.profile.role_key)) {
      return Response.json({ error: 'Only editors and administrators can delete Facebook channels.' }, { status: 403 });
    }

    const url = new URL(request.url);
    let id = url.searchParams.get('id')?.trim() || '';
    if (!id) {
      try {
        const body = await request.json();
        id = typeof body.id === 'string' ? body.id.trim() : '';
      } catch {
        // ignore missing body
      }
    }

    if (!id) {
      return Response.json({ error: 'Channel ID is required.' }, { status: 400 });
    }

    const settings = await loadAutoPilotSettings(auth.service);
    const channels = getConfiguredFacebookChannels(settings);
    const target = channels.find((c) => c.id === id);
    if (!target) {
      return Response.json({ error: 'Facebook channel not found.' }, { status: 404 });
    }

    const remaining = channels.filter((c) => c.id !== id);
    await saveFacebookSettings(auth.service, settings, remaining, auth.profile.id);

    await recordAiHistoryEvent({
      service: auth.service,
      actorProfileId: auth.profile.id,
      actorLabel: auth.user.email || 'Admin',
      eventType: 'fb_channel_deleted',
      triggerSource: 'system',
      outcome: 'cron_run',
      summary: `Removed FB Channel "${target.name}"`,
      sourceName: target.name,
      sourceUrl: target.facebookUrl,
    });

    return Response.json({ success: true, message: `Removed "${target.name}".` });
  } catch (err: any) {
    console.error('[FacebookChannelsAPI] DELETE error:', err);
    return Response.json({ error: err?.message || 'Failed to delete Facebook channel.' }, { status: 500 });
  }
}
