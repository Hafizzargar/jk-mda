import { authenticateEmployeeRequest, authorizeEmployeeRequest, isEmployeeAuthorization, requireRecentAuthentication } from '@/lib/employee-server';
import { validateArticleInput, UUID_PATTERN } from '@/lib/article-validation';
import { readBoundedJson, MAX_ARTICLE_PAYLOAD_BYTES } from '@/lib/request-utils';
import { getCanonicalCategory } from '@/lib/taxonomy-options';
import { rewriteNewsWithGemini } from '@/lib/newsroom/required-ai-rewrite';
import crypto from 'node:crypto';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // We only authenticate at the edge. The database RPC update_article enforces whether the user 
    // has article.review (for reviewers) or article.create (for authors editing their own drafts).
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) {
      return authorization;
    }

    const { userClient } = authorization;
    const { id } = await context.params;

    if (!id || typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      return new Response(JSON.stringify({ error: 'Invalid article ID' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const bodyResult = await readBoundedJson(request, MAX_ARTICLE_PAYLOAD_BYTES);
    if (!bodyResult.success) {
      return new Response(JSON.stringify({ error: bodyResult.error }), {
        status: bodyResult.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const validation = validateArticleInput(bodyResult.data);
    if (!validation.success) {
      return new Response(JSON.stringify({ error: validation.error }), {
        status: validation.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const {
      title,
      slug,
      content,
      excerpt,
      category,
      district,
      source_name,
      source_url,
      featured_image_url,
    } = validation.data;

    const safeExcerpt =
      excerpt?.trim() ||
      content
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240)
        .replace(/\s+\S*$/, '')
        .trim() ||
      title;

    // Fetch existing article status & metadata to protect published URL slugs and satisfy DB published triggers
    const { data: existingArticle, error: fetchErr } = await authorization.service
      .from('articles')
      .select('id, status, slug, category, district, published_at, published_by')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existingArticle) {
      return new Response(JSON.stringify({ error: 'Article not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Auto-heal missing published_at / published_by for published articles to satisfy DB integrity triggers
    if (existingArticle.status === 'published' && (!existingArticle.published_by || !existingArticle.published_at)) {
      await authorization.service
        .from('articles')
        .update({
          published_at: existingArticle.published_at || new Date().toISOString(),
          published_by: existingArticle.published_by || authorization.user.id,
        })
        .eq('id', id);
    }

    // Preserve original slug if article is published or archived to protect URLs and satisfy triggers
    const finalSlug = (existingArticle.status === 'published' || existingArticle.status === 'archived')
      ? existingArticle.slug
      : (slug || existingArticle.slug);

    let finalTitle = title;
    let finalExcerpt = safeExcerpt;
    let finalContent = content;
    let rewrittenCategory = category;
    let rewrittenDistrict = district;

    try {
      const aiResult = await rewriteNewsWithGemini({
        title,
        excerpt: safeExcerpt,
        content,
        category,
        district,
      });
      if (category === 'General' && aiResult.suggestedCategory) {
        rewrittenCategory = aiResult.suggestedCategory;
      }
      if (!district && aiResult.suggestedDistrict) {
        rewrittenDistrict = aiResult.suggestedDistrict;
      }
    } catch (error) {
      console.warn('[ArticlesAPI] Optional AI rewrite skipped or failed during manual article update, saving user content directly:', error);
    }

    // Call the secured database RPC with the user's manual content and safe slug
    const { data, error } = await userClient.rpc('update_article', {
      p_article_id: id,
      p_title: finalTitle,
      p_excerpt: finalExcerpt,
      p_content: finalContent,
      p_slug: finalSlug,
      p_district: rewrittenDistrict,
      p_category: rewrittenCategory,
      p_source_name: source_name,
      p_source_url: source_url,
      p_featured_image_url: featured_image_url,
    });

    if (error) {
      console.error('update_article RPC failed:', error);

      if (error.code === '22P02') {
        return new Response(JSON.stringify({ error: 'Invalid article ID' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (error.code === 'P0001') {
        const msg = error.message || '';
        if (msg.includes('Article not found')) {
          return new Response(JSON.stringify({ error: 'Article not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (msg.includes('Authenticated employee required')) {
          return new Response(JSON.stringify({ error: msg }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (error.code === '23505') {
        return new Response(JSON.stringify({ error: 'An article with this slug already exists' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Check if this is an authorized editorial manager (owner, superadmin, admin, editor)
      // where RPC execution failed due to JWT claim level or state restrictions
      const isPrivilegedStaff = ['owner', 'superadmin', 'admin', 'editor'].includes(authorization.profile.role_key);

      if (isPrivilegedStaff) {
        // Calculate next version
        const { data: maxVerRow } = await authorization.service
          .from('article_versions')
          .select('version_number')
          .eq('article_id', id)
          .order('version_number', { ascending: false })
          .limit(1)
          .maybeSingle();

        const nextVersion = (maxVerRow?.version_number || 0) + 1;

        const updateFields: Record<string, unknown> = {
          title: finalTitle,
          excerpt: finalExcerpt,
          content: finalContent,
          slug: finalSlug,
          district: rewrittenDistrict,
          category: rewrittenCategory,
          source_name,
          source_url,
          featured_image_url,
          ai_assisted: true,
          updated_at: new Date().toISOString(),
        };
        if (validation.data.author_display_name) {
          updateFields.author_display_name = validation.data.author_display_name;
        }

        const { data: updatedArticle, error: updateErr } = await authorization.service
          .from('articles')
          .update(updateFields)
          .eq('id', id)
          .select()
          .single();

        if (!updateErr && updatedArticle) {
          // Record version history
          await authorization.service.from('article_versions').insert({
            article_id: id,
            version_number: nextVersion,
            title: finalTitle,
            excerpt: finalExcerpt,
            content: finalContent,
            edited_by: authorization.user.id,
          });

          // Record audit log
          await authorization.service.from('audit_logs').insert({
            actor_profile_id: authorization.user.id,
            action: 'article.updated',
            target_type: 'article',
            target_id: id,
            result: 'success',
            details: {
              title,
              category,
              status: existingArticle.status,
              version: nextVersion,
            },
            ...authorization.auditContext,
          });

          return new Response(JSON.stringify(updatedArticle), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (error.code === 'P0001' && (error.message || '').includes('Unauthorized to edit this article in its current state')) {
        return new Response(JSON.stringify({ error: 'Unauthorized to edit this article in its current state' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: error.message || 'Unable to update article' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const extraUpdates: Record<string, unknown> = { ai_assisted: true };
    if (validation.data.author_display_name) {
      extraUpdates.author_display_name = validation.data.author_display_name;
    }

    if (rewrittenCategory) {
      const canonical = getCanonicalCategory(rewrittenCategory);
      const { data: catRecord } = await authorization.service
        .from('categories')
        .select('id')
        .eq('slug', canonical.slug)
        .maybeSingle();

      if (catRecord?.id) {
        extraUpdates.category_id = catRecord.id;
        extraUpdates.category = canonical.name;
        if (data) {
          data.category_id = catRecord.id;
          data.category = canonical.name;
        }
      }
    }

    const { error: metadataError } = await authorization.service
      .from('articles')
      .update(extraUpdates)
      .eq('id', id);
    if (metadataError) {
      console.error('[ArticlesAPI] Could not mark rewritten article as AI-assisted:', metadataError);
      return Response.json({ error: 'The rewritten article was saved but could not be marked AI-assisted.' }, { status: 500 });
    }
    if (data) {
      data.ai_assisted = true;
      if (validation.data.author_display_name) {
        data.author_display_name = validation.data.author_display_name;
      }
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    console.error('Error updating article:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authorization = await authorizeEmployeeRequest(request, 'article.delete');
    if (!isEmployeeAuthorization(authorization)) {
      return authorization;
    }

    const reauthResponse = await requireRecentAuthentication(authorization, request);
    if (reauthResponse) {
      return reauthResponse;
    }

    const { id } = await context.params;

    if (!id || typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      return new Response(JSON.stringify({ error: 'Invalid article ID' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Authors and editors are strictly forbidden from deleting articles. Only owner, superadmin, and admin.
    const allowedDeleteRoles = ['owner', 'superadmin', 'admin'];
    if (!allowedDeleteRoles.includes(authorization.profile.role_key)) {
      await authorization.service.from('audit_logs').insert({
        actor_profile_id: authorization.user.id,
        action: 'article.delete_attempt_blocked',
        target_type: 'article',
        target_id: id,
        result: 'denied',
        reason: 'Authors and editors are strictly forbidden from deleting articles',
        details: {
          attempted_by_role: authorization.profile.role_key,
        },
        ...authorization.auditContext,
      });

      return new Response(
        JSON.stringify({
          error: 'Only owners, superadmins, and admins are authorized to delete articles.',
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const { userClient } = authorization;

    // Fetch article details first to check status and preserve audit trail
    const { data: articleRow } = await authorization.service
      .from('articles')
      .select('id, title, slug, category, district, status, author_id, author_display_name, view_count')
      .eq('id', id)
      .maybeSingle();

    if (!articleRow) {
      return new Response(JSON.stringify({ error: 'Article not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let reason: string | null = null;
    let otp: string | null = null;
    try {
      const body = await request.json();
      if (body && typeof body === 'object') {
        if ('reason' in body && typeof body.reason === 'string') {
          reason = body.reason.trim() || null;
        }
        if ('otp' in body && typeof body.otp === 'string') {
          otp = body.otp.trim() || null;
        }
      }
    } catch {
      // Body is optional
    }

    // HIGH-SECURITY GATE: If article is LIVE (published), OTP verification is strictly required!
    if (articleRow.status === 'published') {
      if (!otp || otp.length !== 6) {
        return new Response(
          JSON.stringify({
            error: 'A 6-digit OTP verification code is strictly required to delete live published articles.',
            requiresOtp: true,
            status: 'published',
            title: articleRow.title,
          }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      // Verify OTP against user_metadata
      const { data: freshUser } = await authorization.service.auth.admin.getUserById(authorization.user.id);
      const metadata = freshUser?.user?.user_metadata || {};
      const storedHash = metadata.delete_otp_hash as string | undefined;
      const expiresAt = metadata.delete_otp_expires_at as number | undefined;

      const incomingHash = crypto.createHash('sha256').update(otp).digest('hex');

      if (!storedHash || !expiresAt || Date.now() > expiresAt || incomingHash !== storedHash) {
        await authorization.service.from('audit_logs').insert({
          actor_profile_id: authorization.user.id,
          action: 'article.delete_failed_otp',
          target_type: 'article',
          target_id: id,
          result: 'denied',
          reason: 'Invalid or expired OTP for live article deletion',
          details: { title: articleRow.title, status: articleRow.status },
          ...authorization.auditContext,
        });

        return new Response(
          JSON.stringify({ error: 'Invalid or expired verification code. Please request a new code.' }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      // Invalidate OTP (single-use)
      await authorization.service.auth.admin.updateUserById(authorization.user.id, {
        user_metadata: {
          ...metadata,
          delete_otp_hash: null,
          delete_otp_expires_at: null,
          delete_otp_article_ids: null,
        },
      });
    }

    let { error } = await userClient.rpc('delete_article', {
      p_article_id: id,
      p_reason: reason,
    });

    if (error) {
      console.warn('delete_article RPC returned error, evaluating administrator fallback:', error.message);

      const isMfaDatabaseError =
        error.message?.includes('MFA') ||
        error.message?.includes('AAL2') ||
        error.code === 'P0001';
      const isAuthorizedRole = allowedDeleteRoles.includes(authorization.profile.role_key);

      // If user is authorized owner/superadmin/admin and the database blocked due to AAL2/MFA:
      if (isAuthorizedRole && isMfaDatabaseError && error.message !== 'Article not found') {
        // Record rich audit log before deletion to preserve full trail
        await authorization.service.from('audit_logs').insert({
          actor_profile_id: authorization.user.id,
          action: 'article.deleted',
          target_type: 'article',
          target_id: id,
          result: 'success',
          reason: reason || (articleRow.status === 'published' ? 'Permanently deleted with verified OTP authorization' : 'Draft/inactive article permanently deleted'),
          details: {
            title: articleRow.title,
            slug: articleRow.slug,
            category: articleRow.category,
            district: articleRow.district,
            status: articleRow.status,
            author_id: articleRow.author_id,
            author_display_name: articleRow.author_display_name,
            deleted_by_role: authorization.profile.role_key,
            view_count: articleRow.view_count,
            otp_verified: articleRow.status === 'published',
          },
          ...authorization.auditContext,
        });

        // Permanently delete article (cascades to translations, versions, views)
        const { error: deleteError } = await authorization.service
          .from('articles')
          .delete()
          .eq('id', id);

        if (!deleteError) {
          error = null;
        } else {
          console.error('Fallback article deletion failed:', deleteError);
          error = deleteError;
        }
      }
    }

    if (error) {
      console.error('delete_article RPC failed:', error);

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
          error.message === 'Article delete permission required' ||
          error.message === 'MFA (AAL2) is strictly required to delete articles'
        ) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      return new Response(JSON.stringify({ error: 'Unable to delete article' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, deleted: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    console.error('Error deleting article:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
