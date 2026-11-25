import { authenticateEmployeeRequest, authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { UUID_PATTERN } from '@/lib/article-validation';
import { sendArticleDeleteOtpEmail } from '@/lib/mailer';
import crypto from 'node:crypto';

export async function POST(request: Request) {
  try {
    const authorization = await authorizeEmployeeRequest(request, 'article.delete');
    if (!isEmployeeAuthorization(authorization)) {
      return authorization;
    }

    const allowedDeleteRoles = ['owner', 'superadmin', 'admin'];
    if (!allowedDeleteRoles.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'Only owners, superadmins, and admins are authorized to delete articles.' },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as { articleIds?: unknown };
    const rawIds = Array.isArray(body?.articleIds) ? body.articleIds : [];
    const validIds = rawIds.filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id));

    if (validIds.length === 0) {
      return Response.json({ error: 'No valid article IDs provided' }, { status: 400 });
    }

    if (validIds.length > 100) {
      return Response.json({ error: 'Cannot delete more than 100 articles in a single operation' }, { status: 400 });
    }

    // Inspect target articles in database to determine live count
    const { data: targetArticles, error: fetchErr } = await authorization.service
      .from('articles')
      .select('id, title, status')
      .in('id', validIds);

    if (fetchErr || !targetArticles || targetArticles.length === 0) {
      return Response.json({ error: 'None of the requested articles could be found.' }, { status: 404 });
    }

    const liveArticles = targetArticles.filter((a) => a.status === 'published');
    const liveCount = liveArticles.length;
    const totalCount = targetArticles.length;

    // Generate cryptographically secure 6-digit OTP code
    const codeNumber = crypto.randomInt(100000, 999999);
    const code = String(codeNumber);
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes validity

    // Store hash in user metadata
    await authorization.service.auth.admin.updateUserById(authorization.user.id, {
      user_metadata: {
        ...authorization.user.user_metadata,
        delete_otp_hash: codeHash,
        delete_otp_expires_at: expiresAt,
        delete_otp_article_ids: validIds,
      },
    });

    const userEmail = authorization.user.email;
    if (!userEmail) {
      return Response.json({ error: 'No verified email associated with administrator account.' }, { status: 400 });
    }

    const displayName = authorization.user.user_metadata?.display_name || 'Administrator';
    const sampleTitles = targetArticles.slice(0, 3).map((a) => a.title);

    const mailResult = await sendArticleDeleteOtpEmail({
      to: userEmail,
      displayName,
      code,
      articleCount: totalCount,
      liveArticleCount: liveCount,
      sampleTitles,
    });

    if (!mailResult.success) {
      console.warn('[Article Delete OTP Warning]: Nodemailer dispatch failed:', mailResult.error);
    }

    // Mask recipient email for UI response
    const emailParts = userEmail.split('@');
    const maskedEmail = emailParts[0].slice(0, 3) + '***@' + emailParts[1];

    return Response.json({
      success: true,
      message: `A 6-digit verification code has been dispatched to ${maskedEmail}`,
      maskedEmail,
      liveCount,
      totalCount,
      expiresInSeconds: 300,
    });
  } catch (err: unknown) {
    console.error('Error in article deletion OTP dispatch:', err);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
