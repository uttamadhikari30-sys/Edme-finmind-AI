/** Server-side reads and writes for allocation drivers. Row security decides who
 *  may write; the database saves the rule of an office in one step. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fyFor } from "@/lib/dept-costs/model";
import { BOOKED, fromTable, RULES_FROM, wayFrom, type Purpose, type ShareRow, type StoredPool, type VolumeRow } from "@/lib/allocation/model";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";

export const ALLOCATION_EDITORS = ["owner", "cfo", "finance"];
/** Whether MIS has come to the first year of these rules. Until then it has no rule book of its own. */
export const misBegun = () => fyFor(0) >= RULES_FROM;
export const fyOf = (p: Purpose) => (p === "aop" ? fyFor(1) : misBegun() ? fyFor(0) : RULES_FROM);

/** The rules of both books, a row for each driver. */
export async function loadPools(supabase: SupabaseClient, orgId: string): Promise<StoredPool[]> {
  const rows = rowsOf(await supabase.from("allocation_rules").select("id, name, purpose, cost_category, pool_pct, driver, driver2, mix_pct, band_weights, is_active, created_at").eq("org_id", orgId).eq("method", "driver").order("priority"));
  return rows.map((r) => fromTable({ ...r, pool_pct: Number(r.pool_pct), mix_pct: Number(r.mix_pct), band_weights: r.band_weights.map(Number) }) as StoredPool);
}
/** Each vertical's share of every row of the rules; a Business Head's and a Managing Director's own only. Those by AOP Revenue
 *  are still without it (byAopRevenue). A cost that is set to have no rule has no row. */
export async function loadShareRows(supabase: SupabaseClient, orgId: string, pools = loadPools(supabase, orgId)): Promise<ShareRow[]> {
  const [rows, list] = await Promise.all([
    fetchAll<any>((a, b) => supabase.rpc("fn_allocation_shares").order("rule_id").order("business_unit_id").range(a, b)),
    pools,
  ]);
  const of = new Map(list.map((p) => [p.id, { part: p.part, pool_pct: p.pool_pct, by: wayFrom([{ ...p, pool_pct: 100 }]), aop: ((p.driver === "aop_revenue" ? (p.driver2 ? p.mix_pct : 100) : 0) + (p.driver2 === "aop_revenue" ? 100 - p.mix_pct : 0)) / 100 }]));
  // A rule saved between the two reads is not in the list yet. Its halves then share both parts alike, which is still the whole cost.
  return rows.map((r) => ({ ...r, share: Number(r.share) || 0, revenue_share: Number(r.revenue_share) || 0, ...(of.get(r.rule_id) ?? { part: null, pool_pct: Number(r.pool_pct), by: [], aop: 0 }) })).filter((r) => r.by[0]?.driver !== BOOKED);
}

export async function loadAllocation(supabase: SupabaseClient, orgId: string) {
  const pools = loadPools(supabase, orgId);
  const [list, volumes, shares, units] = await Promise.all([
    pools,
    fetchAll<any>((a, b) => supabase.from("allocation_drivers").select("fiscal_year, business_unit_id, driver, value, updated_by").eq("org_id", orgId).in("fiscal_year", [...new Set([fyFor(0), fyOf("mis"), fyOf("aop")])]).order("fiscal_year").order("business_unit_id").order("driver").range(a, b)),
    loadShareRows(supabase, orgId, pools),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
  ]);
  return {
    pools: list,
    // Figures that nobody entered are demo data.
    volumes: volumes.map(({ updated_by, ...r }): VolumeRow => ({ ...r, value: Number(r.value), ...(!updated_by && { demo: true }) })),
    shares,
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
