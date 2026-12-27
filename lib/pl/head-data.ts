/**
 * The figures behind every contribution-margin P&L.
 *
 * Revenue and cost come from the ledger and the AOP (lib/pl/books.ts), month by month
 * and vertical by vertical, so these statements always agree with the dashboard. The
 * ledger holds payroll, travel and other cost as three totals; the Cost Control
 * percentages decide how each total is split between the P&L heads, never how much it is.
 *
 *   mis_actual: posted to the ledger this year
 *   mis_aop:    this year's AOP
 *   mis_py:     last year's ledger, where there is one
 *   mis_le:     Latest Estimate: closed months as posted, the rest at the AOP times the
 *               achievement so far (the same rule as the dashboard's year-end outlook)
 *   aop_plan:   next year: the approved AOP, or until then the Latest Estimate plus growth
 */

import { LEAF_CODES, COST_LEAVES, costBucket, type Vals } from "./head-structure";
import { KINDS, sumOf, type Amounts, type Books, type Kind, type UnitBook } from "./books";
import type { Splits } from "@/lib/allocation/model";

export type Dataset = "mis_actual" | "mis_aop" | "mis_py" | "mis_le" | "aop_plan";

/** Cost settings are kept for this year ("actual") and for next year's AOP ("plan"). */
export type CostProfile = "actual" | "plan";

/** Growth over the Latest Estimate, for next year until its AOP is approved. */
export const PLAN_GROWTH = 1.15;

/**
 * What the figures depend on. `actual` and `plan` hold each cost head as a percentage of
 * revenue; `plan` lists only the heads Finance has set for next year.
 */
export type CostOverride = Partial<Record<CostProfile, Record<string, number>>> & { dept?: DeptCosts; splits?: Splits; books?: Books };

/**
 * CFO-approved department costs (every department), in rupees. They are part of the cost
 * in the ledger, not on top of it: an admin head shows at least what has been approved.
 *   direct: charged to the vertical the department chose
 *   mid:    Mid Office, allocated by its cost drivers
 *   common: Support, by a fixed percentage rule if there is one, else its cost drivers
 */
export type DeptCost = { direct: number; directByBu: Record<string, number>; mid: number; common: number; commonSplit?: Record<string, number> };
/** aop and next are full-year amounts; actual has one entry per month, April first. */
export type DeptCosts = { aop?: DeptCost; actual?: (DeptCost | undefined)[]; next?: DeptCost };
export const DEPT_DIRECT_LEAF = "FO_NP_OTHER";
export const DEPT_MID_LEAF = "MO_NP_OTHER";
export const DEPT_COMMON_LEAF = "CC_NP_OTHER";

export const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i);
/** Year to date: the months that have ended, or the first month while none has. */
export const closedMonths = (cost?: CostOverride) => ALL_MONTHS.slice(0, Math.max(1, cost?.books?.done ?? 0));
/** The latest month that has ended. */
export const latestMonth = (cost?: CostOverride) => closedMonths(cost).slice(-1);
/** "Nov 2026" or "Apr to Nov 2026". */
export function monthsLabel(cost: CostOverride | undefined, idx: number[]): string {
  const from = cost?.books?.months[idx[0]] ?? "", to = cost?.books?.months[idx[idx.length - 1]] ?? "", [m, y] = from.split(" ");
  return from === to ? to : `${y === to.split(" ")[1] ? m : from} to ${to}`;
}

/** A month's department costs for a dataset. A full-year amount falls over the months
 *  as the AOP does. The Latest Estimate is actual where approved, and the AOP after that. */
function deptFor(dataset: Dataset, m: number, cost?: CostOverride): DeptCost | undefined {
  const d = cost?.dept;
  if (!d || dataset === "mis_py") return undefined;
  if (dataset === "mis_actual") return d.actual?.[m];
  if (dataset === "mis_le" && m < (cost?.books?.done ?? 0)) return d.actual?.[m];
  const year = dataset === "aop_plan" ? d.next : d.aop;
  if (!year) return undefined;
  const w = cost?.books?.phase[m] ?? 1 / 12;
  return { ...year, direct: year.direct * w, mid: year.mid * w, common: year.common * w, directByBu: Object.fromEntries(Object.entries(year.directByBu).map(([k, v]) => [k, v * w])) };
}
/** Department costs a dataset carries over the given months, in rupees. */
export function deptTotal(dataset: Dataset, months: number[], cost?: CostOverride): Pick<DeptCost, "direct" | "mid" | "common"> {
  const t = { direct: 0, mid: 0, common: 0 };
  for (const m of months) {
    const d = deptFor(dataset, m, cost);
    if (d) { t.direct += d.direct; t.mid += d.mid; t.common += d.common; }
  }
  return t;
}

// Each cost head as a percentage of revenue, until Finance sets its own in Cost Control.
const PCT: Record<string, number> = {
  FO_PAY_FIX: 19, FO_PAY_VR: 8, FO_PAY_VJB: 3.5, FO_PAY_RI: 1.5, FO_PAY_LTIP: 2, FO_PAY_CAR: 1,
  FO_NP_TRAVEL: 7, FO_NP_OTHER: 4,
  MO_PAY_FIX: 9, MO_PAY_VR: 3, MO_PAY_VJB: 1.5, MO_PAY_LTIP: 1, MO_PAY_CAR: 0.5,
  MO_NP_TRAVEL: 3, MO_NP_OTHER: 2,
  CC_MGMT_FIX: 6, CC_MGMT_VR: 2.5, CC_MGMT_VJB: 1, CC_MGMT_CAR: 0.5,
  CC_SUP_FIX: 7, CC_SUP_VR: 3, CC_SUP_VJB: 1, CC_SUP_LTIP: 0.5, CC_SUP_CAR: 0.5,
  CC_NP_TRAVEL: 2.8, CC_NP_OTHER: 2.5,
};
const HEADS: Record<"pay" | "travel" | "other", string[]> = {
  pay: COST_LEAVES.filter((c) => !c.includes("_NP_")),
  travel: COST_LEAVES.filter((c) => c.endsWith("_NP_TRAVEL")),
  other: COST_LEAVES.filter((c) => c.endsWith("_NP_OTHER")),
};

const COST_KINDS = ["pay", "travel", "other"] as const;
const revenueOf = (a: Amounts, m: number) => a.sales[m] + a.consult[m];
const costOf = (a: Amounts, m: number) => a.pay[m] + a.travel[m] + a.other[m];

/** The Latest Estimate of the chosen verticals: twelve months of each kind, per vertical.
 *  The achievement so far is that of the verticals together, as on the dashboard. */
function estimate(units: UnitBook[], done: number): (u: UnitBook, k: Kind, m: number) => number {
  const over = (f: (a: Amounts, m: number) => number, of: "actual" | "aop") => units.reduce((t, u) => t + ALL_MONTHS.slice(0, done).reduce((s, m) => s + f(u[of], m), 0), 0);
  const planRev = over(revenueOf, "aop"), planCost = over(costOf, "aop");
  // Months have closed but there is no AOP to go by: carry the monthly average forward.
  if (done && planRev <= 0) return (u, k, m) => (m < done ? u.actual[k][m] : sumOf(u.actual[k].slice(0, done)) / done);
  const rev = done ? over(revenueOf, "actual") / planRev : 1, cost = done && planCost > 0 ? over(costOf, "actual") / planCost : 1;
  return (u, k, m) => (m < done ? u.actual[k][m] : u.aop[k][m] * (k === "sales" || k === "consult" ? rev : cost));
}

/** Splits a total over heads by weight, keeping each at or above its floor. The parts
 *  always add back to the total; floors above it are scaled down to fit. */
function fit(total: number, weights: number[], floors: number[]): number[] {
  const w = sumOf(weights), floor = sumOf(floors);
  const even = weights.map((x) => (w > 0 ? x / w : 1 / weights.length) * total);
  if (total <= 0 || floor <= 0) return even;
  if (floor >= total) return floors.map((f) => (f / floor) * total);
  const at = even.map((v, i) => Math.max(v, floors[i])), over = sumOf(at) - total, room = sumOf(at) - floor;
  return at.map((v, i) => v - (over * (v - floors[i])) / room);
}

const weights = (cost: CostOverride | undefined, heads: string[], plan: boolean) => {
  const own = (code: string) => (plan ? cost?.plan?.[code] : undefined) ?? cost?.actual?.[code] ?? PCT[code] ?? 0;
  const w = heads.map(own);
  return w.some((x) => x > 0) ? w : heads.map((c) => PCT[c] ?? 0);
};

/** Every P&L head of some verticals over some months, as booked to them. */
function booked(dataset: Dataset, months: number[], cost: CostOverride | undefined, units: UnitBook[]): Vals {
  const out: Vals = Object.fromEntries(LEAF_CODES.map((c) => [c, 0]));
  const books = cost?.books;
  if (!books) return out;
  const plan = dataset === "aop_plan", le = dataset === "mis_le" || plan ? estimate(units, books.done) : null;
  for (const u of units) {
    const approvedPlan = plan ? u.next : undefined;
    const amount = (k: Kind, m: number): number =>
      dataset === "mis_actual" ? u.actual[k][m]
      : dataset === "mis_aop" ? u.aop[k][m]
      : dataset === "mis_py" ? u.prior?.[k][m] ?? 0
      : approvedPlan ? approvedPlan[k][m]
      : le!(u, k, m) * (plan ? PLAN_GROWTH : 1);
    for (const m of months) {
      if (m < 0 || m > 11) continue;
      const sales = amount("sales", m), consult = amount("consult", m), dept = deptFor(dataset, m, cost);
      out.NEW += sales * u.newShare;
      out.RENEWAL += sales * (1 - u.newShare);
      out.CONSULT += consult;
      out.PREMIUM += (sales + consult) / u.yield;
      // What departments have approved for this vertical: its own, and its share of the common.
      const floor: Record<string, number> = dept ? { [DEPT_DIRECT_LEAF]: (u.id && dept.directByBu[u.id]) || 0, [DEPT_MID_LEAF]: dept.mid * u.share, [DEPT_COMMON_LEAF]: dept.common * u.share } : {};
      const approved: Record<string, number> = dept ? { [DEPT_DIRECT_LEAF]: dept.direct, [DEPT_MID_LEAF]: dept.mid, [DEPT_COMMON_LEAF]: dept.common } : {};
      for (const k of COST_KINDS) {
        const heads = HEADS[k], w = weights(cost, heads, plan), total = amount(k, m);
        if (plan && !approvedPlan) {
          // Next year is still an estimate: heads Finance has set count as set, and
          // approved department costs replace the estimate up to their amount.
          const parts = fit(total, w, heads.map(() => 0));
          heads.forEach((code, i) => {
            const set = cost?.plan?.[code], est = set == null ? parts[i] : ((sales + consult) * set) / 100;
            out[code] += (floor[code] ?? 0) + Math.max(0, est - (approved[code] ?? 0) * u.share);
          });
        } else fit(total, w, heads.map((code) => floor[code] ?? 0)).forEach((v, i) => { out[heads[i]] += v; });
      }
    }
  }
  return out;
}

/** P&L heads of the company over the given months (0 = April). */
export function getHeadValues(dataset: Dataset, months: number[], cost?: CostOverride): Vals {
  return booked(dataset, months, cost, cost?.books?.units ?? []);
}

/**
 * P&L heads of the company, or of the verticals in `buIds`. A vertical shows what was
 * booked to it. Once the cost drivers are switched on, Mid Office and Support are pooled
 * and shared by them instead. The verticals always add back to the company.
 */
export function scopedValues(dataset: Dataset, months: number[], cost: CostOverride | undefined, buIds?: string[]): Vals {
  const books = cost?.books;
  if (!buIds || !books) return getHeadValues(dataset, months, cost);
  const units = books.units.filter((u) => u.id !== null && buIds.includes(u.id)), out = booked(dataset, months, cost, units);
  const share = units.reduce((t, u) => t + u.share, 0), mine = (split: Record<string, number>) => buIds.reduce((t, id) => t + (split[id] ?? 0), 0);
  // One year is compared on one basis: this year's drivers also apply to its AOP
  // and to last year, so a variance is a change in cost and not in method.
  const splits = cost?.splits?.[dataset === "aop_plan" ? "aop" : "mis"];
  if (splits?.mid || splits?.support) {
    // A Business Head does not receive the company pool; it is taken from their own share of it.
    const pool = books.whole ? getHeadValues(dataset, months, cost) : null;
    for (const leaf of COST_LEAVES) {
      const bucket = costBucket(leaf), split = bucket === "mid" || bucket === "support" ? splits[bucket] : undefined;
      if (split) out[leaf] = (pool ? pool[leaf] : share > 0 ? out[leaf] / share : 0) * mine(split);
    }
  }
  // A fixed percentage rule moves the approved common cost to the verticals it names.
  for (const m of months) {
    const d = deptFor(dataset, m, cost);
    if (d?.commonSplit) out[DEPT_COMMON_LEAF] += d.common * (mine(d.commonSplit) - (splits?.support ? mine(splits.support) : share));
  }
  return out;
}

/** The dataset and months that a cost profile is edited on. */
export function profileBasis(profile: CostProfile, cost?: CostOverride): { dataset: Dataset; months: number[] } {
  return profile === "plan" ? { dataset: "aop_plan", months: ALL_MONTHS } : { dataset: "mis_actual", months: closedMonths(cost) };
}
/** Company revenue of a cost profile, in rupees: what its percentages are taken of. */
export function profileRevenue(profile: CostProfile, cost?: CostOverride): number {
  const { dataset, months } = profileBasis(profile, cost), v = getHeadValues(dataset, months, cost);
  return v.NEW + v.RENEWAL + v.CONSULT;
}
/** Whether next year still rests on the estimate for at least one vertical. */
export const planIsEstimate = (cost?: CostOverride) => !cost?.books?.units.length || cost.books.units.some((u) => !u.next);

/** The percentage of revenue for every cost head, before Finance sets its own. */
export function defaultCostPct(): Record<string, number> {
  return Object.fromEntries(COST_LEAVES.map((c) => [c, PCT[c] ?? 0]));
}
