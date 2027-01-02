/** Which sheets there are, and what is on each of them. The Sales Team's cost is entered by the verticals: each has a
 *  sheet of its own, and "sales" keeps what belongs to no vertical, Mid Office and Support. This year's lines, names and
 *  added expenses of all of them are stored under "sales" (032), so they are told apart here by the vertical they are
 *  charged to. The screen and the Excel file both read this. No I/O here. */
import { baseDept, parseSheet, unitOf, type Sheet, type SheetId, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { thisYear, type Added, type Estimate, type Renamed, type YearRow } from "@/lib/dept-costs/one-sheet";

export type Loaded = {
  lines: StoredLine[]; estimates: Estimate[]; names: Renamed[]; added: Added[]; sheets: Pick<Sheet, "department">[]; /** The active ones. */ verticals: Vertical[];
  years: { current: string; next: string; running: string; actual: { fy: string; over: number }[] };
  /** The last month of this year with an actual of the Sales Team. A Business Head is told, who sees only the own lines. */
  salesLast?: number;
};
/** This year of a sheet, what was changed in it, and the AOP entered for next year. */
export type Entry = { year: { rows: YearRow[]; last: number }; stored: { names: Renamed[]; added: Added[] }; plan: StoredLine[] };

function group<T>(list: T[], id: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of list) { const k = id(x), at = m.get(k); if (at) at.push(x); else m.set(k, [x]); }
  return m;
}

export function openSheets({ lines, estimates, names, added, sheets, verticals, years, salesLast = 0 }: Loaded) {
  const active = new Set(verticals.map((v) => v.id)), home = (department: string, unit: string | null | undefined) => (department === "sales" && unit && active.has(unit) ? `sales:${unit}` : department);
  // A changed name is kept with the key of its line: that names the vertical, or an added expense, whose months name it.
  const expense = new Map(lines.flatMap((l) => (l.department === "sales" && l.source_key?.startsWith("added|") ? [[l.source_key, l.business_unit_id] as const] : [])));
  const unitOfKey = (k: string) => /\|vertical\|([0-9a-f-]{36})#\d+$/.exec(k)?.[1] ?? expense.get(k);
  const own = group(lines, (l) => home(l.department, l.business_unit_id)), plans = group(lines.filter((l) => l.fiscal_year === years.next), (l) => l.department);
  const named = group(names, (n) => home(n.department, unitOfKey(n.line_key))), more = group(added, (a) => home(a.department, a.business_unit_id)), typed = group(estimates, (e) => e.department);
  const monthOf = (l: StoredLine, fy: string) => { const s = parseSheet(l.fiscal_year); return s.fy === fy ? s.month : 0; };

  function yearOf(id: string, fy: string): Omit<Entry, "plan"> {
    const over = years.actual.find((y) => y.fy === fy)?.over ?? (fy < years.running ? 12 : 0), now = fy === years.current, mine = own.get(id) ?? [], of = (x: { fiscal_year: string }) => x.fiscal_year === fy;
    const stored = { names: (named.get(id) ?? []).filter(of), added: (more.get(id) ?? []).filter(of) };
    // The estimate of a vertical's line runs from the last month of the whole Sales Team, as it did on one sheet.
    const upTo = baseDept(id) === "sales" ? lines.reduce((t, l) => { const m = l.department === "sales" ? monthOf(l, fy) : 0; return m > t && m <= over ? m : t; }, now ? salesLast : 0) : 0;
    return { year: thisYear(mine.filter(of), mine.filter((l) => monthOf(l, fy) > 0), over, now ? typed.get(id) : [], stored, upTo), stored };
  }
  const kept = new Map<string, Entry>();
  const sheet = (id: SheetId): Entry => {
    if (!kept.has(id)) kept.set(id, { ...yearOf(id, years.current), plan: plans.get(id) ?? [] });
    return kept.get(id)!;
  };
  // A vertical has a sheet here once it has Sales Team cost, this year or next. One that is closed keeps what was entered for it.
  const known = new Set([...own.keys(), ...more.keys(), ...sheets.map((s) => s.department as string)]), closed = [...own.keys()].filter((id) => { const u = unitOf(id); return !!u && !active.has(u); }) as SheetId[];
  const team = [...verticals.map((v) => `sales:${v.id}` as SheetId).filter((id) => known.has(id)), ...closed, "sales" as SheetId];
  /** The sheets of a department: one, and for the Sales Team one for each vertical, then what belongs to none. */
  const of = (d: SheetId): SheetId[] => (d === "sales" ? team : [d]);
  return {
    of, sheet,
    /** All lines of a department in a year, its sheets together. */
    rows: (d: SheetId, fy: string): YearRow[] => of(d).flatMap((id) => (fy === years.current ? sheet(id) : yearOf(id, fy)).year.rows),
  };
}
export type Sheets = ReturnType<typeof openSheets>;
