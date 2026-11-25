import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getFacebookSettings } from '@/lib/social/facebook';
import { getInstagramSettings } from '@/lib/social/instagram';
import { getSocialBroadcastRegistry } from '@/lib/social/registry';

const EDIT_ROLES = ['owner', 'superadmin', 'admin', 'editor'];

export async function GET(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    const [registry, fbSettings, igSettings] = await Promise.all([
      getSocialBroadcastRegistry(authorization.service),
      getFacebookSettings(authorization.service),
      getInstagramSettings(authorization.service),
    ]);

    return Response.json({
      registry,
      autoPost: {
        facebook: Boolean(fbSettings.auto_post_enabled),
        instagram: Boolean(igSettings.auto_post_enabled),
      },
      pageConfigured: {
        facebook: Boolean(fbSettings.page_id && fbSettings.access_token),
        instagram: Boolean(igSettings.account_id && igSettings.access_token),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Social Status GET Error]:', msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!EDIT_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to modify social distribution settings.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { platform, autoPost } = body;

    if (!platform || !['facebook', 'instagram'].includes(platform)) {
      return Response.json(
        { error: 'Valid platform ("facebook" or "instagram") is required.' },
        { status: 400 }
      );
    }

    if (typeof autoPost !== 'boolean') {
      return Response.json(
        { error: 'autoPost must be a boolean.' },
        { status: 400 }
      );
    }

    if (platform === 'facebook') {
      const current = await getFacebookSettings(authorization.service);
      const updated = { ...current, auto_post_enabled: autoPost };
      await authorization.service.from('site_settings').upsert({
        key: 'facebook_settings',
        value: updated,
        updated_at: new Date().toISOString(),
      });
    } else {
      const current = await getInstagramSettings(authorization.service);
      const updated = { ...current, auto_post_enabled: autoPost };
      await authorization.service.from('site_settings').upsert({
        key: 'instagram_settings',
        value: updated,
        updated_at: new Date().toISOString(),
      });
    }

    await authorization.service.from('audit_logs').insert({
      actor_profile_id: authorization.user.id,
      action: `social.${platform}.auto_post_toggled`,
      target_type: 'site_settings',
      result: 'success',
      reason: `Auto-post to ${platform === 'facebook' ? 'Facebook' : 'Instagram'} set to ${autoPost ? 'ENABLED' : 'DISABLED'}`,
      ...authorization.auditContext,
    });

    return Response.json({
      success: true,
      platform,
      autoPost,
      message: `Auto-broadcast to ${platform === 'facebook' ? 'Facebook' : 'Instagram'} ${autoPost ? 'enabled' : 'disabled'}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Social Status POST Error]:', msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
