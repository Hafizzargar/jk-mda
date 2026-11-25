import { authenticateEmployeeRequest, isEmployeeAuthorization, requireRecentAuthentication } from '@/lib/employee-server';
import { getInstagramSettings, InstagramSettings } from '@/lib/social/instagram';

const EDIT_ROLES = ['owner', 'superadmin', 'admin'];

export async function GET(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    const settings = await getInstagramSettings(authorization.service);

    // Mask access token for security when sending to client
    const maskedToken = settings.access_token
      ? `${settings.access_token.slice(0, 8)}••••••••${settings.access_token.slice(-4)}`
      : '';

    return Response.json({
      settings: {
        ...settings,
        has_token: Boolean(settings.access_token),
        masked_token: maskedToken,
      },
      can_manage: EDIT_ROLES.includes(authorization.profile.role_key),
    });
  } catch (err: unknown) {
    console.error('[Instagram Settings GET Error]:', err);
    return Response.json(
      { error: 'Failed to retrieve Instagram settings from database.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!EDIT_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to modify Instagram distribution settings.' },
        { status: 403 }
      );
    }

    const reauthError = await requireRecentAuthentication(authorization, request);
    if (reauthError) return reauthError;

    let body: Partial<InstagramSettings>;
    try {
      body = (await request.json()) as Partial<InstagramSettings>;
    } catch {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const current = await getInstagramSettings(authorization.service);

    // If access_token in body is empty or matches masked pattern, preserve existing token
    const newAccessToken =
      body.access_token && !body.access_token.includes('••••')
        ? body.access_token.trim()
        : current.access_token;

    const updatedSettings: InstagramSettings = {
      account_id: body.account_id !== undefined ? body.account_id.trim() : current.account_id,
      access_token: newAccessToken,
      auto_post_enabled: body.auto_post_enabled !== undefined ? Boolean(body.auto_post_enabled) : current.auto_post_enabled,
      default_hashtags: body.default_hashtags !== undefined ? body.default_hashtags.trim() : current.default_hashtags,
      include_link_in_caption: body.include_link_in_caption !== undefined ? Boolean(body.include_link_in_caption) : current.include_link_in_caption,
      last_tested_at: body.last_tested_at !== undefined ? body.last_tested_at : current.last_tested_at,
      account_username: body.account_username !== undefined ? body.account_username : current.account_username,
    };

    const { error: upsertError } = await authorization.service
      .from('site_settings')
      .upsert(
        {
          key: 'instagram_settings',
          value: updatedSettings,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

    if (upsertError) {
      console.error('[Instagram Settings POST Upsert Error]:', upsertError);
      return Response.json(
        { error: 'Failed to save Instagram configuration in site_settings.' },
        { status: 500 }
      );
    }

    await authorization.service.from('audit_logs').insert({
      actor_profile_id: authorization.user.id,
      action: 'settings.instagram.updated',
      target_type: 'site_settings',
      target_id: 'instagram_settings',
      result: 'success',
      reason: `Updated Instagram distribution: auto_post=${updatedSettings.auto_post_enabled}, account=${updatedSettings.account_id || 'none'}`,
      ...authorization.auditContext,
    });

    return Response.json({
      success: true,
      message: 'Instagram distribution settings saved successfully.',
      settings: {
        ...updatedSettings,
        has_token: Boolean(updatedSettings.access_token),
        masked_token: updatedSettings.access_token
          ? `${updatedSettings.access_token.slice(0, 8)}••••••••${updatedSettings.access_token.slice(-4)}`
          : '',
      },
    });
  } catch (err: unknown) {
    console.error('[Instagram Settings POST Error]:', err);
    return Response.json(
      { error: 'Internal Server Error while saving Instagram settings.' },
      { status: 500 }
    );
  }
}
