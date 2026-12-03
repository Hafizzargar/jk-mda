import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { resolveChannelFromUrlOrHandle } from '@/lib/newsroom/youtube-monitor';
import { OFFICIAL_NEWS_FEEDS } from '@/lib/newsroom/news-intel';
import { getConfiguredWireFeeds, type ManagedWireFeed } from '@/lib/newsroom/wire-feeds';
import {
  countTodaysStoriesBySource,
  getCountForFeedToday,
  getDefaultFeedDailyLimit,
  getFeedDailyLimit,
  normalizeDailyLimit,
} from '@/lib/newsroom/editorial-importance';
import { validateSourceUrl } from '@/lib/newsroom/ssrf-guard';

function getSettingsRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function getDisabledWireFeeds(settings: Record<string, unknown>): string[] {
  return Array.isArray(settings.disabled_wire_feeds)
    ? settings.disabled_wire_feeds.filter((item): item is string => typeof item === 'string')
    : [];
}

function getPriorityTier(value: unknown): ManagedWireFeed['priorityTier'] | null {
  if (value === undefined || value === null || value === '') return 3;
  const tier = Number(value);
  return Number.isInteger(tier) && tier >= 1 && tier <= 4
    ? tier as ManagedWireFeed['priorityTier']
    : null;
}

function withoutDisabledFeed(
  disabledFeeds: string[],
  feed: Pick<ManagedWireFeed, 'id' | 'name' | 'url'>
): string[] {
  return disabledFeeds.filter((item) => item !== feed.id && item !== feed.url && item !== feed.name);
}

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service } = auth;

    // Fetch all channels with video counts
    const { data: channels, error } = await service
      .from('youtube_sources')
      .select('*, youtube_videos(count)')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching youtube sources:', error);
      return Response.json({ error: 'Failed to retrieve YouTube sources.' }, { status: 500 });
    }

    const formatted = (channels || []).map((ch: any) => ({
      ...ch,
      video_count: ch.youtube_videos?.[0]?.count ?? 0,
    }));

    const { data: settingsRow, error: settingsError } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();
    if (settingsError) {
      console.error('Error fetching newsroom wire feeds:', settingsError);
      return Response.json({ error: 'Failed to retrieve newsroom wire feeds.' }, { status: 500 });
    }

    const settings = getSettingsRecord(settingsRow?.value);
    const disabledFeeds = getDisabledWireFeeds(settings);
    const todayUsage = await countTodaysStoriesBySource(service);
    const wireFeeds = getConfiguredWireFeeds(settings, OFFICIAL_NEWS_FEEDS).map((feed) => {
      const isDisabled = disabledFeeds.includes(feed.id) ||
        disabledFeeds.includes(feed.url) ||
        disabledFeeds.includes(feed.name);
      return {
        ...feed,
        dailyLimit: getFeedDailyLimit(feed),
        usedToday: getCountForFeedToday(feed, todayUsage),
        type: 'rss',
        status: isDisabled ? 'disabled' : 'active',
        pollInterval: 'Every 30 min (Autonomous)',
      };
    });

    return Response.json({
      channels: formatted,
      wireFeeds,
      hasDisabledWires: disabledFeeds.length > 0,
    });
  } catch (err) {
    console.error('Unexpected error in youtube channels GET:', err);
    return Response.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const userRole = auth.profile.role_key;
    if (!['owner', 'superadmin', 'admin'].includes(userRole)) {
      return Response.json(
        { error: 'Only owners, superadmins, and admins can register monitored channels.' },
        { status: 403 }
      );
    }

    const body = await request.json();

    // Support registering custom RSS Wire Feeds
    if (body.type === 'wire' || body.wire_url) {
      const rawUrl = typeof body.wire_url === 'string' ? body.wire_url : body.url;
      const wireUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
      const wireName = typeof body.wire_name === 'string'
        ? body.wire_name.trim()
        : typeof body.name === 'string' ? body.name.trim() : '';
      const region = typeof body.region === 'string' ? body.region.trim() : 'Jammu & Kashmir';
      const category = typeof body.category === 'string' ? body.category.trim() : 'Regional Wire';
      const priorityTier = getPriorityTier(body.priorityTier);

      if (!wireUrl || !wireName) {
        return Response.json({ error: 'Wire feed name and valid RSS URL are required.' }, { status: 400 });
      }
      if (!region || !category || wireName.length > 200 || region.length > 100 || category.length > 100) {
        return Response.json({ error: 'Wire feed name, region, or category is invalid.' }, { status: 400 });
      }
      if (priorityTier === null) {
        return Response.json({ error: 'Wire feed priority must be from 1 to 4.' }, { status: 400 });
      }
      const urlValidation = validateSourceUrl(wireUrl);
      if (!urlValidation.isValid || !urlValidation.normalizedUrl) {
        return Response.json({ error: `Invalid wire feed URL: ${urlValidation.error || 'Invalid URL.'}` }, { status: 400 });
      }

      const { data: curSettings, error: settingsError } = await auth.service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Error reading newsroom wire feed settings:', settingsError);
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentSettings = getSettingsRecord(curSettings?.value);
      const feeds = getConfiguredWireFeeds(currentSettings, OFFICIAL_NEWS_FEEDS);
      const normalizedUrl = urlValidation.normalizedUrl;

      if (feeds.some((feed) => feed.url === normalizedUrl)) {
        return Response.json({ error: 'This wire feed is already registered.' }, { status: 409 });
      }

      const dailyLimit = normalizeDailyLimit(
        body.dailyLimit,
        getDefaultFeedDailyLimit(`${wireName} ${normalizedUrl}`)
      );

      const newFeed: ManagedWireFeed = {
        id: crypto.randomUUID(),
        name: wireName,
        url: normalizedUrl,
        region,
        category,
        priorityTier,
        dailyLimit,
      };
      const disabledFeeds = withoutDisabledFeed(getDisabledWireFeeds(currentSettings), newFeed);
      const { error: saveError } = await auth.service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettings,
          managed_wire_feeds: [...feeds, newFeed],
          disabled_wire_feeds: disabledFeeds,
        },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        console.error('Error saving newsroom wire feed:', saveError);
        return Response.json({ error: 'Could not save the wire feed.' }, { status: 500 });
      }

      return Response.json({ success: true, message: `Wire feed "${wireName}" registered successfully.` }, { status: 201 });
    }

    const { url, channel_name, country, region, language, category } = body;

    if (!url || typeof url !== 'string' || url.trim().length === 0) {
      return Response.json({ error: 'A YouTube channel URL or handle (@name) is required.' }, { status: 400 });
    }

    // Resolve channel handle or URL into canonical Channel ID and name
    let resolved;
    try {
      resolved = await resolveChannelFromUrlOrHandle(url.trim());
    } catch (resolveErr: any) {
      return Response.json(
        { error: resolveErr.message || 'Could not resolve YouTube channel. Please check the URL.' },
        { status: 400 }
      );
    }

    const { service } = auth;

    const { data, error } = await service
      .from('youtube_sources')
      .insert({
        channel_name: (channel_name?.trim() || resolved.channelName).slice(0, 200),
        channel_url: resolved.channelUrl,
        channel_id: resolved.channelId,
        country: country?.trim() || 'India',
        region: region?.trim() || 'Jammu & Kashmir',
        language: language?.trim() || 'Hindi / Urdu / English',
        category: category?.trim() || 'General News',
        is_active: true,
      })
      .select()
      .single();

    if (error) {
      console.error('Error inserting youtube source:', error);
      if (error.code === '23505') {
        return Response.json({ error: 'This YouTube channel is already registered in the system.' }, { status: 409 });
      }
      return Response.json({ error: 'Database error saving channel.' }, { status: 500 });
    }

    return Response.json({ success: true, channel: data }, { status: 201 });
  } catch (err) {
    console.error('Unexpected error in youtube channels POST:', err);
    return Response.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const userRole = auth.profile.role_key;
    if (!['owner', 'superadmin', 'admin'].includes(userRole)) {
      return Response.json(
        { error: 'Only administrators can modify monitored channels.' },
        { status: 403 }
      );
    }

    const body = await request.json();

    // Toggle Active / Disabled status for an RSS Wire Feed
    if (body.action === 'toggle_wire') {
      const wireUrl = String(body.wire_url || '').trim();
      const wireName = String(body.wire_name || '').trim();
      const wireId = typeof body.wire_id === 'string' ? body.wire_id.trim() : '';
      const enabled = Boolean(body.enabled);
      if (!wireId && !wireUrl && !wireName) {
        return Response.json({ error: 'wire_id, wire_url, or wire_name is required.' }, { status: 400 });
      }

      const { service } = auth;
      const { data: settingsRow, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Error reading newsroom wire feed settings:', settingsError);
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentVal = getSettingsRecord(settingsRow?.value);
      const prevDisabled = getDisabledWireFeeds(currentVal);

      let nextDisabled: string[];
      if (enabled) {
        nextDisabled = prevDisabled.filter((item) => item !== wireId && item !== wireUrl && item !== wireName);
      } else {
        const targetKey = wireId || wireUrl || wireName;
        nextDisabled = prevDisabled.includes(targetKey) ? prevDisabled : [...prevDisabled, targetKey];
      }

      const { error: saveError } = await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: { ...currentVal, disabled_wire_feeds: nextDisabled },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        console.error('Error updating newsroom wire feed status:', saveError);
        return Response.json({ error: 'Could not update wire feed status.' }, { status: 500 });
      }

      return Response.json({
        success: true,
        status: enabled ? 'active' : 'disabled',
      });
    }

    if (body.action === 'update_wire_limit') {
      const wireId = typeof body.wire_id === 'string' ? body.wire_id.trim() : '';
      if (!wireId) {
        return Response.json({ error: 'wire_id is required.' }, { status: 400 });
      }

      const { data: settingsRow, error: settingsError } = await auth.service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentSettings = getSettingsRecord(settingsRow?.value);
      const feeds = getConfiguredWireFeeds(currentSettings, OFFICIAL_NEWS_FEEDS);
      const targetFeed = feeds.find((feed) => feed.id === wireId);
      if (!targetFeed) {
        return Response.json({ error: 'Wire feed not found.' }, { status: 404 });
      }

      const nextLimit = normalizeDailyLimit(body.dailyLimit, getFeedDailyLimit(targetFeed));
      const nextFeeds = feeds.map((feed) =>
        feed.id === wireId ? { ...feed, dailyLimit: nextLimit } : feed
      );

      const { error: saveError } = await auth.service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettings,
          managed_wire_feeds: nextFeeds,
        },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        return Response.json({ error: 'Could not update wire feed daily limit.' }, { status: 500 });
      }

      return Response.json({
        success: true,
        dailyLimit: nextLimit,
        message: `${targetFeed.name} daily limit updated to ${nextLimit}/day.`,
      });
    }

    if (body.action === 'update_wire') {
      const wireId = typeof body.wire_id === 'string' ? body.wire_id.trim() : '';
      const wireName = typeof body.name === 'string' ? body.name.trim() : '';
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      const region = typeof body.region === 'string' ? body.region.trim() : '';
      const category = typeof body.category === 'string' ? body.category.trim() : '';
      const priorityTier = getPriorityTier(body.priorityTier);
      if (!wireId || !wireName || !rawUrl || !region || !category ||
        wireName.length > 200 || region.length > 100 || category.length > 100) {
        return Response.json({ error: 'All wire feed fields are required and must be within length limits.' }, { status: 400 });
      }
      if (priorityTier === null) {
        return Response.json({ error: 'Wire feed priority must be from 1 to 4.' }, { status: 400 });
      }
      const urlValidation = validateSourceUrl(rawUrl);
      if (!urlValidation.isValid || !urlValidation.normalizedUrl) {
        return Response.json({ error: `Invalid wire feed URL: ${urlValidation.error || 'Invalid URL.'}` }, { status: 400 });
      }

      const { data: settingsRow, error: settingsError } = await auth.service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Error reading newsroom wire feed settings:', settingsError);
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentSettings = getSettingsRecord(settingsRow?.value);
      const feeds = getConfiguredWireFeeds(currentSettings, OFFICIAL_NEWS_FEEDS);
      const index = feeds.findIndex((feed) => feed.id === wireId);
      if (index < 0) {
        return Response.json({ error: 'Wire feed not found.' }, { status: 404 });
      }
      if (feeds.some((feed) => feed.id !== wireId && feed.url === urlValidation.normalizedUrl)) {
        return Response.json({ error: 'A wire feed with this URL already exists.' }, { status: 409 });
      }

      const previousFeed = feeds[index];
      const updatedDailyLimit = body.dailyLimit !== undefined
        ? normalizeDailyLimit(body.dailyLimit, getFeedDailyLimit(previousFeed))
        : getFeedDailyLimit(previousFeed);
      const updatedFeed: ManagedWireFeed = {
        ...previousFeed,
        name: wireName,
        url: urlValidation.normalizedUrl,
        region,
        category,
        priorityTier,
        dailyLimit: updatedDailyLimit,
      };
      const nextFeeds = feeds.map((feed) => feed.id === wireId ? updatedFeed : feed);
      const previousDisabled = getDisabledWireFeeds(currentSettings);
      const wasDisabled = previousDisabled.includes(previousFeed.id) ||
        previousDisabled.includes(previousFeed.url) ||
        previousDisabled.includes(previousFeed.name);
      const nextDisabled = withoutDisabledFeed(previousDisabled, previousFeed);
      if (wasDisabled) nextDisabled.push(updatedFeed.url);

      const { error: saveError } = await auth.service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettings,
          managed_wire_feeds: nextFeeds,
          disabled_wire_feeds: nextDisabled,
        },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        console.error('Error updating newsroom wire feed:', saveError);
        return Response.json({ error: 'Could not update the wire feed.' }, { status: 500 });
      }

      return Response.json({ success: true, message: `Wire feed "${wireName}" updated.` });
    }

    const { id, is_active, channel_name, category, region, language, country } = body;

    if (!id || typeof id !== 'string') {
      return Response.json({ error: 'Channel ID is required.' }, { status: 400 });
    }

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof is_active === 'boolean') updates.is_active = is_active;
    if (channel_name) updates.channel_name = channel_name.trim();
    if (category) updates.category = category.trim();
    if (region) updates.region = region.trim();
    if (language) updates.language = language.trim();
    if (country) updates.country = country.trim();

    const { service } = auth;
    const { data, error } = await service
      .from('youtube_sources')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating youtube source:', error);
      return Response.json({ error: 'Failed to update channel.' }, { status: 500 });
    }

    return Response.json({ success: true, channel: data });
  } catch (err) {
    console.error('Unexpected error in youtube channels PATCH:', err);
    return Response.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.review');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const userRole = auth.profile.role_key;
    if (!['owner', 'superadmin', 'admin', 'editor'].includes(userRole)) {
      return Response.json(
        { error: 'Only administrators and editors can manage wire feeds and channels.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const wireUrl = searchParams.get('wire_url');
    const wireName = searchParams.get('wire_name');
    const wireId = searchParams.get('wire_id');
    const resetWires = searchParams.get('reset_wires');
    const { service } = auth;

    // 1. Reset all wire feeds to default
    if (resetWires === 'true') {
      const { data: curSettings, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Error reading newsroom wire feed settings:', settingsError);
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentSettings = getSettingsRecord(curSettings?.value);
      const currentFeeds = getConfiguredWireFeeds(currentSettings, OFFICIAL_NEWS_FEEDS);
      const defaultUrls = new Set(OFFICIAL_NEWS_FEEDS.map((feed) => feed.url));
      const restoredFeeds = [
        ...OFFICIAL_NEWS_FEEDS.map((feed) => ({ ...feed, id: feed.url })),
        ...currentFeeds.filter((feed) => !defaultUrls.has(feed.url)),
      ];
      const { error: saveError } = await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettings,
          managed_wire_feeds: restoredFeeds,
          disabled_wire_feeds: [],
        },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        console.error('Error restoring newsroom wire feeds:', saveError);
        return Response.json({ error: 'Could not restore default wire feeds.' }, { status: 500 });
      }

      return Response.json({ success: true, message: 'All default wire feeds restored successfully.' });
    }

    // 2. Delete / remove a wire feed from monitoring
    if (wireId || wireUrl || wireName) {
      const { data: curSettings, error: settingsError } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();
      if (settingsError) {
        console.error('Error reading newsroom wire feed settings:', settingsError);
        return Response.json({ error: 'Could not load wire feed settings.' }, { status: 500 });
      }

      const currentSettings = getSettingsRecord(curSettings?.value);
      const feeds = getConfiguredWireFeeds(currentSettings, OFFICIAL_NEWS_FEEDS);
      const target = feeds.find((feed) => feed.id === wireId) ||
        feeds.find((feed) => feed.url === wireUrl) ||
        feeds.find((feed) => feed.name === wireName);
      if (!target) {
        return Response.json({ error: 'Wire feed not found.' }, { status: 404 });
      }
      const nextFeeds = feeds.filter((feed) => feed.id !== target.id);
      const nextDisabled = withoutDisabledFeed(getDisabledWireFeeds(currentSettings), target);
      const { error: saveError } = await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...currentSettings,
          managed_wire_feeds: nextFeeds,
          disabled_wire_feeds: nextDisabled,
        },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });
      if (saveError) {
        console.error('Error deleting newsroom wire feed:', saveError);
        return Response.json({ error: 'Could not delete the wire feed.' }, { status: 500 });
      }

      return Response.json({ success: true, message: 'Wire feed deleted from newsroom monitoring.' });
    }

    // 3. Delete YouTube source
    if (!id) {
      return Response.json({ error: 'Channel ID or wire_url is required.' }, { status: 400 });
    }

    const { error } = await service.from('youtube_sources').delete().eq('id', id);

    if (error) {
      console.error('Error deleting youtube source:', error);
      return Response.json({ error: 'Failed to delete channel.' }, { status: 500 });
    }

    return Response.json({ success: true, message: 'Channel deleted successfully.' });
  } catch (err) {
    console.error('Unexpected error in youtube channels DELETE:', err);
    return Response.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
