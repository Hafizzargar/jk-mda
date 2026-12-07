import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getInstagramSettings, testInstagramConnection } from '@/lib/social/instagram';

const EDIT_ROLES = ['owner', 'superadmin', 'admin'];

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!EDIT_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to test Instagram integration.' },
        { status: 403 }
      );
    }

    let body: { account_id?: string; access_token?: string } = {};
    try {
      body = await request.json();
    } catch {
      // Body may be empty if testing saved configuration
    }

    const current = await getInstagramSettings(authorization.service);

    const accountId = body.account_id?.trim() || current.account_id;
    const token =
      body.access_token && !body.access_token.includes('••••')
        ? body.access_token.trim()
        : current.access_token;

    if (!accountId || !token) {
      return Response.json(
        { error: 'Please enter both an Instagram Business Account ID and an Access Token to test.' },
        { status: 400 }
      );
    }

    const testResult = await testInstagramConnection(accountId, token);

    if (testResult.success) {
      // Automatically record successful test verification into site_settings
      await authorization.service
        .from('site_settings')
        .upsert(
          {
            key: 'instagram_settings',
            value: {
              ...current,
              account_id: accountId,
              access_token: token,
              last_tested_at: new Date().toISOString(),
              account_username: testResult.username || null,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );

      await authorization.service.from('audit_logs').insert({
        actor_profile_id: authorization.user.id,
        action: 'settings.instagram.tested',
        target_type: 'site_settings',
        target_id: 'instagram_settings',
        result: 'success',
        reason: `Verified Instagram connection for @${testResult.username || 'unknown'}`,
        ...authorization.auditContext,
      });

      return Response.json({
        success: true,
        message: `Successfully connected to Instagram account @${testResult.username || 'unknown'}!`,
        account: testResult,
      });
    }

    return Response.json(
      {
        success: false,
        error: testResult.error || 'Failed to authenticate with Meta Graph API.',
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('[Instagram Test Error]:', err);
    return Response.json(
      { error: err?.message || 'Internal Server Error while testing Instagram connection.' },
      { status: 500 }
    );
  }
}
