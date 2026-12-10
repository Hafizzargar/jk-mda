CREATE OR REPLACE FUNCTION public.publish_article(p_article_id uuid)
RETURNS public.articles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  article_row public.articles;
  actor_uid uuid := (SELECT auth.uid());
BEGIN
  IF actor_uid IS NULL THEN
    RAISE EXCEPTION 'Authenticated employee required';
  END IF;

  -- Publish permission check (authoritative check via has_permission)
  IF NOT public.has_permission('article.publish') THEN
    RAISE EXCEPTION 'Article publish permission required';
  END IF;

  -- Defense-in-depth MFA requirement: publishing to the public domain strictly requires AAL2
  IF coalesce((SELECT auth.jwt() ->> 'aal'), '') <> 'aal2' THEN
    RAISE EXCEPTION 'MFA (AAL2) is strictly required to publish articles';
  END IF;

  SELECT * INTO article_row FROM public.articles WHERE id = p_article_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Article not found';
  END IF;

  IF article_row.status <> 'review' AND article_row.status <> 'draft' THEN
    RAISE EXCEPTION 'Only articles in review or draft can be published';
  END IF;

  UPDATE public.articles SET
    status = 'published',
    published_at = now(),
    published_by = actor_uid
  WHERE id = p_article_id
  RETURNING * INTO article_row;

  PERFORM public.write_audit_event(actor_uid, 'article.published', 'article', p_article_id, 'success');

  RETURN article_row;
END;
$$;
