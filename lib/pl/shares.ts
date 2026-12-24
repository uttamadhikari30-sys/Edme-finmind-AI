import type { SupabaseClient } from "@supabase/supabase-js";

/** Each vertical's fraction of company revenue. The database gives a Business
 *  Head their own share only, so no other vertical's figure leaves the server. */
export async function loadVerticalShares(supabase: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("fn_vertical_shares");
  if (error) throw new Error(`Vertical shares unavailable: ${error.message}`);
  return Object.fromEntries(((data as any[]) ?? []).map((r) => [r.business_unit_id, Number(r.share)]));
}
