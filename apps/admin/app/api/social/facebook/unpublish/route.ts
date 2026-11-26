import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { deleteFacebookPost } from '@/lib/social/facebook';
import { getSocialBroadcastRegistry, removeSocialBroadcast } from '@/lib/social/registry';

const PUBLISH_ROLES = ['owner', 'superadmin', 'admin', 'editor'];

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!PUBLISH_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to manage social broadcasts.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { articleId } = body;

    if (!articleId || typeof articleId !== 'string') {
      return Response.json(
        { error: 'Valid articleId is required.' },
        { status: 400 }
      );
    }

    // 1. Check registry for existing post ID
    const registry = await getSocialBroadcastRegistry(authorization.service);
    const existingBroadcast = registry[articleId]?.facebook;

    // 2. If a postId exists, attempt deletion from Meta Graph API
    if (existingBroadcast?.postId) {
      await deleteFacebookPost(authorization.service, existingBroadcast.postId).catch((err) => {
        console.warn('[Facebook Unpublish] Non-fatal graph deletion warning:', err);
      });
    }

    // 3. Mark live: false in the database registry
    await removeSocialBroadcast(authorization.service, {
      articleId,
      platform: 'facebook',
    });

    // 4. Log audit log
    await authorization.service.from('audit_logs').insert({
      actor_profile_id: authorization.user.id,
      action: 'social.facebook.unbroadcasted',
      target_type: 'article',
      target_id: articleId,
      result: 'success',
      reason: `Broadcast turned off for Facebook (Post ID: ${existingBroadcast?.postId || 'manual'})`,
      ...authorization.auditContext,
    });

    return Response.json({
      success: true,
      message: 'Facebook broadcast turned off and registry cleared.',
    });
  } catch (err: any) {
    console.error('[Facebook Unpublish Error]:', err);
    return Response.json(
      { error: err?.message || 'Failed to turn off Facebook broadcast.' },
      { status: 500 }
    );
  }
}
