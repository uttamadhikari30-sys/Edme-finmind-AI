-- Close the Supabase advisor ERRORs on v_org_members_with_email:
--   * auth_users_exposed      — view read auth.users through the API
--   * security_definer_view   — view bypassed RLS
--
-- Fix: the view now runs with the caller's privileges (security_invoker) so
-- org_members RLS applies, and the auth fields (email, last_sign_in_at) come
-- from a SECURITY DEFINER helper kept in a NON-exposed `private` schema — so
-- the view never references auth.users directly and the helper is not a
-- REST-callable RPC (no email enumeration surface).

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.fn_auth_user(p_user_id uuid)
RETURNS TABLE (email text, last_sign_in_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT u.email::text, u.last_sign_in_at
  FROM auth.users u
  WHERE u.id = p_user_id;
$$;

REVOKE ALL ON FUNCTION private.fn_auth_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.fn_auth_user(uuid) TO authenticated;

DROP VIEW IF EXISTS public.v_org_members_with_email;

CREATE VIEW public.v_org_members_with_email
WITH (security_invoker = on) AS
SELECT
  om.org_id,
  om.user_id,
  om.role,
  om.full_name,
  om.created_at,
  au.email,
  au.last_sign_in_at,
  om.department,
  om.designation
FROM public.org_members om
LEFT JOIN LATERAL private.fn_auth_user(om.user_id) au ON true
WHERE om.org_id IN (SELECT user_org_ids());

GRANT SELECT ON public.v_org_members_with_email TO authenticated;
