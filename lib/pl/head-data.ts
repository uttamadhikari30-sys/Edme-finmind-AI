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

import { LEAF_CODES, type Vals } from "./head-structure";

export type Dataset = "mis_actual" | "mis_aop" | "mis_py" | "mis_le" | "aop_plan";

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
function monthLeaves(dataset: Dataset, m: number): Vals {
  const rev = REV_MONTH_LAKHS[m] * 1e5 * DS_FACTOR[dataset]; // rupees
  const yield_ = 0.146 + h(`y${m}`) * 0.012; // 14.6%–15.8%
  const spreadRange = DS_SPREAD[dataset];

  const out: Vals = {};
  for (const code of LEAF_CODES) {
    if (code === "PREMIUM") {
      out.PREMIUM = Math.round(rev / yield_);
      continue;
    }
    let val = (rev * (PCT[code] ?? 0)) / 100;
    if (spreadRange > 0) {
      // Per-line spread centred on 1.0 so some lines land favourable, some not.
      const spread = 1 - spreadRange + h(`${dataset}${code}${m}`) * spreadRange * 2;
      val = val * spread;
    }
    out[code] = Math.round(val);
  }
  return out;
}

/** Summed leaf values for a dataset across the given month indices (0 = Apr). */
export function getHeadValues(dataset: Dataset, monthIdxs: number[]): Vals {
  const sum: Vals = {};
  for (const code of LEAF_CODES) sum[code] = 0;
  for (const m of monthIdxs) {
    if (m < 0 || m > 11) continue;
    const leaves = monthLeaves(dataset, m);
    for (const code of LEAF_CODES) sum[code] += leaves[code] || 0;
  }
  return sum;
}

/** Current month index (0 = Apr) for a FY starting in April, from a date. */
export function fyMonthIndex(d: Date): number {
  return (d.getMonth() - 3 + 12) % 12;
}
