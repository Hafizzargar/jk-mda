BEGIN;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    CASE
      WHEN (SELECT auth.role()) = 'service_role' THEN true
      ELSE EXISTS (
        SELECT 1
        FROM public.profiles AS profiles
        JOIN public.role_permissions AS role_permissions
          ON role_permissions.role_key = profiles.role_key
        WHERE profiles.id = (SELECT auth.uid())
          AND profiles.status = 'active'
          AND role_permissions.permission_key = p_permission_key
          AND (
            p_permission_key LIKE 'employee.%'
            OR p_permission_key IN ('article.create', 'article.review', 'article.submit_review')
            OR profiles.role_key NOT IN ('owner', 'superadmin', 'admin')
            OR ((SELECT auth.jwt() ->> 'aal') = 'aal2')
          )
      )
    END;
$$;

CREATE OR REPLACE FUNCTION public.current_user_permissions()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    array_agg(role_permissions.permission_key ORDER BY role_permissions.permission_key),
    array[]::text[]
  )
  FROM public.profiles AS profiles
  JOIN public.role_permissions AS role_permissions
    ON role_permissions.role_key = profiles.role_key
  WHERE profiles.id = (SELECT auth.uid())
    AND profiles.status = 'active'
    AND (
      role_permissions.permission_key LIKE 'employee.%'
      OR role_permissions.permission_key IN ('article.create', 'article.review', 'article.submit_review')
      OR profiles.role_key NOT IN ('owner', 'superadmin', 'admin')
      OR ((SELECT auth.jwt() ->> 'aal') = 'aal2')
    );
$$;

REVOKE ALL ON FUNCTION public.has_permission(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_permissions() TO authenticated, service_role;

COMMIT;
