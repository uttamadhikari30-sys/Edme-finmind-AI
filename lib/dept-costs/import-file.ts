/** Reads Finance's yearly cost sheet (one row per vendor: AOP for the year, one
 *  year-to-date actual) into department AOP and monthly actual lines. No I/O here
 *  beyond parsing the workbook. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, DEPARTMENTS, type DeptId, type Line, type Vertical } from "@/lib/dept-costs/model";

export type LoadLine = Line & { department: DeptId };
export type Loaded = {
  fy: string; upTo: number; aop: LoadLine[]; actual: { month: number; lines: LoadLine[] }[];
  departments: { department: DeptId; lines: number; aop: number; actual: number }[];
  /** Where each cost centre in the file goes, and how much of it. */
  centres: { name: string; to: string; aop: number; actual: number }[];
  leftOut: { reason: string; lines: number; aop: number; actual: number }[];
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

/** Who a cost centre named in a file belongs to; null when the app does not know it. */
export function chargeOf(centre: string, verticals: Vertical[]): Pick<Line, "allocation" | "business_unit_id"> | null {
  const key = centre.trim().toLowerCase(), named = (n: string) => verticals.find((v) => v.name.trim().toLowerCase() === n);
  const v = named(key) ?? named(key.replace(/^reinsurance- ?/, ""));
  if (v) return { allocation: "vertical", business_unit_id: v.id };
  if (key === ALLOCATED_LABEL.mid.toLowerCase() || /^mid-?office\b/.test(key)) return { allocation: "mid", business_unit_id: null };
  if (key === ALLOCATED_LABEL.common.toLowerCase() || SHARED.test(key)) return { allocation: "common", business_unit_id: null };
  return null;
}

export async function readCostSheet(buf: ArrayBuffer, verticals: Vertical[], fy: string): Promise<Loaded | { error: string }> {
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

  const all: (LoadLine & { ytd: number; centre: string; to: string })[] = [], payroll = { lines: 0, aop: 0, actual: 0 };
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

  const line = ({ ytd: _y, centre: _c, to: _t, ...l }: (typeof all)[number], amount_inr: number): LoadLine => ({ ...l, amount_inr });
  const spent = all.filter((l) => l.ytd > 0);
  const actual = Array.from({ length: upTo }, (_, i) => ({ month: i + 1, lines: spent.map((l) => {
    const each = paise(l.ytd / upTo);
    return line(l, i + 1 < upTo ? each : paise(l.ytd - each * (upTo - 1))); // the last month takes the rounding
  }) }));
  const sum = <K,>(key: (l: (typeof all)[number]) => K) => {
    const m = new Map<K, { lines: number; aop: number; actual: number; first: (typeof all)[number] }>();
    for (const l of all) { const x = m.get(key(l)) ?? { lines: 0, aop: 0, actual: 0, first: l }; x.lines++; x.aop += l.amount_inr; x.actual += l.ytd; m.set(key(l), x); }
    return [...m.values()].sort((a, b) => b.aop + b.actual - a.aop - a.actual);
  };
  return {
    fy, upTo, aop: all.filter((l) => l.amount_inr > 0).map((l) => line(l, l.amount_inr)), actual,
    departments: sum((l) => l.department).map(({ first, ...x }) => ({ department: first.department, ...x })),
    centres: sum((l) => l.centre.toLowerCase()).map(({ first, aop, actual: a }) => ({ name: first.centre, to: first.to, aop, actual: a })),
    leftOut: payroll.lines ? [{ reason: "Part of Payroll cost, already in payroll", ...payroll }] : [],
  };
}
