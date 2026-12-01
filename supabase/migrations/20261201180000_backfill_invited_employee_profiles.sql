BEGIN;

INSERT INTO public.profiles (
  id,
  email,
  display_name,
  role,
  role_key,
  status,
  phone
)
SELECT
  users.id,
  users.email,
  COALESCE(NULLIF(invites.display_name, ''), users.raw_user_meta_data ->> 'display_name', ''),
  invites.role_key,
  invites.role_key,
  CASE
    WHEN users.banned_until IS NOT NULL AND users.banned_until > now() THEN 'disabled'
    WHEN users.email_confirmed_at IS NOT NULL THEN 'active'
    ELSE 'invited'
  END,
  NULLIF(users.phone, '')
FROM public.employee_invites AS invites
JOIN auth.users AS users
  ON users.id = invites.auth_user_id
WHERE invites.status IN ('invited', 'accepted')
  AND users.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.profiles AS profiles
    WHERE profiles.id = users.id
  )
ON CONFLICT DO NOTHING;

COMMIT;
