/** The expenses month by month, as Finance types them, and what one Save sends. No I/O here. */
import { lineProblem, sheetKey, type Line } from "@/lib/dept-costs/model";
import type { YearRow } from "@/lib/dept-costs/one-sheet";

/** frozen = by Finance here, so in the P&L; closed = in Month Close, frozen here before or not. Only an open month is edited. */
export type MonthState = "open" | "frozen" | "closed";
export const STATE_LABEL: Record<MonthState, string> = { open: "Open", frozen: "Frozen", closed: "Closed" };
/** Where each month stands that has ended. `over`: how many have. */
export const statesOf = (fy: string, over: number, freezes: { fiscal_year: string }[], closed: string[] = []): Record<number, MonthState> =>
  Object.fromEntries(Array.from({ length: over }, (_, i) => { const k = sheetKey(fy, i + 1); return [i + 1, closed.includes(k) ? "closed" : freezes.some((f) => f.fiscal_year === k) ? "frozen" : "open"]; }));
/** Row key, then month (April = 1), then the text typed. */
export type Typed = Record<string, Record<number, string>>;
export type NewExpense = Pick<Line, "vendor_name" | "expense_head" | "allocation" | "business_unit_id" | "remarks"> & { id: string; months: Record<number, string> };

const num = (s: string | undefined) => Number(s) || 0;
export const amountOf = (r: YearRow, m: number, typed?: Record<number, string>) => (typed?.[m] !== undefined ? num(typed[m]) : r.months[m - 1]?.amount ?? 0);
export const sumOf = (rows: YearRow[], m: number, typed: Typed = {}) => rows.reduce((t, r) => t + amountOf(r, m, typed[r.key]), 0);

/** The figures that changed, in the months that are open. A month with no line of its own gets one, under the name the
 *  row was planned with, so that it stays on this row. */
export function changedCells(rows: YearRow[], typed: Typed, open: number[]) {
  return rows.flatMap((r) => open.flatMap((month): object[] => {
    const text = typed[r.key]?.[month], was = r.months[month - 1], amount = num(text);
    if (text === undefined || amount === (was?.amount ?? 0)) return [];
    if (was?.ids.length) return was.ids.map((id, i) => ({ month, id, amount_inr: i ? 0 : amount }));
    return [{ month, key: r.key.startsWith("actual|") ? null : r.key, amount_inr: amount, vendor_name: r.before ?? r.vendor_name, expense_head: r.expense_head, allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks }];
  }));
}
export const newExpenses = (list: NewExpense[], open: number[]) =>
  list.map(({ months, ...r }) => ({ ...r, business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null, months: open.filter((m) => num(months[m]) > 0).map((month) => ({ month, amount_inr: num(months[month]) })) }));
export const newProblem = (r: NewExpense): string | null =>
  lineProblem({ ...r, amount_inr: 0 }) ?? (Object.values(r.months).some((v) => num(v) > 0) ? null : "Enter the cost of at least one month");
