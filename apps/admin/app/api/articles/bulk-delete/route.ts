import { authenticateEmployeeRequest, authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { UUID_PATTERN } from '@/lib/article-validation';
import { unbroadcastArticleFromSocial } from '@/lib/social/registry';
import crypto from 'node:crypto';

export async function POST(request: Request) {
  try {
    const authorization = await authorizeEmployeeRequest(request, 'article.delete');
    if (!isEmployeeAuthorization(authorization)) {
      return authorization;
    }

    const allowedDeleteRoles = ['owner', 'superadmin', 'admin'];
    if (!allowedDeleteRoles.includes(authorization.profile.role_key)) {
      await authorization.service.from('audit_logs').insert({
        actor_profile_id: authorization.user.id,
        action: 'article.bulk_delete_blocked',
        target_type: 'articles',
        result: 'denied',
        reason: 'Role unauthorized to delete articles',
        details: { attempted_by_role: authorization.profile.role_key },
        ...authorization.auditContext,
      });

      return Response.json(
        { error: 'Only owners, superadmins, and admins are authorized to delete articles.' },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      articleIds?: unknown;
      otp?: unknown;
      reason?: unknown;
      requireOtp?: unknown;
    };

    const rawIds = Array.isArray(body?.articleIds) ? body.articleIds : [];
    const validIds = rawIds.filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id));

    if (validIds.length === 0) {
      return Response.json({ error: 'No valid article IDs provided' }, { status: 400 });
    }

    if (validIds.length > 100) {
      return Response.json({ error: 'Maximum batch deletion limit is 100 articles.' }, { status: 400 });
    }

    // Fetch existing articles from DB
    const { data: targetArticles, error: fetchErr } = await authorization.service
      .from('articles')
      .select('id, title, slug, category, district, status, author_id, author_display_name, view_count, source_url')
      .in('id', validIds);

    if (fetchErr || !targetArticles || targetArticles.length === 0) {
      return Response.json({ error: 'None of the requested articles could be found.' }, { status: 404 });
    }

    const liveArticles = targetArticles.filter((a) => a.status === 'published');
    const draftArticles = targetArticles.filter((a) => a.status !== 'published');
    const hasLiveArticles = liveArticles.length > 0;
    const otpRequired = hasLiveArticles || body.requireOtp === true;

    // HIGH-SECURITY GATE: If any article is LIVE or requireOtp is requested (e.g. AI History), OTP is strictly required!
    if (otpRequired) {
      const providedOtp = typeof body.otp === 'string' ? body.otp.trim() : '';

      if (!providedOtp || providedOtp.length !== 6) {
        return Response.json(
          {
            error: 'A 6-digit OTP authorization code is required to delete live published articles.',
            requiresOtp: true,
            liveCount: liveArticles.length,
            totalCount: targetArticles.length,
          },
          { status: 403 }
        );
      }

      // Verify OTP stored in user_metadata
      const { data: freshUser } = await authorization.service.auth.admin.getUserById(authorization.user.id);
      const metadata = freshUser?.user?.user_metadata || {};

      const storedHash = metadata.delete_otp_hash as string | undefined;
      const expiresAt = metadata.delete_otp_expires_at as number | undefined;

      const incomingHash = crypto.createHash('sha256').update(providedOtp).digest('hex');

      if (!storedHash || !expiresAt || Date.now() > expiresAt || incomingHash !== storedHash) {
        await authorization.service.from('audit_logs').insert({
          actor_profile_id: authorization.user.id,
          action: 'article.bulk_delete_failed_otp',
          target_type: 'articles',
          result: 'denied',
          reason: 'Invalid or expired OTP for live article deletion',
          details: {
            live_count: liveArticles.length,
            attempted_count: targetArticles.length,
          },
          ...authorization.auditContext,
        });

        return Response.json(
          { error: 'Invalid or expired authorization code. Please request a new code.' },
          { status: 403 }
        );
      }

      // Clear the OTP to prevent replay attacks (Single-use security)
      await authorization.service.auth.admin.updateUserById(authorization.user.id, {
        user_metadata: {
          ...metadata,
          delete_otp_hash: null,
          delete_otp_expires_at: null,
          delete_otp_article_ids: null,
        },
      });
    }

    const deleteReason = typeof body.reason === 'string' && body.reason.trim()
      ? body.reason.trim()
      : otpRequired
      ? 'Bulk deletion with verified OTP authorization'
      : 'Bulk clean-up of drafts/inactive stories';

    // Record rich audit log for entire batch
    await authorization.service.from('audit_logs').insert({
      actor_profile_id: authorization.user.id,
      action: 'article.bulk_deleted',
      target_type: 'articles',
      result: 'success',
      reason: deleteReason,
      details: {
        total_deleted: targetArticles.length,
        live_count: liveArticles.length,
        draft_count: draftArticles.length,
        otp_verified: otpRequired,
        deleted_articles: targetArticles.map((a) => ({
          id: a.id,
          title: a.title,
          slug: a.slug,
          status: a.status,
          category: a.category,
        })),
      },
      ...authorization.auditContext,
    });

    // Execute bulk delete from database
    const actualIdsToDelete = targetArticles.map((a) => a.id);
    const { error: deleteErr } = await authorization.service
      .from('articles')
      .delete()
      .in('id', actualIdsToDelete);

    if (deleteErr) {
      console.error('Bulk article deletion failed:', deleteErr);
      return Response.json({ error: 'Failed to delete articles from database.' }, { status: 500 });
    }

    // Best-effort sync cleanup for matching approved ai_drafts records
    const deletedSourceUrls = Array.from(
      new Set(targetArticles.map((a) => (typeof a.source_url === 'string' ? a.source_url.trim() : '')).filter(Boolean))
    );
    if (deletedSourceUrls.length > 0) {
      await authorization.service
        .from('ai_drafts')
        .delete()
        .eq('status', 'approved')
        .in('source_url', deletedSourceUrls);
    }

    // Clean up social broadcasts from Facebook & Instagram for deleted articles
    for (const a of targetArticles) {
      unbroadcastArticleFromSocial(authorization.service, a.id).catch(() => {});
    }

    return Response.json({
      success: true,
      deletedCount: targetArticles.length,
      liveCount: liveArticles.length,
      draftCount: draftArticles.length,
      message: otpRequired
        ? `Successfully purged ${targetArticles.length} article(s) with verified OTP authorization.`
        : `Successfully deleted ${targetArticles.length} draft/inactive article(s).`,
    });
  } catch (err: unknown) {
    console.error('Error in bulk article deletion:', err);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
