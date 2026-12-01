BEGIN;

CREATE TABLE IF NOT EXISTS public.newsroom_story_update_email_dedup (
  dedupe_key text PRIMARY KEY CHECK (dedupe_key ~ '^[a-f0-9]{64}$'),
  last_sent_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.newsroom_story_update_email_dedup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newsroom_story_update_email_dedup FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.newsroom_story_update_email_dedup TO service_role;

CREATE OR REPLACE FUNCTION public.claim_newsroom_story_update_email(
  p_dedupe_key text,
  p_cooldown_minutes integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  claimed boolean;
BEGIN
  IF p_dedupe_key IS NULL OR p_dedupe_key !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid story-update email deduplication key';
  END IF;

  IF p_cooldown_minutes IS NULL OR p_cooldown_minutes < 1 OR p_cooldown_minutes > 10080 THEN
    RAISE EXCEPTION 'Invalid story-update email cooldown';
  END IF;

  INSERT INTO public.newsroom_story_update_email_dedup AS existing (dedupe_key, last_sent_at)
  VALUES (p_dedupe_key, now())
  ON CONFLICT (dedupe_key) DO UPDATE
    SET last_sent_at = EXCLUDED.last_sent_at
    WHERE existing.last_sent_at <= now() - make_interval(mins => p_cooldown_minutes)
  RETURNING true INTO claimed;

  RETURN COALESCE(claimed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_newsroom_story_update_email(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_newsroom_story_update_email(text, integer) TO service_role;

COMMIT;
