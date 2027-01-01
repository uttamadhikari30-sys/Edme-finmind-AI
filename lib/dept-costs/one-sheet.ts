/** A department's costs on one sheet: this year's AOP, the actual to date, an estimate
 *  for the months left, and next year's AOP, on one row per vendor. No I/O here. */
import { keyed, lineKey, monthLabel, monthName, parseSheet, upToLabel, type Line, type StoredLine } from "@/lib/dept-costs/model";

type Named = Pick<Line, "vendor_name" | "expense_head" | "allocation" | "business_unit_id" | "remarks">;
/** What a row holds in one month. `ids`: the stored lines behind it, known to Finance only. */
export type Cell = { amount: number; ids: string[] };
/** One line of this year. `aop` is null for a vendor that was not in the AOP. `rest` is
 *  the months left: what the department `entered`, or else the `auto` estimate. */
export type YearRow = Named & {
  key: string; aop: number | null; ytd: number; auto: number; entered: number | null; rest: number; total: number;
  /** The party name the line was planned under, when it was changed during the year, and the key the change is stored with. */
  before: string | null; named: string | null;
  /** An expense added during the year: its id, and who added it. */
  added: string | null; by: string | null;
  /** April first; empty where the month holds nothing. */
  months: (Cell | undefined)[];
};
/** Another party name for a line of this year. The line stays the one it was planned as. */
export type Renamed = { department: string; fiscal_year: string; line_key: string; vendor_name: string };
/** An expense that was not in this year's AOP. Its months are stored lines with this key. */
export type Added = Named & { id: string; department: string; fiscal_year: string; rest_inr: number | null; rest_from: number | null; by_name?: string | null };
export const addedKey = (id: string) => `added|${id}`;
/** A figure typed for the months left, from `from_month` (April = 1) to March. */
export type Estimate = { department: string; line_key: string; from_month: number; amount_inr: number };
/** One line of the sheet. `base` is this year's line it continues; when a line is split
 *  in two, only the `first` part carries this year's figures, so nothing counts twice. */
export type SheetRow = Omit<Line, "amount_inr"> & { amount_inr: number | null; base: YearRow | null; first: boolean; /** From a file: the actual to date and the months left. */ ytd?: number | null; left?: number | null };

const plain = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** The same name, whatever its capitals and spaces. */
export const sameName = (a: string | null | undefined, b: string | null | undefined) => plain(a) === plain(b);
export const nameOf = (l: Omit<Named, "remarks">) => `${lineKey(l)}|${l.allocation}|${l.business_unit_id ?? ""}`;

/** Finds the row each line belongs to. The same vendor can be listed several times, so
 *  the nature of expenses decides first; `loose` lines may then take any row left over. */
export function pair<R extends Named & { before?: string | null }>(rows: R[], lines: Named[], loose: (l: Named) => boolean, taken = new Set<R>()): (R | null)[] {
  const by = new Map<string, R[]>(), used = new Set(taken), out: (R | null)[] = lines.map(() => null);
  // A line whose party name was changed is known by both names. When the new one is another line's name too,
  // the lines that fit fewer rows choose first.
  for (const r of rows) for (const k of [nameOf(r), ...(r.before ? [nameOf({ ...r, vendor_name: r.before })] : [])]) by.set(k, [...(by.get(k) ?? []), r]);
  const fits = lines.map((l) => by.get(nameOf(l)) ?? []), order = lines.map((_, i) => i).sort((a, b) => fits[a].length - fits[b].length || a - b);
  for (const exact of [true, false]) for (const i of order) {
    if (out[i] || (!exact && !loose(lines[i]))) continue;
    const hit = fits[i].find((r) => !used.has(r) && (!exact || plain(r.remarks) === plain(lines[i].remarks)));
    if (hit) { out[i] = hit; used.add(hit); }
  }
  return out;
}

/** This year's lines with the actual of the closed months. The months left are estimated
 *  at each line's average monthly actual; with no actual at all, the AOP stands. A figure
 *  the department typed replaces the estimate. Actuals recorded after it was typed come off
 *  it, so the full year it stands for stays the same. `actual` is either the lines month by
 *  month (Finance) or each line's year to date (fn_dept_year_actual); both give the same rows.
 *  `upTo`: the last month with an actual of the whole department, when these are only a part of its lines. */
export function thisYear(aop: Line[], actual: StoredLine[], over: number, typed: Estimate[] = [], { names = [], added = [] }: { names?: Renamed[]; added?: Added[] } = {}, upTo = 0): { rows: YearRow[]; last: number } {
  const row = (l: Named, key: string, aop: number | null, of?: Added): YearRow => ({
    vendor_name: l.vendor_name, expense_head: l.expense_head, allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: l.remarks,
    key, aop, ytd: 0, auto: 0, entered: null, rest: 0, total: 0, before: null, named: null, added: of?.id ?? null, by: of?.by_name ?? null, months: Array(12).fill(undefined),
  });
  const rows = [...keyed(aop).map((l) => row(l, l.key, l.amount_inr)), ...added.map((a) => row(a, addedKey(a.id), null, a))], own = new Map(rows.map((r) => [r.key, r]));
  const said = new Map([...typed, ...added.flatMap((a) => (a.rest_inr === null ? [] : [{ line_key: addedKey(a.id), from_month: a.rest_from ?? 1, amount_inr: a.rest_inr }]))].map((e) => [e.line_key, e])), since = new Map<YearRow, number>();
  const months = new Map<number, StoredLine[]>(), extra = new Map<string, number>();
  for (const l of actual) { const m = parseSheet(l.fiscal_year).month; if (m > 0 && m <= over) months.set(m, [...(months.get(m) ?? []), l]); }
  const last = Math.max(Math.min(upTo, over), 0, ...months.keys());
  const put = (m: number, l: StoredLine, to: YearRow | null | undefined) => {
    let r = to;
    if (!r) {
      const k = `actual|${nameOf(l)}`.slice(0, 580), n = (extra.get(k) ?? 0) + 1;
      extra.set(k, n);
      rows.push((r = row(l, `${k}#${n}`, null)));
    }
    r.ytd += l.amount_inr;
    const c = (r.months[m - 1] ??= { amount: 0, ids: [] });
    c.amount = Math.round((c.amount + l.amount_inr) * 100) / 100;
    if (l.id) c.ids.push(l.id);
    if (m >= (said.get(r.key)?.from_month ?? 13)) since.set(r, (since.get(r) ?? 0) + l.amount_inr);
  };
  // A line that names its row goes there; the others find theirs by name. A line whose row is gone, because
  // an import replaced it, comes last and joins the first row with its name.
  const orphans: [number, StoredLine][] = [];
  for (const m of [...months.keys()].sort((a, b) => a - b)) {
    const free = months.get(m)!.filter((l) => { const r = l.source_key ? own.get(l.source_key) : null; if (r) put(m, l, r); else if (l.source_key) orphans.push([m, l]); return !l.source_key; });
    const found = pair(rows.filter((r) => !r.added), free, (l) => !l.remarks);
    free.forEach((l, i) => put(m, l, found[i]));
  }
  const party = new Map(names.map((n) => [n.line_key, n.vendor_name.trim()]));
  for (const [m, o] of orphans) { const l = { ...o, vendor_name: party.get(o.source_key!) ?? o.vendor_name }; put(m, l, rows.find((r) => !r.added && nameOf(r) === nameOf(l))); }
  const keys = new Set(rows.map((r) => r.key));
  for (const r of rows) {
    // A changed name stays when an import takes the line into the AOP, or out of it.
    const other = r.key.startsWith("actual|") ? r.key.slice(7) : `actual|${r.key}`;
    r.named = r.added ? null : party.has(r.key) ? r.key : party.has(other) && !keys.has(other) ? other : null;
    const name = r.named && party.get(r.named);
    if (name && name !== r.vendor_name) { if (plain(name) !== plain(r.vendor_name)) r.before = r.vendor_name; r.vendor_name = name; }
    r.ytd = Math.round(r.ytd * 100) / 100;
    r.auto = last ? Math.round((r.ytd / last) * (12 - last)) : r.aop ?? 0;
    const e = last < 12 ? said.get(r.key) : undefined;
    r.entered = e ? Math.max(0, Math.round((e.amount_inr - (since.get(r) ?? 0)) * 100) / 100) : null;
    r.rest = r.entered ?? r.auto;
    r.total = r.ytd + r.rest;
  }
  // A line outside the AOP that Finance has set to nothing in every month is off the sheet.
  return { rows: rows.filter((r) => r.aop !== null || r.added || r.ytd > 0 || r.entered !== null), last };
}

/** The vendor of next year's line: it follows a party name that was changed during this year. */
export const vendorOf = (l: Pick<Line, "vendor_name">, base?: Pick<YearRow, "before" | "vendor_name"> | null) => (base?.before && sameName(l.vendor_name, base.before) ? base.vendor_name : l.vendor_name);

/** Next year's lines beside this year's. A line of this year with no AOP for next year
 *  yet stays on the sheet with an empty amount; it is never stored. */
export function sheetRows(year: YearRow[], saved: (Omit<Line, "amount_inr"> & Pick<SheetRow, "amount_inr" | "ytd" | "left">)[]): SheetRow[] {
  const byKey = new Map(year.map((r) => [r.key, r])), linked = saved.map((l) => (l.source_key ? byKey.get(l.source_key) ?? null : null));
  const rest = saved.map((l, i) => ({ l, i })).filter(({ i }) => !linked[i]);
  pair(year, rest.map((x) => x.l), () => true, new Set(linked.filter((r): r is YearRow => !!r))).forEach((r, j) => (linked[rest[j].i] = r));
  const of = new Map<YearRow, SheetRow[]>(), added: SheetRow[] = [];
  saved.forEach((l, i) => {
    const base = linked[i], had = base ? of.get(base) ?? [] : added;
    had.push({ ...l, vendor_name: vendorOf(l, base), source_key: base?.key ?? l.source_key ?? null, base, first: !!base && !had.length });
    if (base) of.set(base, had);
  });
  return [...year.flatMap((r) => of.get(r) ?? [{ vendor_name: r.vendor_name, expense_head: r.expense_head, allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks, source_key: r.key, amount_inr: null, base: r, first: true }]), ...added];
}

/** Last year's vendor, when this line now names another one. */
export const vendorBefore = (r: Pick<SheetRow, "vendor_name" | "base">): string | null => (r.base && plain(r.base.vendor_name) !== plain(r.vendor_name) ? r.base.vendor_name : null);

export type Sums = { aop: number; ytd: number; rest: number; total: number };
export const sumYear = (rows: Pick<YearRow, "aop" | "ytd" | "rest" | "total">[]): Sums => rows.reduce((t, r) => ({ aop: t.aop + (r.aop ?? 0), ytd: t.ytd + r.ytd, rest: t.rest + r.rest, total: t.total + r.total }), { aop: 0, ytd: 0, rest: 0, total: 0 });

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
