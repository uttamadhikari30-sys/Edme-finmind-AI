import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { COST_HEADS, headName } from "@/lib/pl/cost-control";
import { booksOf, getHeadValues, monthsLabel } from "@/lib/pl/head-data";
import { computeHead, costPart } from "@/lib/pl/head-structure";
import { fixedRules } from "@/lib/pl/dept-cost";
import { rowsOf } from "@/lib/supabase/rows";
import { SHARED_COSTS, type Sharing } from "./effect";
import { baseOf, loadFigures, viewOf } from "./figures";
import { RULES_START, type PageRules, type Purpose, type VolumeRow } from "./model";
import { ALLOCATION_EDITORS, fyOf, loadAllocation, loadPools, misBegun } from "./server";

/** What the allocation tab, the Rule Engine and the cost pages choose a rule with. Only for a reader of the whole company; a
 *  viewer gets the rules alone. */
export async function loadSharing(supabase: SupabaseClient, orgId: string, role: string, purpose: Purpose = "aop"): Promise<Sharing & { volumes: VolumeRow[] }> {
  const [cost, allocation, all] = await Promise.all([
    loadCostConfig(supabase, orgId, undefined, { aop: purpose === "aop" }),
    loadAllocation(supabase, orgId),
    supabase.from("business_units").select("id, code, name, is_active").eq("org_id", orgId).order("code"),
  ]);
  const { dataset, months } = viewOf(purpose, cost), books = booksOf(dataset, cost), inBooks = new Set(books?.units.map((u) => u.id)), fy = fyOf(purpose);
  // A vertical that was closed still has its part of the year.
  const units = rowsOf<Sharing["units"][number]>(all as any).filter((u) => u.is_active || inBooks.has(u.id)).map(({ id, code, name, is_active }) => ({ id, code, name, is_active }));
  const company = computeHead(getHeadValues(dataset, months, cost));
  return {
    purpose, fy, period: purpose === "aop" ? `AOP ${fy}` : monthsLabel(cost, months), units,
    base: baseOf(cost, units.map((u) => u.id), purpose),
    figures: await loadFigures(supabase, orgId, cost, allocation.volumes, units.filter((u) => u.is_active).map((u) => u.id), purpose),
    pools: allocation.pools.filter((p) => p.purpose === purpose),
    heads: COST_HEADS.flatMap((h) => { const kind = SHARED_COSTS.findIndex((k) => k.category === h.bucket && k.part === costPart(h.code)); return kind < 0 ? [] : [{ kind, name: headName(h.code), amount: company[h.code] ?? 0 }]; }),
    frozen: purpose === "aop" && !!books?.nextFixed, fixed: !!cost.rules?.[purpose], misFrom: misBegun() ? "" : RULES_START, canEdit: ALLOCATION_EDITORS.includes(role.toLowerCase()), rulesOnly: ![...ALLOCATION_EDITORS, "ceo"].includes(role.toLowerCase()), volumes: allocation.volumes,
  };
}

/** The rules as a cost page names them above its sheet. */
export async function loadPageRules(supabase: SupabaseClient, orgId: string, canEdit: boolean): Promise<PageRules> {
  const [pools, fixed] = await Promise.all([loadPools(supabase, orgId), fixedRules(supabase, orgId)]);
  return { pools, fixed: (["aop", "mis"] as const).filter((p) => fixed[p]), canEdit };
}
