import { authenticateEmployeeRequest, isEmployeeAuthorization, requireRecentAuthentication } from '@/lib/employee-server';
import { getFacebookSettings, FacebookSettings } from '@/lib/social/facebook';

const EDIT_ROLES = ['owner', 'superadmin', 'admin'];

export async function GET(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    const settings = await getFacebookSettings(authorization.service);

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
    console.error('[Facebook Settings GET Error]:', err);
    return Response.json(
      { error: 'Failed to retrieve Facebook settings from database.' },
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
        { error: 'You do not have permission to modify Facebook distribution settings.' },
        { status: 403 }
      );
    }

    const reauthError = await requireRecentAuthentication(authorization, request);
    if (reauthError) return reauthError;

    let body: Partial<FacebookSettings>;
    try {
      body = (await request.json()) as Partial<FacebookSettings>;
    } catch {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const current = await getFacebookSettings(authorization.service);

    const newAccessToken =
      body.access_token && !body.access_token.includes('••••')
        ? body.access_token.trim()
        : current.access_token;

    const updatedSettings: FacebookSettings = {
      page_id: body.page_id !== undefined ? body.page_id.trim() : current.page_id,
      access_token: newAccessToken,
      auto_post_enabled: body.auto_post_enabled !== undefined ? Boolean(body.auto_post_enabled) : current.auto_post_enabled,
      default_hashtags: body.default_hashtags !== undefined ? body.default_hashtags.trim() : current.default_hashtags,
      include_link_in_post: body.include_link_in_post !== undefined ? Boolean(body.include_link_in_post) : current.include_link_in_post,
      last_tested_at: body.last_tested_at !== undefined ? body.last_tested_at : current.last_tested_at,
      page_name: body.page_name !== undefined ? body.page_name : current.page_name,
    };

    const { error: upsertError } = await authorization.service
      .from('site_settings')
      .upsert(
        {
          key: 'facebook_settings',
          value: updatedSettings,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

    if (upsertError) {
      console.error('[Facebook Settings POST Upsert Error]:', upsertError);
      return Response.json(
        { error: 'Failed to save Facebook configuration in site_settings.' },
        { status: 500 }
      );
    }

    await authorization.service.from('audit_logs').insert({
      actor_profile_id: authorization.user.id,
      action: 'settings.facebook.update',
      target_type: 'site_settings',
      target_id: 'facebook_settings',
      result: 'success',
      reason: `Updated Facebook Page settings (Auto-post: ${updatedSettings.auto_post_enabled ? 'ON' : 'OFF'}, Page ID: ${updatedSettings.page_id || 'none'})`,
      ...authorization.auditContext,
    });

    const maskedToken = updatedSettings.access_token
      ? `${updatedSettings.access_token.slice(0, 8)}••••••••${updatedSettings.access_token.slice(-4)}`
      : '';

    return Response.json({
      success: true,
      settings: {
        ...updatedSettings,
        has_token: Boolean(updatedSettings.access_token),
        masked_token: maskedToken,
      },
    });
  } catch (err: unknown) {
    console.error('[Facebook Settings POST Error]:', err);
    return Response.json(
      { error: 'Internal Server Error while saving Facebook configuration.' },
      { status: 500 }
    );
  }
}
