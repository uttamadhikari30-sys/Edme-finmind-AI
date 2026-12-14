/**
 * Column model for the P&L Head statement, shared by the on-screen table and
 * the branded Excel export so both render identical numbers.
 */

import type { HeadRow, Vals } from "./head-structure";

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

/** Compute one cell (a column × a row). */
export function headCell(col: HeadCol, row: HeadRow): HeadCell {
  const isPct = row.kind === "pct";

  if (col.type === "value") {
    const v = col.vals[row.code] ?? 0;
    return { num: v, kind: isPct ? "pct" : "currency" };
  }

  const a = col.a[row.code] ?? 0;
  const b = col.b[row.code] ?? 0;
  const diff = a - b;
  const favorable = row.cost ? diff <= 0 : diff >= 0;

  if (col.type === "varAmt") {
    // For percentage rows a difference in ₹ is meaningless → show percentage points.
    return { num: diff, kind: isPct ? "pp" : "currency", favorable, neutral: col.neutral };
  }

  // varPct
  if (isPct) return { num: null, kind: "blank" };
  const pct = b !== 0 ? (diff / Math.abs(b)) * 100 : null;
  return { num: pct, kind: "pct", favorable, neutral: col.neutral };
}
