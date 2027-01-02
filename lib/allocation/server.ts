/** Server-side reads and writes for allocation drivers. Row security decides who
 *  may write; the database saves a category's pools in one step. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fyFor } from "@/lib/dept-costs/model";
import { RULES_FROM, type Purpose, type ShareRow, type StoredPool, type VolumeRow } from "@/lib/allocation/model";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";

export const ALLOCATION_EDITORS = ["owner", "cfo", "finance"];
/** Whether MIS has come to the first year of these rules. Until then it has no rule book of its own. */
export const misBegun = () => fyFor(0) >= RULES_FROM;
export const fyOf = (p: Purpose) => (p === "aop" ? fyFor(1) : misBegun() ? fyFor(0) : RULES_FROM);

/** Each vertical's share of every cost pool. */
export const loadShareRows = (supabase: SupabaseClient) =>
  fetchAll<ShareRow>((a, b) => supabase.rpc("fn_allocation_shares").order("rule_id").order("business_unit_id").range(a, b));

export async function loadAllocation(supabase: SupabaseClient, orgId: string) {
  const [pools, volumes, shares, units] = await Promise.all([
    supabase.from("allocation_rules").select("id, name, purpose, cost_category, pool_pct, driver, driver2, mix_pct, band_weights, is_active").eq("org_id", orgId).eq("method", "driver").order("priority"),
    fetchAll<any>((a, b) => supabase.from("allocation_drivers").select("fiscal_year, business_unit_id, driver, value").eq("org_id", orgId).in("fiscal_year", [...new Set([fyOf("mis"), fyOf("aop")])]).order("fiscal_year").order("business_unit_id").order("driver").range(a, b)),
    loadShareRows(supabase),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
  ]);
  const num = (r: any, keys: string[]) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, Number(r[k])])) });
  return {
    pools: rowsOf(pools).map((r) => ({ ...num(r, ["pool_pct", "mix_pct"]), band_weights: r.band_weights.map(Number) })) as StoredPool[],
    volumes: volumes.map((r) => num(r, ["value"])) as VolumeRow[],
    shares: shares.map((r) => num(r, ["pool_pct", "share", "revenue_share"])) as ShareRow[],
    units: rowsOf(units) as { id: string; code: string; name: string }[],
  };
}

export async function saveVolumes(supabase: SupabaseClient, orgId: string, userId: string, fy: string, rows: Omit<VolumeRow, "fiscal_year">[]): Promise<string | null> {
  if (!rows.length) return null;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("allocation_drivers")
    .upsert(rows.map((r) => ({ ...r, org_id: orgId, fiscal_year: fy, updated_by: userId, updated_at: now })), { onConflict: "org_id,fiscal_year,business_unit_id,driver" })
    .select("driver");
  if (error) console.error("[allocation-volumes]", error);
  return error || !data?.length ? "The volumes could not be saved. Please try again." : null;
}
