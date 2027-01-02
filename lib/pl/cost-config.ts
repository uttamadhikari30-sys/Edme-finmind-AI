/**
 * What every contribution-margin P&L is worked out from, loaded in one place: the ledger
 * and the AOP by month and vertical, the department costs, the Expense Heads that Finance
 * sets in the Rule Engine and the cost drivers. Every P&L screen, its Excel file and
 * the assistant read this, so a change in any of them shows everywhere.
 *
 * The percentages split a booked total between the P&L heads. They do not change the
 * total, except for next year, which has no ledger. Finance sets them for FY 2027-28: its AOP
 * and, from its first day, MIS use the same ones. MIS of the years before keeps its own.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { COST_LEAVES } from "./head-structure";
import { ALL_MONTHS, aopRevenue, defaultCostPct, DEPT_COMMON_LEAF, DEPT_DIRECT_LEAF, DEPT_MID_LEAF, getHeadValues, hasPay, profileBasis, profileRevenue, scopedValues, type CostProfile, type CostOverride, type Dataset, type DeptCosts } from "./head-data";
import { loadBooks, sumOf, type Books } from "./books";
import { fixedRules, loadDeptCost } from "./dept-cost";
import { costBucket, costPart } from "./head-structure";
import { planYear } from "@/lib/aop/plan-year";
import { createAdminClient } from "@/lib/supabase/admin";
import { fyFor } from "@/lib/dept-costs/model";
import { byAopRevenue, methodsFrom, RULES_FROM, splitsFrom, type Methods, type ShareRow, type Splits } from "@/lib/allocation/model";
import { loadShareRows } from "@/lib/allocation/server";
import { rowsOf, type Only } from "@/lib/supabase/rows";

export type { CostProfile, CostOverride } from "./head-data";
export { COST_LEAVES } from "./head-structure";

/** actual: every cost head as a % of revenue, for the year of the books. plan: only the heads set for the AOP. */
export type CostConfig = { actual: Record<string, number>; plan: Record<string, number>; dept?: DeptCosts; rules?: CostOverride["rules"]; splits?: Splits; methods?: Methods; books?: Books; ahead?: Books; allocated?: CostOverride["allocated"] };

export function defaultCostConfig(): CostConfig {
  return { actual: defaultCostPct(), plan: {} };
}

/** Pass `only` for a Business Head or Managing Director: only their own verticals are loaded. An AOP page passes `aop`, and
 *  every dataset is then of the year its AOP is measured against. A read that fails is an error: left
 *  out quietly, it would show as a different cost. */
export async function loadCostConfig(supabase: SupabaseClient, orgId: string, only?: Only, { aop = false } = {}): Promise<CostConfig> {
  const cfg = defaultCostConfig(), base = defaultCostPct(), plan = planYear(supabase, orgId), year = plan.then((p) => (aop ? p.basis : fyFor(0))), fixed = fixedRules(supabase, orgId);
  const [saved, dept, rules, shares, books, ahead] = await Promise.all([
    supabase.from("cost_config").select("profile, leaf_code, pct_of_rev").eq("org_id", orgId),
    plan.then(async (p) => loadDeptCost(supabase, orgId, await year, p.fy, false, fixed)),
    fixed,
    loadShareRows(supabase, orgId),
    year.then((fy) => loadBooks(supabase, orgId, only, fy)),
    plan.then((p) => (p.begun && !aop ? loadBooks(supabase, orgId, only, p.basis) : undefined)),
  ]);
  const own: CostProfile = (await year) >= RULES_FROM ? "plan" : "actual";
  for (const row of rowsOf<{ profile: CostProfile; leaf_code: string; pct_of_rev: number }>(saved)) {
    const v = Number(row.pct_of_rev) || 0;
    if (base[row.leaf_code] == null) continue;
    if (row.profile === own) cfg.actual[row.leaf_code] = v;
    // A default is not a decision: next year then follows this year's split.
    if (row.profile === "plan" && Math.abs(v - base[row.leaf_code]) > 1e-9) cfg.plan[row.leaf_code] = v;
  }
  cfg.dept = dept;
  cfg.rules = rules;
  cfg.books = books;
  if (ahead) cfg.ahead = ahead;
  cfg.splits = splitsFrom(shares);
  cfg.methods = methodsFrom(shares);
  if (!only) { if (shares.some((r) => r.aop && r.is_active)) cfg.splits = splitsFrom(byAopRevenue(shares, aopRevenue(cfg))); }
  else if (cfg.splits.mis || cfg.splits.aop || dept?.rule || hasPay("aop_plan", cfg)) Object.assign(cfg, await allocatedTo(supabase, orgId, [only].flat(), cfg, shares).catch((e) => { console.error("cost_config.allocated", e); return {}; }));
  return cfg;
}

const DATASETS: Dataset[] = ["mis_actual", "mis_aop", "mis_py", "mis_le", "aop_plan"];
const NON_PAYROLL = [DEPT_DIRECT_LEAF, DEPT_MID_LEAF, DEPT_COMMON_LEAF];
/** The Mid Office and Support cost of these verticals by month, where cost drivers share it or next year's payroll is
 *  entered, and their non payroll cost where a fixed percentage rule shares it: worked out from the whole company here, as
 *  the CFO sees it. Only their own amounts, and their own part of each driver, go to the person asking. */
async function allocatedTo(asker: SupabaseClient, orgId: string, units: string[], cfg: CostConfig, shares: ShareRow[]): Promise<Pick<CostConfig, "splits" | "allocated">> {
  const all = createAdminClient(), whole: CostConfig = { ...cfg }, { fy } = cfg.books!, { nextFy } = cfg.ahead ?? cfg.books!;
  [whole.books, whole.ahead, whole.dept] = await Promise.all([
    loadBooks(all, orgId, undefined, fy, asker), cfg.ahead && loadBooks(all, orgId, undefined, cfg.ahead.fy, asker), cfg.dept && loadDeptCost(all, orgId, fy, nextFy, true, Promise.resolve(cfg.rules ?? {})),
  ]);
  // The person asking was given their own part of the cost drivers only. The pool holds what is with the others too, so
  // that part is put on one of them: which one makes no difference to the pool.
  const other = whole.books.units.find((u) => u.id && !units.includes(u.id))?.id, full = (own?: Record<string, number>) => own && other ? { ...own, [other]: 1 - sumOf(Object.values(own)) } : own;
  const splits = shares.some((r) => r.aop && r.is_active) ? splitsFrom(byAopRevenue(shares, aopRevenue(whole))) : cfg.splits ?? {};
  whole.splits = Object.fromEntries(Object.entries(splits).map(([book, offices]) => [book, Object.fromEntries(Object.entries(offices!).map(([office, parts]) => [office, { pay: full(parts!.pay), other: full(parts!.other) }]))]));
  return { splits, allocated: Object.fromEntries(DATASETS.map((d) => {
    const plan = d === "aop_plan", split = splits[plan ? "aop" : "mis"], rule = !plan && !!cfg.dept?.rule, payroll = plan && hasPay(d, whole);
    const leaves = COST_LEAVES.filter((c) => { const b = costBucket(c), part = costPart(c); return ((b === "mid" || b === "support") && (split?.[b]?.[part] || (payroll && part === "pay"))) || (rule && NON_PAYROLL.includes(c)); });
    return [d, leaves.length ? Object.fromEntries(units.map((u) => {
      const by = ALL_MONTHS.map((m) => scopedValues(d, [m], whole, [u]));
      return [u, Object.fromEntries(leaves.map((c) => [c, by.map((v) => v[c])]))];
    })) : {}];
  })) };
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
