-- Pin an explicit search_path on functions flagged by the Supabase security
-- advisor (function_search_path_mutable). A fixed search_path prevents
-- search-path-injection against these routines.

ALTER FUNCTION public.fn_account_bridge(uuid, text)     SET search_path = public, auth, extensions;
ALTER FUNCTION public.fn_aop_vs_actual(uuid, text)      SET search_path = public, auth, extensions;
ALTER FUNCTION public.fn_bu_kpis(uuid, uuid, uuid)      SET search_path = public, auth, extensions;
ALTER FUNCTION public.fn_bu_monthly(uuid, uuid)         SET search_path = public, auth, extensions;
ALTER FUNCTION public.fn_vertical_scorecard(uuid, uuid) SET search_path = public, auth, extensions;
ALTER FUNCTION fcp.fc_balance_confirmation_org(text)    SET search_path = fcp, public, auth, extensions;
