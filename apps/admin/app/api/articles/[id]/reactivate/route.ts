import { authorizeEmployeeRequest, isEmployeeAuthorization, requireRecentAuthentication } from '@/lib/employee-server';
import { UUID_PATTERN } from '@/lib/article-validation';
import { getInstagramSettings, postArticleToInstagram } from '@/lib/social/instagram';
import { getFacebookSettings, postArticleToFacebook } from '@/lib/social/facebook';
import { recordSocialBroadcast } from '@/lib/social/registry';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    let authorization = await authorizeEmployeeRequest(request, 'article.publish');
    if (!isEmployeeAuthorization(authorization)) {
      authorization = await authorizeEmployeeRequest(request, 'article.review');
      if (!isEmployeeAuthorization(authorization)) {
        return authorization;
      }
    }

    const reauthResponse = await requireRecentAuthentication(authorization, request);
    if (reauthResponse) {
      return reauthResponse;
    }

    const { userClient } = authorization;
    const { id } = await context.params;

    if (!id || typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      return new Response(JSON.stringify({ error: 'Invalid article ID' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let targetStatus = 'published';
    try {
      const body = await request.json();
      if (body && typeof body === 'object' && 'target_status' in body && typeof body.target_status === 'string') {
        if (['published', 'review', 'draft'].includes(body.target_status)) {
          targetStatus = body.target_status;
        }
      }
    } catch {
      // Body is optional
    }

    const { data, error } = await userClient.rpc('reactivate_article', {
      p_article_id: id,
      p_target_status: targetStatus,
    });

    if (error) {
      console.error('reactivate_article RPC failed:', error);

      if (error.code === '22P02') {
        return new Response(JSON.stringify({ error: 'Invalid article ID' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (error.code === 'P0001') {
        if (error.message === 'Article not found') {
          return new Response(JSON.stringify({ error: 'Article not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (
          error.message === 'Article publish or review permission required' ||
          error.message.includes('permission required')
        ) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (
          error.message === 'Only inactive/archived articles can be reactivated' ||
          error.message.includes('Archived articles can only transition')
        ) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      return new Response(JSON.stringify({ error: error.message || 'Unable to reactivate article' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Trigger Social Media (Instagram & Facebook) auto-post if target is published and enabled
    if (data && !error && targetStatus === 'published') {
      const service = authorization.service;
      const artData = {
        ...(data as any),
        image_url: (data as any).featured_image_url || (data as any).image_url,
      };
      getInstagramSettings(service)
        .then(async (igConfig) => {
          if (igConfig.auto_post_enabled && igConfig.account_id && igConfig.access_token) {
            const res = await postArticleToInstagram(service, artData);
            if (res.success) {
              await recordSocialBroadcast(service, {
                articleId: artData.id,
                platform: 'instagram',
                postId: res.postId,
                permalink: res.permalink,
              });
            }
          }
        })
        .catch((igErr) => console.warn('[Auto-Post Instagram] Non-blocking warning:', igErr?.message));

      getFacebookSettings(service)
        .then(async (fbConfig) => {
          if (fbConfig.auto_post_enabled && fbConfig.page_id && fbConfig.access_token) {
            const res = await postArticleToFacebook(service, artData);
            if (res.success) {
              await recordSocialBroadcast(service, {
                articleId: artData.id,
                platform: 'facebook',
                postId: res.postId,
                permalink: res.permalink,
              });
            }
          }
        })
        .catch((fbErr) => console.warn('[Auto-Post Facebook] Non-blocking warning:', fbErr?.message));
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    console.error('Error reactivating article:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}
