import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { resolveChannelFromUrlOrHandle } from '@/lib/newsroom/youtube-monitor';
import { OFFICIAL_NEWS_FEEDS } from '@/lib/newsroom/news-intel';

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

    // Read disabled_wire_feeds and custom_wire_feeds from site_settings
    const { data: settingsRow } = await service
      .from('site_settings')
      .select('value')
      .eq('key', 'newsroom_auto_pilot')
      .maybeSingle();

    const disabledFeeds: string[] = Array.isArray(settingsRow?.value?.disabled_wire_feeds)
      ? settingsRow.value.disabled_wire_feeds
      : [];

    const customFeeds: any[] = Array.isArray(settingsRow?.value?.custom_wire_feeds)
      ? settingsRow.value.custom_wire_feeds
      : [];

    const allFeeds = [...OFFICIAL_NEWS_FEEDS, ...customFeeds];

    const wireFeeds = allFeeds.map((feed) => {
      const isDisabled = disabledFeeds.includes(feed.url) || disabledFeeds.includes(feed.name);
      let region = feed.region || 'Jammu & Kashmir';
      let category = feed.category || 'Regional News';
      if (!feed.region) {
        if (
          feed.name.includes('Al Jazeera') ||
          feed.name.includes('BBC') ||
          feed.name.includes('South China') ||
          feed.name.includes('Iran')
        ) {
          region = 'Global Desk';
          category = 'International';
        } else if (feed.name.includes('PIB') || feed.name.includes('AIR') || feed.name.includes('DD News') || feed.name.includes('The Hindu')) {
          region = 'National';
          category = 'National Affairs';
        }
      }
      return {
        ...feed,
        type: 'rss',
        status: isDisabled ? 'disabled' : 'active',
        region,
        category,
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
      const wireUrl = (body.wire_url || body.url || '').trim();
      const wireName = (body.wire_name || body.name || '').trim();
      const region = (body.region || 'Jammu & Kashmir').trim();
      const category = (body.category || 'Regional Wire').trim();

      if (!wireUrl || !wireName) {
        return Response.json({ error: 'Wire feed name and valid RSS URL are required.' }, { status: 400 });
      }

      const { data: curSettings } = await auth.service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const customFeeds = Array.isArray(curSettings?.value?.custom_wire_feeds)
        ? curSettings.value.custom_wire_feeds
        : [];

      if (customFeeds.some((f: any) => f.url === wireUrl)) {
        return Response.json({ error: 'This wire feed is already registered.' }, { status: 409 });
      }

      customFeeds.push({ name: wireName, url: wireUrl, region, category });

      // If it was previously disabled, remove it from disabled list
      const existingDisabled: string[] = Array.isArray(curSettings?.value?.disabled_wire_feeds)
        ? curSettings.value.disabled_wire_feeds.filter((u: string) => u !== wireUrl && u !== wireName)
        : [];

      await auth.service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...(curSettings?.value || {}),
          disabled_wire_feeds: existingDisabled,
          custom_wire_feeds: customFeeds,
        },
        updated_at: new Date().toISOString(),
      });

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
      const enabled = Boolean(body.enabled);
      if (!wireUrl && !wireName) {
        return Response.json({ error: 'wire_url or wire_name is required.' }, { status: 400 });
      }

      const { service } = auth;
      const { data: settingsRow } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const currentVal = settingsRow?.value || {};
      const prevDisabled: string[] = Array.isArray(currentVal.disabled_wire_feeds)
        ? currentVal.disabled_wire_feeds
        : [];

      let nextDisabled: string[];
      if (enabled) {
        nextDisabled = prevDisabled.filter((item) => item !== wireUrl && item !== wireName);
      } else {
        const targetKey = wireUrl || wireName;
        nextDisabled = prevDisabled.includes(targetKey) ? prevDisabled : [...prevDisabled, targetKey];
      }

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: { ...currentVal, disabled_wire_feeds: nextDisabled },
        updated_at: new Date().toISOString(),
        updated_by: auth.profile.id,
      });

      return Response.json({
        success: true,
        status: enabled ? 'active' : 'disabled',
      });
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
    const resetWires = searchParams.get('reset_wires');
    const { service } = auth;

    // 1. Reset all wire feeds to default
    if (resetWires === 'true') {
      const { data: curSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...(curSettings?.value || {}),
          disabled_wire_feeds: [],
        },
        updated_at: new Date().toISOString(),
      });

      return Response.json({ success: true, message: 'All default wire feeds restored successfully.' });
    }

    // 2. Delete / remove a wire feed from monitoring
    if (wireUrl || wireName) {
      const { data: curSettings } = await service
        .from('site_settings')
        .select('value')
        .eq('key', 'newsroom_auto_pilot')
        .maybeSingle();

      const existingDisabled: string[] = Array.isArray(curSettings?.value?.disabled_wire_feeds)
        ? curSettings.value.disabled_wire_feeds
        : [];

      const customFeeds: any[] = Array.isArray(curSettings?.value?.custom_wire_feeds)
        ? curSettings.value.custom_wire_feeds
        : [];

      const targetUrl = wireUrl || '';
      const targetName = wireName || '';

      if (targetUrl && !existingDisabled.includes(targetUrl)) {
        existingDisabled.push(targetUrl);
      }
      if (targetName && !existingDisabled.includes(targetName)) {
        existingDisabled.push(targetName);
      }

      const updatedCustom = customFeeds.filter(
        (f) => f.url !== targetUrl && f.name !== targetName
      );

      await service.from('site_settings').upsert({
        key: 'newsroom_auto_pilot',
        value: {
          ...(curSettings?.value || {}),
          disabled_wire_feeds: existingDisabled,
          custom_wire_feeds: updatedCustom,
        },
        updated_at: new Date().toISOString(),
      });

      return Response.json({ success: true, message: 'Wire feed removed from autonomous monitoring.' });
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
