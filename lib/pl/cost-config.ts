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
import { ALL_MONTHS, defaultCostPct, getHeadValues, profileBasis, profileRevenue, type CostProfile, type CostOverride, type Dataset, type DeptCost, type DeptCosts } from "./head-data";
import { loadBooks, type Books } from "./books";
import { costBucket } from "./head-structure";
import { planYear } from "@/lib/aop/plan-year";
import { createAdminClient } from "@/lib/supabase/admin";
import { fyFor, parseSheet } from "@/lib/dept-costs/model";
import { splitsFrom, type ShareRow, type Splits } from "@/lib/allocation/model";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";

export type { CostProfile, CostOverride } from "./head-data";
export { COST_LEAVES } from "./head-structure";

/** actual: every cost head as a % of revenue. plan: only the heads set for next year. */
export type CostConfig = { actual: Record<string, number>; plan: Record<string, number>; dept?: DeptCosts; splits?: Splits; books?: Books; ahead?: Books; allocated?: CostOverride["allocated"] };

export function defaultCostConfig(): CostConfig {
  return { actual: defaultCostPct(), plan: {} };
}

/** Pass `onlyUnit` for a Business Head: only their own vertical is loaded. An AOP page passes `aop`, and
 *  every dataset is then of the year its AOP is measured against. A read that fails is an error: left
 *  out quietly, it would show as a different cost. */
export async function loadCostConfig(supabase: SupabaseClient, orgId: string, onlyUnit?: string, { aop = false } = {}): Promise<CostConfig> {
  const cfg = defaultCostConfig(), base = defaultCostPct(), plan = planYear(supabase, orgId), year = plan.then((p) => (aop ? p.basis : fyFor(0)));
  const [saved, dept, shares, books, ahead] = await Promise.all([
    supabase.from("cost_config").select("profile, leaf_code, pct_of_rev").eq("org_id", orgId),
    plan.then(async (p) => loadDeptCost(supabase, orgId, await year, p.fy)),
    fetchAll<ShareRow>((a, b) => supabase.rpc("fn_allocation_shares").order("rule_id").order("business_unit_id").range(a, b)),
    year.then((fy) => loadBooks(supabase, orgId, onlyUnit, fy)),
    plan.then((p) => (p.begun && !aop ? loadBooks(supabase, orgId, onlyUnit, p.basis) : undefined)),
  ]);
  for (const row of rowsOf<{ profile: CostProfile; leaf_code: string; pct_of_rev: number }>(saved)) {
    const v = Number(row.pct_of_rev) || 0;
    if (base[row.leaf_code] == null) continue;
    if (row.profile === "actual") cfg.actual[row.leaf_code] = v;
    // A default is not a decision: next year then follows this year's split.
    else if (row.profile === "plan" && Math.abs(v - base[row.leaf_code]) > 1e-9) cfg.plan[row.leaf_code] = v;
  }
  cfg.dept = dept;
  cfg.books = books;
  if (ahead) cfg.ahead = ahead;
  cfg.splits = splitsFrom(shares);
  if (onlyUnit && (cfg.splits.mis || cfg.splits.aop)) cfg.allocated = await allocatedTo(supabase, orgId, onlyUnit, cfg).catch((e) => { console.error("cost_config.allocated", e); return undefined; });
  return cfg;
}

const DATASETS: Dataset[] = ["mis_actual", "mis_aop", "mis_py", "mis_le", "aop_plan"];
/** The Mid Office and Support cost of one vertical by month, where cost drivers share it: worked out from the
 *  whole company here, as the CFO sees it. Only the vertical's own amounts go to its Business Head. */
async function allocatedTo(asker: SupabaseClient, orgId: string, unit: string, cfg: CostConfig): Promise<CostConfig["allocated"]> {
  const all = createAdminClient(), whole: CostConfig = { ...cfg };
  [whole.books, whole.ahead] = await Promise.all([loadBooks(all, orgId, undefined, cfg.books!.fy, asker), cfg.ahead && loadBooks(all, orgId, undefined, cfg.ahead.fy, asker)]);
  return Object.fromEntries(DATASETS.map((d) => {
    const split = cfg.splits?.[d === "aop_plan" ? "aop" : "mis"], leaves = COST_LEAVES.flatMap((c) => { const b = costBucket(c); return b === "mid" || b === "support" ? (split?.[b] ? [{ c, part: split[b]![unit] ?? 0 }] : []) : []; });
    const by = leaves.length ? ALL_MONTHS.map((m) => getHeadValues(d, [m], whole)) : [];
    return [d, Object.fromEntries(leaves.map(({ c, part }) => [c, by.map((v) => v[c] * part)]))];
  }));
}

/** CFO-approved department costs: the AOP and monthly actuals of a year (MIS), and the AOP in hand. */
async function loadDeptCost(supabase: SupabaseClient, orgId: string, year: string, planFy: string): Promise<CostConfig["dept"]> {
  const rows = await fetchAll<{ fiscal_year: string; allocation: string; business_unit_id: string | null; amount: number }>((a, b) =>
    supabase.rpc("fn_dept_cost_approved").order("fiscal_year").order("allocation").order("business_unit_id").range(a, b));
  if (!rows.length) return undefined;
  const rules = rowsOf(await supabase
    .from("allocation_rules")
    .select("id, purpose, method, source_account")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .eq("source_type", "expense")
    .neq("method", "driver")
    .order("priority").order("created_at"));
  // First active fixed rule for a purpose. A rule kept for one ledger account is not for
  // department cost, which has no ledger account; it shares that account in the expense
  // listings. Any other rule leaves commonSplit unset, which means "share like the rest of Support".
  const splitFor = async (purpose: "mis" | "aop") => {
    const rule = rules.find((r) => r.purpose === purpose && !r.source_account);
    if (!rule || (rule.method !== "percent" && rule.method !== "direct")) return undefined;
    const t = rowsOf(await supabase.from("allocation_rule_targets").select("business_unit_id, weight").eq("rule_id", rule.id)).sort((x, y) => Number(y.weight) - Number(x.weight));
    const to = rule.method === "direct" ? t.slice(0, 1) : t, total = to.reduce((s, x) => s + Number(x.weight), 0);
    return total > 0 ? Object.fromEntries(to.map((x) => [x.business_unit_id, Number(x.weight) / total])) : undefined;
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
  const actual = Array.from({ length: 12 }, (_, i) => sum(of(year, i + 1), mis));
  return { aop: sum(of(year, 0), mis), next: sum(of(planFy, 0), aop), ...(actual.some(Boolean) ? { actual } : {}) };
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
