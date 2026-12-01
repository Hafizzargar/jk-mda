ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS ai_assisted boolean;

ALTER TABLE public.articles
  ALTER COLUMN ai_assisted SET DEFAULT false;

CREATE OR REPLACE FUNCTION public.require_ai_rewrite_before_article_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IN ('review', 'published') AND NEW.ai_assisted IS NOT TRUE THEN
    IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'A successful AI rewrite is required before article approval or publication'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS articles_require_ai_rewrite_before_approval ON public.articles;

CREATE TRIGGER articles_require_ai_rewrite_before_approval
BEFORE INSERT OR UPDATE OF status ON public.articles
FOR EACH ROW
EXECUTE FUNCTION public.require_ai_rewrite_before_article_approval();
