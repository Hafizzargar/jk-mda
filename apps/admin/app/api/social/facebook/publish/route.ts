import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { postArticleToFacebook } from '@/lib/social/facebook';
import { recordSocialBroadcast } from '@/lib/social/registry';

const PUBLISH_ROLES = ['owner', 'superadmin', 'admin', 'editor'];

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!PUBLISH_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to post articles to social channels.' },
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

    const { data: article, error: artError } = await authorization.service
      .from('articles')
      .select('id, title, slug, excerpt, content, featured_image_url, district, category, status, published_at')
      .eq('id', articleId)
      .maybeSingle();

    if (artError || !article) {
      return Response.json({ error: 'Article not found.' }, { status: 404 });
    }

    const postResult = await postArticleToFacebook(
      authorization.service,
      {
        ...article,
        image_url: article.featured_image_url,
      },
      body.force ? { force: true } : undefined
    );

    if (postResult.success) {
      if (!postResult.skipped) {
        await Promise.all([
          authorization.service.from('audit_logs').insert({
            actor_profile_id: authorization.user.id,
            action: 'social.facebook.published',
            target_type: 'article',
            target_id: article.id,
            result: 'success',
            reason: `Article "${article.title.slice(0, 50)}" published to Facebook Page (Post ID: ${postResult.postId})`,
            ...authorization.auditContext,
          }),
          recordSocialBroadcast(authorization.service, {
            articleId: article.id,
            platform: 'facebook',
            postId: postResult.postId,
            permalink: postResult.permalink,
          }),
        ]);
      }

      return Response.json({
        success: true,
        skipped: Boolean(postResult.skipped),
        message: postResult.skipped
          ? 'Article is already live on Facebook Page. Skipping duplicate broadcast.'
          : 'Successfully broadcasted article to Facebook Page!',
        postId: postResult.postId,
      });
    }

    return Response.json(
      {
        success: false,
        error: postResult.error || 'Failed to publish to Facebook.',
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('[Facebook Publish Route Error]:', err);
    return Response.json(
      { error: err?.message || 'Internal Server Error while publishing to Facebook.' },
      { status: 500 }
    );
  }
}
