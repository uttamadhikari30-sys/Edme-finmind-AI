/** A department's costs on one sheet: this year's AOP, the actual to date, an estimate
 *  for the months left, and next year's AOP, on one row per vendor. No I/O here. */
import { keyed, lineKey, monthLabel, monthName, parseSheet, upToLabel, type Line, type StoredLine } from "@/lib/dept-costs/model";

type Named = Pick<Line, "vendor_name" | "expense_head" | "allocation" | "business_unit_id" | "remarks">;
/** One line of this year. `aop` is null for a vendor that was not in the AOP. `rest` is
 *  the months left: what the department `entered`, or else the `auto` estimate. */
export type YearRow = Named & { key: string; aop: number | null; ytd: number; auto: number; entered: number | null; rest: number; total: number };
/** A figure typed for the months left, from `from_month` (April = 1) to March. */
export type Estimate = { department: string; line_key: string; from_month: number; amount_inr: number };
/** One line of the sheet. `base` is this year's line it continues; when a line is split
 *  in two, only the `first` part carries this year's figures, so nothing counts twice. */
export type SheetRow = Omit<Line, "amount_inr"> & { amount_inr: number | null; base: YearRow | null; first: boolean; /** From a file: the months left. */ left?: number | null };

const plain = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const nameOf = (l: Named) => `${lineKey(l)}|${l.allocation}|${l.business_unit_id ?? ""}`;

/** Finds the row each line belongs to. The same vendor can be listed several times, so
 *  the nature of expenses decides first; `loose` lines may then take any row left over. */
function pair<R extends Named>(rows: R[], lines: Named[], loose: (l: Named) => boolean, taken = new Set<R>()): (R | null)[] {
  const by = new Map<string, R[]>(), used = new Set(taken), out: (R | null)[] = lines.map(() => null);
  for (const r of rows) by.set(nameOf(r), [...(by.get(nameOf(r)) ?? []), r]);
  for (const exact of [true, false]) lines.forEach((l, i) => {
    if (out[i] || (!exact && !loose(l))) return;
    const hit = by.get(nameOf(l))?.find((r) => !used.has(r) && (!exact || plain(r.remarks) === plain(l.remarks)));
    if (hit) { out[i] = hit; used.add(hit); }
  });
  return out;
}

/** This year's lines with the actual of the closed months. The months left are estimated
 *  at each line's average monthly actual; with no actual at all, the AOP stands. A figure
 *  the department typed replaces the estimate. Actuals recorded after it was typed come off
 *  it, so the full year it stands for stays the same. */
export function thisYear(aop: Line[], actual: StoredLine[], over: number, typed: Estimate[] = []): { rows: YearRow[]; last: number } {
  const rows: YearRow[] = keyed(aop).map(({ amount_inr, source_key: _s, ...l }) => ({ ...l, aop: amount_inr, ytd: 0, auto: 0, entered: null, rest: 0, total: 0 }));
  const said = new Map(typed.map((e) => [e.line_key, e])), since = new Map<YearRow, number>();
  const months = new Map<number, StoredLine[]>(), extra = new Map<string, number>();
  for (const l of actual) { const m = parseSheet(l.fiscal_year).month; if (m > 0 && m <= over) months.set(m, [...(months.get(m) ?? []), l]); }
  const last = Math.max(0, ...months.keys());
  for (const m of [...months.keys()].sort((a, b) => a - b)) {
    const lines = months.get(m)!, found = pair(rows, lines, (l) => !l.remarks);
    lines.forEach((l, i) => {
      let row = found[i];
      if (!row) {
        const k = `actual|${nameOf(l)}`.slice(0, 580), n = (extra.get(k) ?? 0) + 1;
        extra.set(k, n);
        row = { vendor_name: l.vendor_name, expense_head: l.expense_head, allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: l.remarks, key: `${k}#${n}`, aop: null, ytd: 0, auto: 0, entered: null, rest: 0, total: 0 };
        rows.push(row);
      }
      row.ytd += l.amount_inr;
      if (m >= (said.get(row.key)?.from_month ?? 13)) since.set(row, (since.get(row) ?? 0) + l.amount_inr);
    });
  }
  for (const r of rows) {
    r.ytd = Math.round(r.ytd * 100) / 100;
    r.auto = last ? Math.round((r.ytd / last) * (12 - last)) : r.aop ?? 0;
    const e = last < 12 ? said.get(r.key) : undefined;
    r.entered = e ? Math.max(0, Math.round((e.amount_inr - (since.get(r) ?? 0)) * 100) / 100) : null;
    r.rest = r.entered ?? r.auto;
    r.total = r.ytd + r.rest;
  }
  return { rows, last };
}

/** Next year's lines beside this year's. A line of this year with no AOP for next year
 *  yet stays on the sheet with an empty amount; it is never stored. */
export function sheetRows(year: YearRow[], saved: (Omit<Line, "amount_inr"> & { amount_inr: number | null; left?: number | null })[]): SheetRow[] {
  const byKey = new Map(year.map((r) => [r.key, r])), linked = saved.map((l) => (l.source_key ? byKey.get(l.source_key) ?? null : null));
  const rest = saved.map((l, i) => ({ l, i })).filter(({ i }) => !linked[i]);
  pair(year, rest.map((x) => x.l), () => true, new Set(linked.filter((r): r is YearRow => !!r))).forEach((r, j) => (linked[rest[j].i] = r));
  const of = new Map<YearRow, SheetRow[]>(), added: SheetRow[] = [];
  saved.forEach((l, i) => {
    const base = linked[i], had = base ? of.get(base) ?? [] : added;
    had.push({ ...l, source_key: base?.key ?? l.source_key ?? null, base, first: !!base && !had.length });
    if (base) of.set(base, had);
  });
  return [...year.flatMap((r) => of.get(r) ?? [{ vendor_name: r.vendor_name, expense_head: r.expense_head, allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks, source_key: r.key, amount_inr: null, base: r, first: true }]), ...added];
}

/** Last year's vendor, when this line now names another one. */
export const vendorBefore = (r: Pick<SheetRow, "vendor_name" | "base">): string | null => (r.base && plain(r.base.vendor_name) !== plain(r.vendor_name) ? r.base.vendor_name : null);

export type Sums = { aop: number; ytd: number; rest: number; total: number };
export const sumYear = (rows: YearRow[]): Sums => rows.reduce((t, r) => ({ aop: t.aop + (r.aop ?? 0), ytd: t.ytd + r.ytd, rest: t.rest + r.rest, total: t.total + r.total }), { aop: 0, ytd: 0, rest: 0, total: 0 });

/** The months-left heading of a file, in any month it could have been downloaded. */
export const REST_HEAD = /^(jfm|mar|[a-z]{3} to mar)$/;

/** The column headings, the same on screen and in Excel. They follow the last month with
 *  an actual: once December is in, they read "YTD Dec 2026 Actual" and "JFM". */
export function headings(current: string, next: string, last: number) {
  const left = last === 9 ? "JFM" : last >= 12 ? "Remaining" : last === 11 ? "Mar" : `${monthName(last + 1)} to Mar`;
  return {
    aop: `AOP ${current}`, ytd: last ? `YTD ${monthLabel(current, last)} Actual` : "YTD Actual", rest: left, total: `Total ${current}`, next: `AOP ${next}`, up: "Increase from Previous Year",
    notes: { ytd: last ? upToLabel(current, last) : "No actual recorded", rest: last >= 12 ? "Year complete" : last ? "Estimate" : "Estimate, from the AOP", total: last >= 12 ? "Actual" : "Actual plus estimate", next: "Full year", up: `Against Total ${current}` },
  };
}
