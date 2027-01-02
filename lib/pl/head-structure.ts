/**
 * The management "P&L Head" hierarchy for an insurance broker — the exact
 * contribution-margin structure Edme uses for the MIS P&L and the AOP
 * management ("created") P&L. Premium & yield at the top, revenue split into
 * New / Renewal / Consultancy / Business Sourced, Front- and Mid-office direct
 * cost broken into payroll (Fixed / Variable / JB / LTIP / Car) and non-payroll,
 * CM1 / CM2, allocated Common Cost, and Normalised + Revised EBITDA.
 *
 * This is a reporting layer over the ledger and the AOP: head-data.ts takes their
 * totals and splits them between these heads, so it always agrees with the dashboard.
 */

export type HeadKind =
  | "section" // group header, no own value (its children carry it)
  | "leaf" // a seeded value
  | "group" // sum of its leaf children
  | "subtotal" // a named sum (Total Revenue, Direct Cost …)
  | "margin" // CM1 / CM2 / EBITDA
  | "pct" // a percentage row
  | "memo"; // Premium (a volume, not part of the P&L math)

export type HeadRow = {
  code: string;
  label: string;
  level: 0 | 1 | 2;
  kind: HeadKind;
  cost?: boolean; // a cost line (over-budget is unfavourable)
  strong?: boolean; // visually emphasised (margins / key subtotals)
};

/** The ordered statement, top to bottom, exactly as the P&L Head sheet. */
export const HEAD_ROWS: HeadRow[] = [
  { code: "PREMIUM", label: "Premium", level: 0, kind: "memo" },
  { code: "YIELD", label: "Avg Yield %", level: 0, kind: "pct" },

  { code: "REV", label: "Revenue", level: 0, kind: "section" },
  { code: "NEW", label: "New", level: 1, kind: "leaf" },
  { code: "RENEWAL", label: "Renewal", level: 1, kind: "leaf" },
  { code: "NBC", label: "Net Brokerage & Commission (incl Rewards)", level: 1, kind: "subtotal" },
  { code: "CONSULT", label: "Consultancy", level: 1, kind: "leaf" },
  { code: "REV_TOTAL", label: "Total — Revenue", level: 0, kind: "subtotal", strong: true },
  { code: "BIZ_SOURCED", label: "Business Sourced", level: 1, kind: "leaf" },
  { code: "NET_REV", label: "Net Revenue incl business sourced", level: 0, kind: "subtotal", strong: true },
  { code: "FEES", label: "Less: Distribution Fees", level: 1, kind: "leaf", cost: true },
  { code: "NET_FEES", label: "Net Revenue after Distribution Fees", level: 0, kind: "subtotal", strong: true },

  { code: "FO", label: "Front Office — Direct Cost", level: 0, kind: "section" },
  { code: "FO_PAY", label: "Payroll cost", level: 1, kind: "group", cost: true },
  { code: "FO_PAY_FIX", label: "Fixed", level: 2, kind: "leaf", cost: true },
  { code: "FO_PAY_VR", label: "Variable — Regular", level: 2, kind: "leaf", cost: true },
  { code: "FO_PAY_VJB", label: "Variable — JB", level: 2, kind: "leaf", cost: true },
  { code: "FO_PAY_RI", label: "Variable — additional RI bonus", level: 2, kind: "leaf", cost: true },
  { code: "FO_PAY_LTIP", label: "LTIP / Def Comm", level: 2, kind: "leaf", cost: true },
  { code: "FO_PAY_CAR", label: "Car Valuation", level: 2, kind: "leaf", cost: true },
  { code: "FO_NONPAY", label: "Non-Payroll cost", level: 1, kind: "group", cost: true },
  { code: "FO_NP_TRAVEL", label: "Traveling cost", level: 2, kind: "leaf", cost: true },
  { code: "FO_NP_OTHER", label: "Other than travel cost", level: 2, kind: "leaf", cost: true },
  { code: "FO_TOTAL", label: "Direct Cost — Front Office", level: 0, kind: "subtotal", cost: true, strong: true },

  { code: "CM1", label: "Contribution Margin 1", level: 0, kind: "margin", strong: true },
  { code: "CM1_PCT", label: "Contribution Margin 1 %", level: 0, kind: "pct" },

  { code: "MO", label: "Mid Office — Direct Cost", level: 0, kind: "section" },
  { code: "MO_PAY", label: "Payroll cost", level: 1, kind: "group", cost: true },
  { code: "MO_PAY_FIX", label: "Fixed", level: 2, kind: "leaf", cost: true },
  { code: "MO_PAY_VR", label: "Variable — Regular", level: 2, kind: "leaf", cost: true },
  { code: "MO_PAY_VJB", label: "Variable — JB", level: 2, kind: "leaf", cost: true },
  { code: "MO_PAY_LTIP", label: "LTIP / Def Comm", level: 2, kind: "leaf", cost: true },
  { code: "MO_PAY_CAR", label: "Car Valuation", level: 2, kind: "leaf", cost: true },
  { code: "MO_NONPAY", label: "Non-Payroll cost", level: 1, kind: "group", cost: true },
  { code: "MO_NP_TRAVEL", label: "Traveling cost", level: 2, kind: "leaf", cost: true },
  { code: "MO_NP_OTHER", label: "Other than travel cost", level: 2, kind: "leaf", cost: true },
  { code: "MO_TOTAL", label: "Direct Cost — Mid Office", level: 0, kind: "subtotal", cost: true, strong: true },

  { code: "CM2", label: "Contribution Margin 2", level: 0, kind: "margin", strong: true },
  { code: "CM2_PCT", label: "Contribution Margin 2 %", level: 0, kind: "pct" },

  { code: "CC", label: "Common Cost (Allocated)", level: 0, kind: "section" },
  { code: "CC_MGMT", label: "Payroll cost — Management", level: 1, kind: "group", cost: true },
  { code: "CC_MGMT_FIX", label: "Fixed", level: 2, kind: "leaf", cost: true },
  { code: "CC_MGMT_VR", label: "Variable — Regular", level: 2, kind: "leaf", cost: true },
  { code: "CC_MGMT_VJB", label: "Variable — JB", level: 2, kind: "leaf", cost: true },
  { code: "CC_MGMT_CAR", label: "Car Valuation", level: 2, kind: "leaf", cost: true },
  { code: "CC_SUP", label: "Payroll cost — Support", level: 1, kind: "group", cost: true },
  { code: "CC_SUP_FIX", label: "Fixed", level: 2, kind: "leaf", cost: true },
  { code: "CC_SUP_VR", label: "Variable — Regular", level: 2, kind: "leaf", cost: true },
  { code: "CC_SUP_VJB", label: "Variable — JB", level: 2, kind: "leaf", cost: true },
  { code: "CC_SUP_LTIP", label: "LTIP / Def Comm", level: 2, kind: "leaf", cost: true },
  { code: "CC_SUP_CAR", label: "Car Valuation", level: 2, kind: "leaf", cost: true },
  { code: "CC_NONPAY", label: "Non-Payroll cost", level: 1, kind: "group", cost: true },
  { code: "CC_NP_TRAVEL", label: "Traveling cost", level: 2, kind: "leaf", cost: true },
  { code: "CC_NP_OTHER", label: "Other than travel cost", level: 2, kind: "leaf", cost: true },
  { code: "CC_TOTAL", label: "Total — Common Cost", level: 0, kind: "subtotal", cost: true, strong: true },

  { code: "EBITDA", label: "Normalised EBITDA", level: 0, kind: "margin", strong: true },
  { code: "EBITDA_PCT", label: "EBITDA %", level: 0, kind: "pct" },
  { code: "GST", label: "GST credit", level: 0, kind: "leaf" },
  { code: "EBITDA_REV", label: "Revised EBITDA", level: 0, kind: "margin", strong: true },
  { code: "EBITDA_REV_PCT", label: "EBITDA %", level: 0, kind: "pct" },
];

/** Leaf codes that carry a seeded value (everything else is derived). */
export const LEAF_CODES = [
  "PREMIUM", "NEW", "RENEWAL", "CONSULT", "BIZ_SOURCED", "FEES",
  "FO_PAY_FIX", "FO_PAY_VR", "FO_PAY_VJB", "FO_PAY_RI", "FO_PAY_LTIP", "FO_PAY_CAR",
  "FO_NP_TRAVEL", "FO_NP_OTHER",
  "MO_PAY_FIX", "MO_PAY_VR", "MO_PAY_VJB", "MO_PAY_LTIP", "MO_PAY_CAR",
  "MO_NP_TRAVEL", "MO_NP_OTHER",
  "CC_MGMT_FIX", "CC_MGMT_VR", "CC_MGMT_VJB", "CC_MGMT_CAR",
  "CC_SUP_FIX", "CC_SUP_VR", "CC_SUP_VJB", "CC_SUP_LTIP", "CC_SUP_CAR",
  "CC_NP_TRAVEL", "CC_NP_OTHER",
  "GST",
] as const;

/** Revenue, what comes off it, and memo leaves — NOT editable cost heads. */
export const NON_COST_LEAVES = new Set(["PREMIUM", "NEW", "RENEWAL", "CONSULT", "BIZ_SOURCED", "FEES", "GST"]);

/** Editable cost heads (every leaf that is a cost line). */
export const COST_LEAVES = LEAF_CODES.filter((c) => !NON_COST_LEAVES.has(c));

/** Which Direct/Mid/Support bucket a cost leaf belongs to (by office prefix). */
export function costBucket(code: string): "direct" | "mid" | "support" | null {
  if (code.startsWith("FO_")) return "direct";
  if (code.startsWith("MO_")) return "mid";
  if (code.startsWith("CC_")) return "support";
  return null;
}

/** Whether a cost leaf is payroll or non payroll. */
export const costPart = (code: string): "pay" | "other" => (code.includes("_NP_") ? "other" : "pay");

export type Vals = Record<string, number>;

/** Roll leaf values up into every subtotal, margin and percentage. */
export function computeHead(v: Vals): Vals {
  const o: Vals = { ...v };
  o.NBC = (v.NEW || 0) + (v.RENEWAL || 0);
  o.REV_TOTAL = o.NBC + (v.CONSULT || 0);
  o.NET_REV = o.REV_TOTAL + (v.BIZ_SOURCED || 0);
  o.NET_FEES = o.NET_REV - (v.FEES || 0);

  o.FO_PAY = (v.FO_PAY_FIX || 0) + (v.FO_PAY_VR || 0) + (v.FO_PAY_VJB || 0) + (v.FO_PAY_RI || 0) + (v.FO_PAY_LTIP || 0) + (v.FO_PAY_CAR || 0);
  o.FO_NONPAY = (v.FO_NP_TRAVEL || 0) + (v.FO_NP_OTHER || 0);
  o.FO_TOTAL = o.FO_PAY + o.FO_NONPAY;
  o.CM1 = o.NET_FEES - o.FO_TOTAL;

  o.MO_PAY = (v.MO_PAY_FIX || 0) + (v.MO_PAY_VR || 0) + (v.MO_PAY_VJB || 0) + (v.MO_PAY_LTIP || 0) + (v.MO_PAY_CAR || 0);
  o.MO_NONPAY = (v.MO_NP_TRAVEL || 0) + (v.MO_NP_OTHER || 0);
  o.MO_TOTAL = o.MO_PAY + o.MO_NONPAY;
  o.CM2 = o.CM1 - o.MO_TOTAL;

  o.CC_MGMT = (v.CC_MGMT_FIX || 0) + (v.CC_MGMT_VR || 0) + (v.CC_MGMT_VJB || 0) + (v.CC_MGMT_CAR || 0);
  o.CC_SUP = (v.CC_SUP_FIX || 0) + (v.CC_SUP_VR || 0) + (v.CC_SUP_VJB || 0) + (v.CC_SUP_LTIP || 0) + (v.CC_SUP_CAR || 0);
  o.CC_NONPAY = (v.CC_NP_TRAVEL || 0) + (v.CC_NP_OTHER || 0);
  o.CC_TOTAL = o.CC_MGMT + o.CC_SUP + o.CC_NONPAY;

  o.EBITDA = o.CM2 - o.CC_TOTAL;
  o.EBITDA_REV = o.EBITDA + (v.GST || 0);

  const base = o.REV_TOTAL || 0;
  o.YIELD = v.PREMIUM > 0 ? (o.REV_TOTAL / v.PREMIUM) * 100 : 0;
  o.CM1_PCT = base ? (o.CM1 / base) * 100 : 0;
  o.CM2_PCT = base ? (o.CM2 / base) * 100 : 0;
  o.EBITDA_PCT = base ? (o.EBITDA / base) * 100 : 0;
  o.EBITDA_REV_PCT = base ? (o.EBITDA_REV / base) * 100 : 0;
  return o;
}
