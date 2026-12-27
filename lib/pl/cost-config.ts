/**
 * What every contribution-margin P&L is worked out from, loaded in one place: the ledger
 * and the AOP by month and vertical, the percentages Finance keeps in Cost Control,
 * approved department costs and the cost drivers. Every P&L screen, its Excel file and
 * the assistant read this, so a change in any of them shows everywhere.
 *
 * The percentages split a booked total between the P&L heads. They do not change the
 * total, except for next year, which has no ledger.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { COST_LEAVES } from "./head-structure";
import { defaultCostPct, getHeadValues, profileBasis, profileRevenue, type CostProfile, type CostOverride, type DeptCost, type DeptCosts } from "./head-data";
import { loadBooks, type Books } from "./books";
import { fyFor, parseSheet } from "@/lib/dept-costs/model";
import { splitsFrom, type ShareRow, type Splits } from "@/lib/allocation/model";

export type { CostProfile, CostOverride } from "./head-data";
export { COST_LEAVES } from "./head-structure";

/** actual: every cost head as a % of revenue. plan: only the heads set for next year. */
export type CostConfig = { actual: Record<string, number>; plan: Record<string, number>; dept?: DeptCosts; splits?: Splits; books?: Books };

export function defaultCostConfig(): CostConfig {
  return { actual: defaultCostPct(), plan: {} };
}

/** Pass `onlyUnit` for a Business Head: only their own vertical is loaded. */
export async function loadCostConfig(supabase: SupabaseClient, orgId: string, onlyUnit?: string): Promise<CostConfig> {
  const cfg = defaultCostConfig(), base = defaultCostPct();
  const [saved, dept, shares, books] = await Promise.all([
    supabase.from("cost_config").select("profile, leaf_code, pct_of_rev").eq("org_id", orgId),
    loadDeptCost(supabase, orgId),
    supabase.rpc("fn_allocation_shares"),
    loadBooks(supabase, orgId, onlyUnit),
  ]);
  for (const row of (saved.data ?? []) as { profile: CostProfile; leaf_code: string; pct_of_rev: number }[]) {
    const v = Number(row.pct_of_rev) || 0;
    if (base[row.leaf_code] == null) continue;
    if (row.profile === "actual") cfg.actual[row.leaf_code] = v;
    // A default is not a decision: next year then follows this year's split.
    else if (row.profile === "plan" && Math.abs(v - base[row.leaf_code]) > 1e-9) cfg.plan[row.leaf_code] = v;
  }
  cfg.dept = dept;
  cfg.books = books;
  if (!shares.error) cfg.splits = splitsFrom((shares.data ?? []) as ShareRow[]);
  return cfg;
}

/** CFO-approved department costs: this year's AOP and monthly actuals (MIS), next year's AOP. */
async function loadDeptCost(supabase: SupabaseClient, orgId: string): Promise<CostConfig["dept"]> {
  const { data, error } = await supabase.rpc("fn_dept_cost_approved");
  const rows = (error ? [] : data ?? []) as { fiscal_year: string; allocation: string; business_unit_id: string | null; amount: number }[];
  if (!rows.length) return undefined;
  const { data: rules } = await supabase
    .from("allocation_rules")
    .select("id, purpose, method")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .eq("source_type", "expense")
    .neq("method", "driver")
    .order("priority");
  // First active fixed rule for a purpose. Any other rule leaves commonSplit
  // unset, which means "share like the rest of Support".
  const splitFor = async (purpose: "mis" | "aop") => {
    const rule = ((rules as any[]) ?? []).find((r) => r.purpose === purpose);
    if (!rule || (rule.method !== "percent" && rule.method !== "direct")) return undefined;
    const { data: t } = await supabase.from("allocation_rule_targets").select("business_unit_id, weight").eq("rule_id", rule.id);
    const total = ((t as any[]) ?? []).reduce((s, x) => s + Number(x.weight), 0);
    return total > 0 ? Object.fromEntries((t as any[]).map((x) => [x.business_unit_id, Number(x.weight) / total])) : undefined;
  };
  const [mis, aop] = await Promise.all([splitFor("mis"), splitFor("aop")]);
  const sum = (mine: typeof rows, commonSplit?: Record<string, number>): DeptCost | undefined => {
    if (!mine.length) return undefined;
    const d: DeptCost = { direct: 0, directByBu: {}, mid: 0, common: 0, commonSplit };
    for (const r of mine) {
      const amount = Number(r.amount) || 0;
      if (r.allocation === "common") d.common += amount;
      else if (r.allocation === "mid") d.mid += amount;
      else {
        d.direct += amount;
        if (r.business_unit_id) d.directByBu[r.business_unit_id] = (d.directByBu[r.business_unit_id] ?? 0) + amount;
      }
    }
    return d;
  };
  const of = (fy: string, month: number) => rows.filter((r) => { const s = parseSheet(r.fiscal_year); return s.fy === fy && s.month === month; });
  const actual = Array.from({ length: 12 }, (_, i) => sum(of(fyFor(0), i + 1), mis));
  return { aop: sum(of(fyFor(0), 0), mis), next: sum(of(fyFor(1), 0), aop), ...(actual.some(Boolean) ? { actual } : {}) };
}

/** Company amount of every cost head as the P&L shows it, in rupees. */
export function headAmounts(profile: CostProfile, cost: CostOverride): Record<string, number> {
  const { dataset, months } = profileBasis(profile, cost);
  return getHeadValues(dataset, months, cost);
}

/** An amount in rupees as a percentage of the profile's revenue, for storage. */
export function rupeesToPct(profile: CostProfile, rupees: number, cost: CostOverride): number {
  const base = profileRevenue(profile, cost);
  return base > 0 ? (rupees / base) * 100 : 0;
}
