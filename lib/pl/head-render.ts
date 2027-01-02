/**
 * Column model for the P&L Head statement, shared by the on-screen table and
 * the branded Excel export so both render identical numbers.
 */

import { computeHead, type HeadRow, type Vals } from "./head-structure";
import { monthNames } from "@/lib/aop/plan-year";
import type { Mark } from "@/lib/marks";
import { ALL_MONTHS, closedMonths, monthsLabel, planYears, scopedValues, type CostOverride, type Dataset } from "./head-data";

export type HeadCol = (
  | { type: "value"; key: string; label: string; vals: Vals }
  | { type: "varAmt"; key: string; label: string; a: Vals; b: Vals; neutral?: boolean }
  | { type: "varPct"; key: string; label: string; a: Vals; b: Vals; neutral?: boolean }
) & { /** The first column of a set, which has a line before it. */ edge?: boolean; /** A column of a total. */ sum?: boolean; /** Its colour. */ mark?: Mark };
/** A set of columns under one name, such as a business. */
export type HeadBand = { key: string; name: string; note?: string; span: number; sum?: boolean; /** Shows or hides its verticals. */ toggle?: () => void; open?: boolean };

export type CellKind = "currency" | "pct" | "pp" | "blank";

export type HeadCell = {
  num: number | null;
  kind: CellKind;
  favorable?: boolean; // for variance cells: green when true, red when false
  neutral?: boolean; // variance cell rendered grey (no good/bad)
};

/** The figures the monthly P&L can show, the AOP in hand first. */
export const MONTHLY = (cost?: CostOverride): { id: Dataset; label: string }[] => {
  const fy = cost?.books?.fy ?? "", plan = planYears(cost).fy;
  return [{ id: "aop_plan", label: `${plan} AOP` }, { id: "mis_actual", label: `${fy} Actual` }, ...(plan === fy ? [] : [{ id: "mis_aop" as const, label: `${fy} AOP` }]), { id: "mis_le", label: `${fy} Latest Estimate` }];
};
/** The colour of a set of figures. An estimate has none. */
export const markOf = (ds: Dataset): Mark | undefined => ({ mis_actual: "act", mis_aop: "aop", aop_plan: "hi" } as Partial<Record<Dataset, Mark>>)[ds];
/** One column per month and their total. An actual ends in the year to date, which holds the months that
 *  have ended and are posted; the other figures in the full year. */
export function monthColumns(of: (idx: number[]) => Vals, cost?: CostOverride, dataset: Dataset = "mis_actual"): HeadCol[] {
  const ytd = closedMonths(cost), done = cost?.books?.done ?? 0, partial = cost?.books?.partial ?? [], names = dataset === "aop_plan" ? monthNames(planYears(cost).fy) : cost?.books?.months ?? [];
  const note = (m: number) => (dataset === "mis_actual" && partial.includes(m) ? " (not complete)" : dataset === "mis_le" && m >= done ? " (estimate)" : "");
  return [
    ...ALL_MONTHS.map((m): HeadCol => ({ type: "value", key: `m${m}`, label: `${names[m] ?? ""}${note(m)}`, vals: of([m]) })),
    { type: "value", key: "fy", mark: markOf(dataset), ...(dataset === "mis_actual" ? { label: `YTD ${monthsLabel(cost, ytd)}`, vals: of(ytd) } : { label: "Full Year", vals: of(ALL_MONTHS) }) },
  ];
}

/** Next year's plan against this year. With `paper`, the plan before the consultation
 *  paper, its impact, and the plan after it. */
export function aopColumns(v: { before: Vals; after: Vals; basis: Vals; basisAop: Vals }, paper: boolean, planFy: string, basisFy: string): HeadCol[] {
  const plan = paper ? v.after : v.before;
  return [
    { type: "value", key: "plan", label: paper ? `${planFy} Normal P&L` : `${planFy} AOP`, vals: v.before, mark: "hi" },
    ...(paper
      ? ([
          { type: "varAmt", key: "impact", label: "Consultation Paper Impact", a: v.after, b: v.before, neutral: true },
          { type: "value", key: "after", label: `${planFy} P&L after Impact`, vals: v.after, mark: "hi" },
        ] as HeadCol[])
      : []),
    { type: "value", key: "pyact", label: `${basisFy} Latest Estimate`, vals: v.basis },
    { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: v.basisAop, mark: "aop" },
    { type: "varPct", key: "growth", label: "Growth %", a: plan, b: v.basis, neutral: true, mark: "hi" },
  ];
}

/** Nothing was posted or planned, such as a month still to come or a year without a ledger. */
const empty = (v: Vals) => !Object.values(v).some(Boolean);

/** Whether last year's ledger is there to compare with. A statement without it leaves out the two columns. */
export const hasPrior = (cost?: CostOverride) => !empty(computeHead(scopedValues("mis_py", ALL_MONTHS, cost)));
export const priorColumns = (a: Vals, py: Vals): HeadCol[] => [
  { type: "value", key: "py", label: "Prior Year", vals: py },
  { type: "varPct", key: "yoy", label: "YoY %", a, b: py },
];

/** Compute one cell (a column × a row). Where there is nothing to show, num is null. */
export function headCell(col: HeadCol, row: HeadRow): HeadCell {
  const isPct = row.kind === "pct";
  if (col.type !== "value" && (empty(col.a) || empty(col.b))) return { num: null, kind: "blank" };

  if (col.type === "value") {
    const v = col.vals[row.code] ?? 0;
    return { num: v || null, kind: isPct ? "pct" : "currency" };
  }

  const a = col.a[row.code] ?? 0;
  const b = col.b[row.code] ?? 0;
  if (!a && !b) return { num: null, kind: "blank" }; // nothing on this line, in either
  const diff = a - b;
  const favorable = row.cost ? diff <= 0 : diff >= 0;

  if (col.type === "varAmt") {
    // For percentage rows a difference in ₹ is meaningless → show percentage points.
    return { num: col.neutral ? diff || null : diff, kind: isPct ? "pp" : "currency", favorable, neutral: col.neutral };
  }

  // varPct
  if (isPct) return { num: null, kind: "blank" };
  const pct = b !== 0 ? (diff / Math.abs(b)) * 100 : null;
  return { num: pct, kind: "pct", favorable, neutral: col.neutral };
}
