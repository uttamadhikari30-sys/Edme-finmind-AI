/**
 * Column model for the P&L Head statement, shared by the on-screen table and
 * the branded Excel export so both render identical numbers.
 */

import type { HeadRow, Vals } from "./head-structure";
import { ALL_MONTHS, closedMonths, monthsLabel, type CostOverride } from "./head-data";

export type HeadCol =
  | { type: "value"; key: string; label: string; vals: Vals }
  | { type: "varAmt"; key: string; label: string; a: Vals; b: Vals; neutral?: boolean }
  | { type: "varPct"; key: string; label: string; a: Vals; b: Vals; neutral?: boolean };

export type CellKind = "currency" | "pct" | "pp" | "blank";

export type HeadCell = {
  num: number | null;
  kind: CellKind;
  favorable?: boolean; // for variance cells: green when true, red when false
  neutral?: boolean; // variance cell rendered grey (no good/bad)
};

/** One column per month and the year to date, which holds the months that have ended. */
export function monthColumns(of: (idx: number[]) => Vals, cost?: CostOverride): HeadCol[] {
  const ytd = closedMonths(cost), running = cost?.books?.running;
  return [
    ...ALL_MONTHS.map((m): HeadCol => ({ type: "value", key: `m${m}`, label: `${monthsLabel(cost, [m])}${m === running ? " (in progress)" : ""}`, vals: of([m]) })),
    { type: "value", key: "fy", label: `YTD ${monthsLabel(cost, ytd)}`, vals: of(ytd) },
  ];
}

/** Next year's plan against this year. With `paper`, the plan before the consultation
 *  paper, its impact, and the plan after it. */
export function aopColumns(v: { before: Vals; after: Vals; basis: Vals; basisAop: Vals }, paper: boolean, planFy: string, basisFy: string): HeadCol[] {
  const plan = paper ? v.after : v.before;
  return [
    { type: "value", key: "plan", label: paper ? `${planFy} Normal P&L` : `${planFy} Plan`, vals: v.before },
    ...(paper
      ? ([
          { type: "varAmt", key: "impact", label: "Consultation Paper Impact", a: v.after, b: v.before, neutral: true },
          { type: "value", key: "after", label: `${planFy} P&L after Impact`, vals: v.after },
        ] as HeadCol[])
      : []),
    { type: "value", key: "pyact", label: `${basisFy} Latest Estimate`, vals: v.basis },
    { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: v.basisAop },
    { type: "varPct", key: "growth", label: "Growth %", a: plan, b: v.basis, neutral: true },
  ];
}

/** Nothing was posted or planned, such as a month still to come or a year without a ledger. */
const empty = (v: Vals) => !Object.values(v).some(Boolean);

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
