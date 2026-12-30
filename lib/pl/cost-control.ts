/**
 * Cost Control — flows the company's cost for a category (Payroll / Travel /
 * Admin) to each vertical, split into Direct (Front Office), Mid (Mid Office)
 * and Support (Common / allocated), following the contribution-margin head
 * structure's allocation logic: a vertical's direct cost is its own, while
 * mid-office and support cost are allocated by their cost drivers, or by revenue
 * share until the drivers are switched on.
 */

import { computeHead, HEAD_ROWS, COST_LEAVES, costBucket, type Vals } from "./head-structure";
import { scopedValues, type Dataset, type CostOverride } from "./head-data";
import { UNASSIGNED, unassignedHeads } from "@/lib/unassigned";

export type CostCat = "payroll" | "travel" | "admin";
export type Bucket = "direct" | "mid" | "support";
export type CostHead = { code: string; label: string; bucket: Bucket; cat: CostCat };

export const BUCKET_LABEL: Record<Bucket, string> = { direct: "Direct · Front Office", mid: "Allocated · Mid Office", support: "Allocated · Support" };

function catOf(code: string): CostCat {
  if (code.endsWith("_NP_TRAVEL")) return "travel";
  if (code.endsWith("_NP_OTHER")) return "admin";
  return "payroll";
}
function officeLabel(code: string): string {
  if (code.startsWith("FO_")) return "Front Office";
  if (code.startsWith("MO_")) return "Mid Office";
  if (code.startsWith("CC_MGMT_")) return "Common · Mgmt";
  if (code.startsWith("CC_SUP_")) return "Common · Support";
  if (code.startsWith("CC_")) return "Common";
  return "";
}
const LEAF_LABEL: Record<string, string> = Object.fromEntries(HEAD_ROWS.map((r) => [r.code, r.label]));

/** Every editable cost head, with its category and Direct/Mid/Support bucket. */
export const COST_HEADS: CostHead[] = COST_LEAVES.map((code) => ({
  code,
  cat: catOf(code),
  bucket: (costBucket(code) ?? "support") as Bucket,
  label: `${officeLabel(code)} · ${LEAF_LABEL[code] ?? code}`,
}));

export function headsForCat(cat: CostCat): CostHead[] {
  return COST_HEADS.filter((h) => h.cat === cat);
}
export type CostRow = { name: string; isTotal?: boolean; direct: number; mid: number; support: number; total: number };

export const COST_CATS: { key: CostCat; label: string; note: string }[] = [
  { key: "payroll", label: "Payroll Cost", note: "Fixed and variable pay, joining bonus, LTIP and car." },
  { key: "travel", label: "Travel Cost", note: "Travelling of front office, mid office and support." },
  { key: "admin", label: "Administrative Cost", note: "All other cost, such as rent, technology and services." },
];

function bucketsFor(v: Vals, cat: CostCat): { direct: number; mid: number; support: number } {
  if (cat === "payroll") return { direct: v.FO_PAY || 0, mid: v.MO_PAY || 0, support: (v.CC_MGMT || 0) + (v.CC_SUP || 0) };
  if (cat === "travel") return { direct: v.FO_NP_TRAVEL || 0, mid: v.MO_NP_TRAVEL || 0, support: v.CC_NP_TRAVEL || 0 };
  return { direct: v.FO_NP_OTHER || 0, mid: v.MO_NP_OTHER || 0, support: v.CC_NP_OTHER || 0 };
}

/** The company first, then its verticals by cost, then what was posted or planned without one:
 *  the rows add up to the company. */
export function costControlMatrix(dataset: Dataset, cat: CostCat, units: { id: string; name: string }[], months: number[], cost?: CostOverride): CostRow[] {
  const row = (name: string, heads: Record<string, number>, isTotal = false): CostRow => {
    const b = bucketsFor(computeHead(heads), cat);
    return { name, isTotal, ...b, total: b.direct + b.mid + b.support };
  };
  const left = unassignedHeads(dataset, months, cost, units.map((u) => u.id)), rest = left && row(UNASSIGNED, left);
  return [
    row("Edme Platform", scopedValues(dataset, months, cost), true),
    ...units.map((u) => row(u.name, scopedValues(dataset, months, cost, [u.id]))).sort((a, b) => b.total - a.total),
    ...(rest && [rest.direct, rest.mid, rest.support].some((v) => Math.abs(v) >= 1) ? [rest] : []),
  ];
}
