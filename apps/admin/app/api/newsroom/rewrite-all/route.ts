import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { DuplicateTopicError, rewriteNewsWithGemini } from '@/lib/newsroom/required-ai-rewrite';
import { loadExistingNewsFingerprintSet } from '@/lib/newsroom/duplicate-guard';

export async function POST(request: Request) {
  try {
    let activeAuth = await authorizeEmployeeRequest(request, 'article.edit');
    if (!isEmployeeAuthorization(activeAuth)) {
      const authCreate = await authorizeEmployeeRequest(request, 'article.create');
      if (!isEmployeeAuthorization(authCreate)) {
        return activeAuth;
      }
      activeAuth = authCreate;
    }

    const body = await request.json();
    const { title, excerpt, content, category, district, preserveSourceLanguage } = body;

    if (!title && !content && !excerpt) {
      return Response.json(
        { error: 'Please provide at least a title, excerpt, notes, or raw news text to rewrite.' },
        { status: 400 }
      );
    }

    const fingerprints = await loadExistingNewsFingerprintSet(activeAuth.service, {
      includeRejectedDrafts: false,
      articleLimit: 250,
      draftLimit: 100,
    }).catch(() => ({ recentTitles: [] as string[] }));

    const rewritten = await rewriteNewsWithGemini({
      title: typeof title === 'string' ? title : '',
      excerpt: typeof excerpt === 'string' ? excerpt : '',
      content: typeof content === 'string' ? content : '',
      category: typeof category === 'string' ? category : 'General',
      district: typeof district === 'string' ? district : null,
      preserveSourceLanguage: preserveSourceLanguage === true,
      existingRecentTitles: fingerprints.recentTitles,
    });

    return Response.json({ success: true, ...rewritten });
  } catch (error) {
    if (error instanceof DuplicateTopicError) {
      return Response.json({ error: error.message }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : 'AI rewrite failed.';
    console.error('[RewriteAllAPI] Rewrite failed:', error);
    return Response.json(
      { error: message },
      { status: message.includes('API key is not configured') ? 503 : 502 }
    );
  }
}
