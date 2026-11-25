import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { getFacebookSettings, testFacebookConnection } from '@/lib/social/facebook';

const EDIT_ROLES = ['owner', 'superadmin', 'admin'];

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!EDIT_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to test Facebook integration.' },
        { status: 403 }
      );
    }

    let body: { page_id?: string; access_token?: string } = {};
    try {
      body = await request.json();
    } catch {
      // Body may be empty if testing saved configuration
    }

    const current = await getFacebookSettings(authorization.service);

    const pageId = body.page_id?.trim() || current.page_id;
    const token =
      body.access_token && !body.access_token.includes('••••')
        ? body.access_token.trim()
        : current.access_token;

    if (!pageId || !token) {
      return Response.json(
        { error: 'Please enter both a Facebook Page ID and a Page Access Token to test.' },
        { status: 400 }
      );
    }

    const testResult = await testFacebookConnection(pageId, token);

    if (testResult.success) {
      // Record successful test verification into site_settings
      await authorization.service
        .from('site_settings')
        .upsert(
          {
            key: 'facebook_settings',
            value: {
              ...current,
              page_id: pageId,
              access_token: token,
              last_tested_at: new Date().toISOString(),
              page_name: testResult.name || null,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );

      await authorization.service.from('audit_logs').insert({
        actor_profile_id: authorization.user.id,
        action: 'settings.facebook.tested',
        target_type: 'site_settings',
        target_id: 'facebook_settings',
        result: 'success',
        reason: `Verified Facebook Page connection for "${testResult.name}" (ID: ${testResult.id})`,
        ...authorization.auditContext,
      });

      return Response.json({
        success: true,
        message: `Successfully connected to Facebook Page "${testResult.name}"!`,
        page: testResult,
      });
    }

    return Response.json(
      {
        success: false,
        error: testResult.error || 'Failed to authenticate with Meta Facebook Graph API.',
      },
      { status: 400 }
    );
  } catch (err: unknown) {
    console.error('[Facebook Test Connection Route Error]:', err);
    return Response.json(
      { error: 'Internal Server Error while testing Facebook connection.' },
      { status: 500 }
    );
  }
}
