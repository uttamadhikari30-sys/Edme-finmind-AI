/**
 * Calibrated management figures for the P&L Head statement.
 *
 * Deterministic, not random: the same months always produce the same numbers.
 * Calibrated so Total Revenue and EBITDA track the rest of the platform
 * (YTD Apr–Nov ≈ ₹33 Cr revenue, ~34% EBITDA margin), with every leaf line of
 * the broker CM structure populated. Figures are in rupees.
 *
 * Datasets:
 *   mis_actual — FY2026-27 actuals          (MIS P&L)
 *   mis_aop    — FY2026-27 plan             (MIS P&L comparison)
 *   mis_py     — FY2025-26 actuals          (MIS P&L — prior year)
 *   mis_le     — FY2026-27 latest estimate  (MIS P&L — full-year LE)
 *   aop_plan   — FY2027-28 plan             (AOP management / "created" P&L)
 */

import { LEAF_CODES, NON_COST_LEAVES, COST_LEAVES, costBucket, scaleLeaves, type Vals } from "./head-structure";
import type { Splits } from "@/lib/allocation/model";

export type Dataset = "mis_actual" | "mis_aop" | "mis_py" | "mis_le" | "aop_plan";

/** Cost profile family a dataset belongs to (actual vs plan). */
export type CostProfile = "actual" | "plan";
export function profileOf(dataset: Dataset): CostProfile {
  return dataset === "mis_aop" || dataset === "aop_plan" ? "plan" : "actual";
}

/**
 * Editable cost override: each cost leaf as a % of total revenue, per profile.
 * When supplied, it replaces the hardcoded PCT for cost leaves only; revenue
 * and memo leaves (New/Renewal/Consultancy/Premium/GST) are never overridden.
 */
export type CostOverride = Partial<Record<CostProfile, Record<string, number>>> & { dept?: DeptCosts; splits?: Splits };

/**
 * CFO-approved department costs (every department), in rupees. They sit INSIDE the
 * admin heads: a head is the larger of its estimate and what has been approved, so
 * nothing is counted twice while some departments are still to submit.
 *   direct — booked to the vertical the department chose
 *   mid    — Mid Office, allocated by its cost drivers
 *   common — Support, by a fixed percentage rule if there is one, else its cost drivers
 */
export type DeptCost = { direct: number; directByBu: Record<string, number>; mid: number; common: number; commonSplit?: Record<string, number> };
/** aop and next are full-year amounts; actual has one entry per month, April first. */
export type DeptCosts = { aop?: DeptCost; actual?: (DeptCost | undefined)[]; next?: DeptCost };
export const DEPT_DIRECT_LEAF = "FO_NP_OTHER";
export const DEPT_MID_LEAF = "MO_NP_OTHER";
export const DEPT_COMMON_LEAF = "CC_NP_OTHER";

/** A month's department costs for a dataset. A yearly AOP amount is spread like
 *  revenue. The latest estimate is actuals where approved, and the AOP after that. */
function deptFor(dataset: Dataset, m: number, cost?: CostOverride): DeptCost | undefined {
  const d = cost?.dept;
  if (!d || dataset === "mis_py") return undefined;
  if (dataset === "mis_actual") return d.actual?.[m];
  if (dataset === "mis_le" && d.actual?.[m]) return d.actual[m];
  const year = dataset === "aop_plan" ? d.next : d.aop;
  if (!year) return undefined;
  const w = REV_MONTH_LAKHS[m] / REV_YEAR_LAKHS;
  return { ...year, direct: year.direct * w, mid: year.mid * w, common: year.common * w, directByBu: Object.fromEntries(Object.entries(year.directByBu).map(([k, v]) => [k, v * w])) };
}
/** Department costs a dataset carries over the year, in rupees. */
export function deptYear(dataset: Dataset, cost?: CostOverride): Pick<DeptCost, "direct" | "mid" | "common"> {
  const t = { direct: 0, mid: 0, common: 0 };
  for (let m = 0; m < 12; m++) {
    const d = deptFor(dataset, m, cost);
    if (d) { t.direct += d.direct; t.mid += d.mid; t.common += d.common; }
  }
  return t;
}

// Dataset-level revenue multiplier vs FY26-27 actual.
const DS_FACTOR: Record<Dataset, number> = {
  mis_actual: 1,
  mis_aop: 1.024, // plan ~2.4% above actual (actuals read slightly below AOP)
  mis_py: 0.89, // prior year ~11% smaller (so YoY ≈ +12%)
  mis_le: 1.005, // latest estimate tracks the actual run-rate
  aop_plan: 1.15, // FY27-28 AOP is 15% over FY26-27
};

// Per-line spread: aop/py/le vary each leaf a little so variance isn't flat.
// actual + plan stay uniform (plan is exactly +15%).
const DS_SPREAD: Record<Dataset, number> = {
  mis_actual: 0,
  mis_aop: 0.06,
  mis_py: 0.05,
  mis_le: 0.035,
  aop_plan: 0,
};

// Monthly Total Revenue, Apr…Mar, in ₹ lakhs. Sums to ₹140,000 L = ₹1,400 Cr FY.
const REV_MONTH_LAKHS = [11200, 11400, 11500, 11700, 11550, 11650, 11700, 11900, 11650, 12000, 12100, 11650];
const REV_YEAR_LAKHS = REV_MONTH_LAKHS.reduce((s, l) => s + l, 0);

// Each leaf as a % of Total Revenue (Total Revenue = New + Renewal + Consultancy = 100).
// Calibrated to a ~10.7% Normalised EBITDA (PBT ≈ ₹150 Cr on ₹1,400 Cr revenue).
const PCT: Record<string, number> = {
  NEW: 36, RENEWAL: 52, CONSULT: 12, BIZ_SOURCED: 4,
  FO_PAY_FIX: 19, FO_PAY_VR: 8, FO_PAY_VJB: 3.5, FO_PAY_RI: 1.5, FO_PAY_LTIP: 2, FO_PAY_CAR: 1,
  FO_NP_TRAVEL: 7, FO_NP_OTHER: 4,
  MO_PAY_FIX: 9, MO_PAY_VR: 3, MO_PAY_VJB: 1.5, MO_PAY_LTIP: 1, MO_PAY_CAR: 0.5,
  MO_NP_TRAVEL: 3, MO_NP_OTHER: 2,
  CC_MGMT_FIX: 6, CC_MGMT_VR: 2.5, CC_MGMT_VJB: 1, CC_MGMT_CAR: 0.5,
  CC_SUP_FIX: 7, CC_SUP_VR: 3, CC_SUP_VJB: 1, CC_SUP_LTIP: 0.5, CC_SUP_CAR: 0.5,
  CC_NP_TRAVEL: 2.8, CC_NP_OTHER: 2.5,
  GST: 1.5,
};

// Small deterministic hash → [0,1)
function h(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return ((x >>> 0) % 100000) / 100000;
}

// Leaf values for a single month of a dataset, in rupees.
function monthLeaves(dataset: Dataset, m: number, cost?: CostOverride): Vals {
  const rev = REV_MONTH_LAKHS[m] * 1e5 * DS_FACTOR[dataset]; // rupees
  const yield_ = 0.146 + h(`y${m}`) * 0.012; // 14.6%–15.8%
  const spreadRange = DS_SPREAD[dataset];
  // Prior year is history — it keeps the calibrated baseline so a current-year
  // cost edit reads as a genuine YoY move, not a rewrite of last year.
  const costPct = dataset === "mis_py" ? undefined : cost?.[profileOf(dataset)];

  const dept = deptFor(dataset, m, cost);
  const approved: Record<string, number> = dept ? { [DEPT_DIRECT_LEAF]: dept.direct, [DEPT_MID_LEAF]: dept.mid, [DEPT_COMMON_LEAF]: dept.common } : {};

  const out: Vals = {};
  for (const code of LEAF_CODES) {
    if (code === "PREMIUM") {
      out.PREMIUM = Math.round(rev / yield_);
      continue;
    }
    // Cost leaves may be overridden by the editable Cost Config; revenue/memo
    // leaves always come from the calibrated PCT map.
    const basePct =
      costPct && !NON_COST_LEAVES.has(code) && costPct[code] != null ? costPct[code] : PCT[code] ?? 0;
    // Once Finance drops the estimate for this year (sets it to 0), MIS Actual and
    // MIS AOP both show approved department costs only, so they stay comparable.
    const dropped = dataset === "mis_aop" && code in approved && cost?.actual?.[code] === 0;
    let val = dropped ? 0 : (rev * basePct) / 100;
    if (spreadRange > 0) {
      // Per-line spread centred on 1.0 so some lines land favourable, some not.
      const spread = 1 - spreadRange + h(`${dataset}${code}${m}`) * spreadRange * 2;
      val = val * spread;
    }
    out[code] = Math.round(Math.max(val, approved[code] ?? 0));
  }
  return out;
}

/** Summed leaf values for a dataset across the given month indices (0 = Apr). */
export function getHeadValues(dataset: Dataset, monthIdxs: number[], cost?: CostOverride): Vals {
  const sum: Vals = {};
  for (const code of LEAF_CODES) sum[code] = 0;
  for (const m of monthIdxs) {
    if (m < 0 || m > 11) continue;
    const leaves = monthLeaves(dataset, m, cost);
    for (const code of LEAF_CODES) sum[code] += leaves[code] || 0;
  }
  return sum;
}

/**
 * Leaf values for part of the company. Revenue and Front Office follow the revenue
 * share; Mid Office and Support follow their cost drivers once those are switched
 * on. Approved department costs marked for a vertical go to that vertical in full.
 * The verticals always add back to the company figure. Pass `buIds` for a vertical
 * or team, omit it for company.
 */
export function scopedValues(dataset: Dataset, monthIdxs: number[], cost: CostOverride | undefined, share: number, buIds?: string[]): Vals {
  const company = getHeadValues(dataset, monthIdxs, cost);
  if (!buIds) return scaleLeaves(company, share);
  // One year is compared on one basis: this year's drivers also apply to its AOP
  // and to last year, so a variance is a change in cost and not in method.
  const splits = cost?.splits?.[dataset === "aop_plan" ? "aop" : "mis"];
  const shareFor = (leaf: string) => {
    const bucket = costBucket(leaf);
    const split = bucket === "mid" || bucket === "support" ? splits?.[bucket] : undefined;
    return split ? buIds.reduce((t, id) => t + (split[id] ?? 0), 0) : share;
  };
  const out: Vals = {};
  for (const leaf of LEAF_CODES) out[leaf] = company[leaf] * shareFor(leaf);
  // Move each approved amount from its shared head to the verticals that bear it.
  const place = (leaf: string, approved: number, split: Record<string, number>, whole: number) => {
    if (approved <= 0 || whole <= 0) return;
    const mine = buIds.reduce((t, id) => t + (split[id] ?? 0), 0) / whole;
    out[leaf] += approved * (mine - shareFor(leaf));
  };
  for (const m of monthIdxs) {
    const dept = deptFor(dataset, m, cost);
    if (!dept) continue;
    place(DEPT_DIRECT_LEAF, dept.direct, dept.directByBu, dept.direct);
    if (dept.commonSplit) place(DEPT_COMMON_LEAF, dept.common, dept.commonSplit, 1);
  }
  return out;
}

/** Full-year total revenue for a dataset, in rupees (for ₹↔% conversions). */
export function annualRevenue(dataset: Dataset): number {
  return REV_MONTH_LAKHS.reduce((s, l) => s + l, 0) * 1e5 * DS_FACTOR[dataset];
}

/** Representative dataset for a cost profile (its ₹ base for the editor). */
export function datasetForProfile(profile: CostProfile): Dataset {
  return profile === "plan" ? "aop_plan" : "mis_actual";
}

/** Default % of revenue for every cost leaf (the calibrated baseline). */
export function defaultCostPct(): Record<string, number> {
  const o: Record<string, number> = {};
  for (const code of COST_LEAVES) o[code] = PCT[code] ?? 0;
  return o;
}

/** Current month index (0 = Apr) for a FY starting in April, from a date. */
export function fyMonthIndex(d: Date): number {
  return (d.getMonth() - 3 + 12) % 12;
}
