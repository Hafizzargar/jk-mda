import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import { validateArticleInput } from '@/lib/article-validation';
import { readBoundedJson, MAX_ARTICLE_PAYLOAD_BYTES } from '@/lib/request-utils';
import { getCanonicalCategory } from '@/lib/taxonomy-options';
import { rewriteNewsWithGemini } from '@/lib/newsroom/required-ai-rewrite';

export async function POST(request: Request) {
  try {
    const authorization = await authorizeEmployeeRequest(request, 'article.create');
    if (!isEmployeeAuthorization(authorization)) {
      return authorization;
    }

    const { userClient } = authorization;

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

    let finalTitle = title;
    let finalExcerpt = safeExcerpt;
    let finalContent = content;
    let finalCategory = category;
    let finalDistrict = district;

    try {
      const aiResult = await rewriteNewsWithGemini({
        title,
        excerpt: safeExcerpt,
        content,
        category,
        district,
      });
      if (category === 'General' && aiResult.suggestedCategory) {
        finalCategory = aiResult.suggestedCategory;
      }
      if (!district && aiResult.suggestedDistrict) {
        finalDistrict = aiResult.suggestedDistrict;
      }
    } catch (error: any) {
      if (error?.name === 'DuplicateTopicError' || error?.message?.includes('Duplicate topic detected')) {
        return Response.json({ error: error.message }, { status: 409 });
      }
      console.warn('[ArticlesAPI] Optional AI rewrite skipped or failed during manual article creation, preserving user content:', error);
    }

    // Call the secured database RPC
    const { data, error } = await userClient.rpc('create_article', {
      p_title: finalTitle,
      p_excerpt: finalExcerpt,
      p_content: finalContent,
      p_slug: slug,
      p_district: finalDistrict,
      p_category: finalCategory,
      p_source_name: source_name,
      p_source_url: source_url,
      p_featured_image_url: featured_image_url,
    });

    if (error) {
      console.error('create_article RPC failed:', error);

      // Client error: duplicate slug
      if (error.code === '23505') {
        return new Response(JSON.stringify({ error: 'An article with this slug already exists' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Client error: explicit permission/auth failures from RPC
      if (error.code === 'P0001') {
        if (error.message === 'Article creation permission required') {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (error.message === 'Authenticated employee required') {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      // Server failure: hide unexpected database internals
      return new Response(JSON.stringify({ error: 'Unable to create article' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Synchronize category_id and custom author_display_name
    if (data?.id) {
      const updates: Record<string, unknown> = { ai_assisted: true };
      if (validation.data.author_display_name) {
        updates.author_display_name = validation.data.author_display_name;
        data.author_display_name = validation.data.author_display_name;
      }

      const canonical = getCanonicalCategory(finalCategory);
      const { data: catRecord } = await authorization.service
        .from('categories')
        .select('id')
        .eq('slug', canonical.slug)
        .maybeSingle();

      if (catRecord?.id) {
        updates.category_id = catRecord.id;
        updates.category = canonical.name;
        data.category_id = catRecord.id;
        data.category = canonical.name;
      }

      const { error: metadataError } = await authorization.service
        .from('articles')
        .update(updates)
        .eq('id', data.id);
      if (metadataError) {
        console.error('[ArticlesAPI] Could not mark rewritten article as AI-assisted:', metadataError);
        return Response.json({ error: 'The rewritten article was created but could not be marked AI-assisted.' }, { status: 500 });
      }
      data.ai_assisted = true;
    }

    return new Response(JSON.stringify(data), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    console.error('Error creating article:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
