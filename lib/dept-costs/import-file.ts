/** Reads Finance's yearly cost sheet (one row per vendor: AOP for the year, one
 *  year-to-date actual) into department AOP and monthly actual lines. No I/O here
 *  beyond parsing the workbook. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, baseDept, DEPARTMENTS, monthsLabel, parseSheet, type DeptId, type Line, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { nameOf, pair, sameName, thisYear, type Added, type Renamed, type YearRow } from "@/lib/dept-costs/one-sheet";

export type LoadLine = Line & { department: DeptId };
/** What is stored already: this year's lines with their changes on screen, the months that take no change (frozen or
 *  closed), the months in which Finance has typed figures since the last import, and the departments that entered
 *  this year's AOP in this system. */
export type Stand = { lines: StoredLine[]; names: Renamed[]; added: Added[]; locked: number[]; typed: number[]; own: DeptId[] };
export type Loaded = {
  fy: string; upTo: number; aop: LoadLine[]; actual: { month: number; lines: LoadLine[] }[];
  /** `open` takes the file's actual and `frozen` stays. `typed`: open months whose typed figures the file replaces.
   *  `gone`: later months from an earlier file, which this one does not reach. */
  months: { open: number[]; frozen: number[]; typed: number[]; gone: number[] };
  departments: { department: DeptId; lines: number; aop: number; actual: number }[];
  /** Where each cost centre in the file goes, and how much of it. */
  centres: { name: string; to: string; aop: number; actual: number }[];
  leftOut: { reason: string; lines: number; aop: number; actual: number }[];
  /** An AOP entered in this system stays as it is: its total, and what the file has for the same department. */
  kept: { department: DeptId; aop: number; file: number }[];
};

export const DEPT: Record<string, DeptId> = {
  ...Object.fromEntries(DEPARTMENTS.map((d) => [d.label.toLowerCase(), d.id])),
  legal: "legal", "sales team": "sales", "strategy & research team": "strategy", "f&a": "finance", csr: "finance", ifsca: "admin",
};
/** Offices and shared services: nobody's own vertical, so they are shared by the allocation rules. */
const SHARED = /^(|support & mid-office( hc)?|front, support & mid|corporate|datacenter cost|mumbai - ho|.+ branch|bhubaneswar|reinsurance cost|reinsurance- gift city|ifsca gift city|sm)$/;
const PAYROLL = "part of payroll cost";
const MONTHS = ["apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar"];

export const plain = (v: any): any => (v && typeof v === "object" && !(v instanceof Date) ? ("error" in v ? v.error : "result" in v || "formula" in v || "sharedFormula" in v ? plain(v.result) : "richText" in v ? v.richText.map((t: any) => t.text).join("") : v.text ?? null) : v);
export const text = (v: any) => String(plain(v) ?? "").replace(/\s+/g, " ").trim();
export const paise = (n: number) => Math.round(n * 100) / 100;

/** Who a cost centre named in a file belongs to: a vertical by its name, by its code, or by both as our own files write
 *  them. Null when the app does not know it. */
export function chargeOf(centre: string, verticals: Vertical[]): Pick<Line, "allocation" | "business_unit_id"> | null {
  const key = centre.trim().toLowerCase(), named = (n: string) => verticals.find((v) => [v.name, v.code, v.code && v.name.replace(` (${v.code})`, "")].some((x) => !!x && x.trim().toLowerCase() === n));
  // A file can name the code of a vertical where this login sees the name only.
  const v = named(key) ?? named(key.replace(/ \([a-z][a-z-]*\d+\)$/, "")) ?? named(key.replace(/^reinsurance- ?/, ""));
  if (v) return { allocation: "vertical", business_unit_id: v.id };
  if (key === ALLOCATED_LABEL.mid.toLowerCase() || /^mid-?office\b/.test(key)) return { allocation: "mid", business_unit_id: null };
  if (key === ALLOCATED_LABEL.common.toLowerCase() || SHARED.test(key)) return { allocation: "common", business_unit_id: null };
  return null;
}

type FileLine = LoadLine & { ytd: number; centre: string; to: string };
const rs = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

/** Each line's year to date over the months that can still change: what the frozen months hold comes off it first.
 *  So that a line stays on its row, it keeps the name it was planned under when the vendor was renamed on screen,
 *  and the nature it was frozen with. */
function spread(all: FileLine[], fy: string, upTo: number, at: Stand): { lines: FileLine[]; actual: Loaded["actual"]; months: Loaded["months"] } | { error: string } {
  const upto = Array.from({ length: upTo }, (_, i) => i + 1), frozen = upto.filter((m) => at.locked.includes(m)), open = upto.filter((m) => !frozen.includes(m));
  const held = (r: YearRow | null) => (r ? frozen.reduce((t, m) => t + (r.months[m - 1]?.amount ?? 0), 0) : 0);
  const kept = new Map<FileLine, number>(), same = new Map<FileLine, Partial<FileLine>>(), off: { vendor: string; ytd: number; held: number }[] = [];
  for (const d of DEPARTMENTS) {
    const of = (x: { department: string }) => baseDept(x.department) === d.id, file = all.filter(of), own = at.lines.filter(of);
    const { rows } = thisYear(own.filter((l) => l.fiscal_year === fy), own.filter((l) => l.fiscal_year !== fy), 12, [], { names: at.names.filter(of), added: at.added.filter(of) });
    const to = pair(rows, file, () => true);
    file.forEach((l, i) => {
      const r = to[i];
      kept.set(l, held(r));
      if (r) same.set(l, { ...(r.before && sameName(l.vendor_name, r.vendor_name) && { vendor_name: r.before }), ...(held(r) > 0 && !r.added && { remarks: r.remarks }) });
    });
    for (const r of rows) if (!to.includes(r) && held(r) > 0) {
      // An expense added on screen stays beside the file, unless the file has a line of the same name: that one takes over.
      const twin = r.added ? file.find((l) => nameOf(l) === nameOf(r)) : null;
      if (twin) kept.set(twin, kept.get(twin)! + held(r)); else if (!r.added) off.push({ vendor: r.vendor_name, ytd: 0, held: held(r) });
    }
  }
  const due = new Map(all.map((l) => { const h = kept.get(l) ?? 0, v = paise(l.ytd - h); return [l, h > 0 && Math.abs(v) < 1 ? 0 : v]; }));
  for (const l of all) if (due.get(l)! < 0 || (due.get(l)! > 0 && !open.length)) off.push({ vendor: l.vendor_name, ytd: l.ytd, held: kept.get(l)! });
  if (off.length) {
    const list = off.slice(0, 4).map((x) => `${x.vendor} (file ${rs(x.ytd)}, frozen ${rs(x.held)})`).join(", ") + (off.length > 4 ? ` and ${off.length - 4} more` : ""), when = monthsLabel(fy, frozen);
    return { error: open.length ? `${when} is frozen and holds more than the file for ${list}. Correct the file, or ask the CFO to unfreeze.` : `${when} is frozen, and the file has another actual for ${list}. Ask the CFO to unfreeze, or import the file of a later month.` };
  }
  const lines = all.map((l) => ({ ...l, ...same.get(l) })), spent = lines.map((l, i) => ({ l, left: due.get(all[i])! })).filter(({ l }) => l.ytd > 0);
  // A vendor listed twice keeps both lines in every month, so that each amount meets its own row.
  const times = new Map<string, number>();
  for (const { l } of spent) times.set(`${l.department}|${nameOf(l)}`, (times.get(`${l.department}|${nameOf(l)}`) ?? 0) + 1);
  const on = spent.filter(({ l, left }) => left > 0 || times.get(`${l.department}|${nameOf(l)}`)! > 1);
  const actual = open.map((month, i) => ({ month, lines: on.map(({ l, left }) => {
    const each = paise(left / open.length);
    return bare(l, i + 1 < open.length ? each : paise(left - each * (open.length - 1))); // the last month takes the rounding
  }) }));
  const stored = [...new Set(at.lines.filter((l) => !l.source_key).map((l) => parseSheet(l.fiscal_year).month))].sort((a, b) => a - b);
  return { lines, actual, months: { open, frozen, typed: open.filter((m) => at.typed.includes(m)), gone: stored.filter((m) => m > upTo && !at.locked.includes(m) && !at.typed.includes(m)) } };
}
const bare = ({ ytd: _y, centre: _c, to: _t, ...l }: FileLine, amount_inr: number): LoadLine => ({ ...l, amount_inr });

export async function readCostSheet(buf: ArrayBuffer, verticals: Vertical[], fy: string, stand: Stand): Promise<Loaded | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  let ws: ExcelJS.Worksheet | undefined, at = 0;
  const col: Record<string, number> = {};
  for (const s of wb.worksheets) {
    for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
      const heads = Array.from({ length: Math.min(60, s.columnCount) }, (_, i) => text(s.getCell(r, i + 1).value).toLowerCase());
      if (!heads.includes("department") || !heads.includes("vendor name")) continue;
      ws = s; at = r;
      heads.forEach((h, i) => { if (h && !(h in col)) col[h] = i + 1; });
    }
  }
  if (!ws) return { error: "No row with the headings Department and Vendor name was found." };
  const find = (re: RegExp) => Object.entries(col).find(([h]) => re.test(h));
  // "FY 2026-27 AOP Total" or "AOP FY 26-27"; a file with both years is read for the current one.
  const yearOf = (h: string) => { const m = /(\d{2,4})-(\d{2})/.exec(h)!; return `FY ${m[1].slice(-2).padStart(4, "20")}-${m[2]}`; };
  const aopCols = Object.entries(col).filter(([h]) => /^(fy \d{4}-\d{2} aop total|aop fy \d{2,4}-\d{2})$/.test(h)), aopCol = aopCols.find(([h]) => yearOf(h) === fy) ?? aopCols[0];
  const ytd = find(/^ytd [a-z]{3}/), category = find(/^(category of expenses|expenses? head)$/)?.[1], nature = find(/^nature of expenses$/)?.[1], vertical = col.vertical ?? find(/^charged? to$/)?.[1];
  const missing = [!category && "Category of expenses", !vertical && "Vertical", !aopCol && "FY … AOP Total", !ytd && "YTD (month)"].filter(Boolean);
  if (missing.length) return { error: `These columns are missing: ${missing.join(", ")}.` };
  const fileFy = yearOf(aopCol![0]);
  if (fileFy !== fy) return { error: `The file is for ${fileFy}. Only the current year, ${fy}, can be imported.` };
  const upTo = MONTHS.indexOf(ytd![0].slice(4, 7)) + 1;
  if (!upTo) return { error: `"${ytd![0]}" does not name a month.` };

  const all: FileLine[] = [], payroll = { lines: 0, aop: 0, actual: 0 };
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const cell = (c?: number) => (c ? text(ws!.getCell(n, c).value) : "");
    const dep = cell(col.department), vendor = cell(col["vendor name"]), cat = cell(category), centre = cell(vertical);
    if (!dep && !vendor && !cat) continue;
    const money: number[] = [];
    for (const c of [aopCol![1], ytd![1]]) {
      const raw = cell(c).replace(/[,₹\s]/g, ""), v = raw === "" || raw === "-" ? 0 : Number(raw);
      if (!Number.isFinite(v) || v < 0) return { error: `Row ${n}: "${cell(c)}" is not a valid amount.` };
      money.push(paise(v));
    }
    const [aop, actual] = money;
    if (!aop && !actual) continue;
    if (centre.toLowerCase() === PAYROLL) { payroll.lines++; payroll.aop += aop; payroll.actual += actual; continue; }
    const department = DEPT[dep.toLowerCase()];
    if (!department) return { error: `Row ${n}: "${dep || "blank"}" is not a department in the system.` };
    const charge = chargeOf(centre, verticals);
    if (!charge) return { error: `Row ${n}: "${centre}" is not a vertical or a shared cost centre in the system.` };
    const { allocation, business_unit_id } = charge;
    const head = cat || cell(nature) || "Miscellaneous", kind = cell(nature);
    // The office or branch stays readable in the remarks once the cost is shared.
    const remarks = [kind.toLowerCase() === head.toLowerCase() ? "" : kind, allocation === "vertical" ? "" : centre].filter(Boolean).join(" · ").slice(0, 500) || null;
    all.push({ department, vendor_name: (vendor || "To be finalized").slice(0, 200), expense_head: head.slice(0, 200), amount_inr: aop, ytd: actual, allocation, business_unit_id, remarks, centre: centre || "(blank)", to: allocation === "vertical" ? verticals.find((v) => v.id === business_unit_id)!.name : ALLOCATED_LABEL[allocation] });
  }
  if (!all.length) return { error: "No cost lines were found under the headings." };

  const aopOf = (ls: { department: string; amount_inr: number }[], d: DeptId) => paise(ls.reduce((t, l) => t + (baseDept(l.department) === d ? l.amount_inr : 0), 0));
  const here = stand.lines.filter((l) => l.fiscal_year === fy), kept = stand.own.map((department) => ({ department, aop: aopOf(here, department), file: aopOf(all, department) }));
  for (const l of all) if (stand.own.includes(l.department)) l.amount_inr = 0;
  const used = all.filter((l) => l.amount_inr > 0 || l.ytd > 0), out = spread(used, fy, upTo, stand);
  if ("error" in out) return out;
  const aop = out.lines.filter((l) => l.amount_inr > 0).map((l) => bare(l, l.amount_inr));
  if (!aop.length && !out.actual.some((m) => m.lines.length)) {
    const why = kept.some((k) => k.file > 0) ? `The ${fy} AOP was entered in this system and stays as it is` : "The file has no AOP";
    return { error: `There is nothing to import. ${why}, and ${used.length ? "the actual is already in the frozen months" : "the file has no actual"}.` };
  }
  const sum = <K,>(key: (l: FileLine) => K) => {
    const m = new Map<K, { lines: number; aop: number; actual: number; first: FileLine }>();
    for (const l of used) { const x = m.get(key(l)) ?? { lines: 0, aop: 0, actual: 0, first: l }; x.lines++; x.aop += l.amount_inr; x.actual += l.ytd; m.set(key(l), x); }
    return [...m.values()].sort((a, b) => b.aop + b.actual - a.aop - a.actual);
  };
  return {
    fy, upTo, aop, actual: out.actual, months: out.months, kept,
    departments: sum((l) => l.department).map(({ first, ...x }) => ({ department: first.department, ...x })),
    centres: sum((l) => l.centre.toLowerCase()).map(({ first, aop, actual: a }) => ({ name: first.centre, to: first.to, aop, actual: a })),
    leftOut: payroll.lines ? [{ reason: "Part of Payroll cost, already in payroll", ...payroll }] : [],
  };
}
