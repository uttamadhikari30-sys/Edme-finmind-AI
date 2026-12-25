/**
 * Cost Config — the editable, DB-backed "single source of truth" for every
 * cost head, expressed as a % of total revenue, per profile (actual / plan).
 *
 * It overrides the hardcoded cost side of head-data's PCT map. Because every
 * P&L / cost view computes through getHeadValues(dataset, months, cost), a
 * single edit here flows to the MIS P&L, AOP management P&L, MoM, Cost Control,
 * the Excel exports and the assistant — edit once, changes everywhere.
 *
 * Revenue & memo leaves (New / Renewal / Consultancy / Premium / GST) are never
 * part of this config, so the calibrated revenue / PBT demo is preserved until
 * a cost is deliberately changed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { COST_LEAVES } from "./head-structure";
import { defaultCostPct, datasetForProfile, annualRevenue, type CostProfile, type CostOverride, type DeptCost, type DeptCosts } from "./head-data";
import { fyFor, parseSheet } from "@/lib/dept-costs/model";
import { splitsFrom, type ShareRow, type Splits } from "@/lib/allocation/model";

export type { CostProfile, CostOverride } from "./head-data";
export { COST_LEAVES } from "./head-structure";

/** A complete config: both profiles, every cost leaf → % of revenue. */
export type CostConfig = { actual: Record<string, number>; plan: Record<string, number>; dept?: DeptCosts; splits?: Splits };

/** The calibrated baseline (used as the fallback for any missing head). */
export function defaultCostConfig(): CostConfig {
  const base = defaultCostPct();
  return { actual: { ...base }, plan: { ...base } };
}

/**
 * Load the org's Cost Config from the DB, falling back to the calibrated
 * default for any head not yet stored. Always returns a complete config.
 */
export async function loadCostConfig(supabase: SupabaseClient, orgId: string): Promise<CostConfig> {
  const cfg = defaultCostConfig();
  try {
    const { data } = await supabase
      .from("cost_config")
      .select("profile, leaf_code, pct_of_rev")
      .eq("org_id", orgId);
    for (const row of (data ?? []) as { profile: CostProfile; leaf_code: string; pct_of_rev: number }[]) {
      if ((row.profile === "actual" || row.profile === "plan") && cfg[row.profile][row.leaf_code] != null) {
        cfg[row.profile][row.leaf_code] = Number(row.pct_of_rev) || 0;
      }
    }
  } catch {
    /* table missing or unreadable → calibrated default */
  }
  const [dept, shares] = await Promise.all([loadDeptCost(supabase, orgId), supabase.rpc("fn_allocation_shares")]);
  cfg.dept = dept;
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

/** The config, as the CostOverride shape getHeadValues expects. */
export function asOverride(cfg: CostConfig): CostOverride {
  return cfg;
}

/** Company ₹ amount for a head = pct% of the profile's annual revenue. */
export function headRupees(profile: CostProfile, pct: number): number {
  return (annualRevenue(datasetForProfile(profile)) * pct) / 100;
}

/** Convert an edited company ₹ amount back to % of revenue for storage. */
export function rupeesToPct(profile: CostProfile, rupees: number): number {
  const base = annualRevenue(datasetForProfile(profile));
  return base > 0 ? (rupees / base) * 100 : 0;
}
