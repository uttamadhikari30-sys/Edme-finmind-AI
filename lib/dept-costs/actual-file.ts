/** The actual of a year as an Excel file: one line for each expense, a column for each month, April to March. It goes out to be filled
 *  in, and it is read back here. Nothing is stored. */
import ExcelJS from "exceljs";
import { readAmount } from "@/lib/amount";
import { ALLOCATED_LABEL, DEPARTMENTS, deptLabel, monthLabel, monthsLabel, uploadFrom, type DeptId, type Line, type Vertical } from "@/lib/dept-costs/model";
import { chargeOf, DEPT, paise, plain, text } from "@/lib/dept-costs/import-file";
import { amountOf, changedCells, newExpenses, STATE_LABEL, sumOf, type MonthState, type NewExpense, type Typed } from "@/lib/dept-costs/month-edit";
import { pair, sameName, type YearRow } from "@/lib/dept-costs/one-sheet";
import type { Sheets } from "@/lib/dept-costs/sheets";
import { AOP, banner, FULL, GREY, headCell, INK, NAVY, RULE } from "@/lib/dept-costs/workbook";

/** A year: how many of its months have ended, where each of them stands, and the lines of every department. */
export type ActualYear = { fy: string; over: number; state: Record<number, MonthState>; rows: Map<DeptId, YearRow[]>; verticals: Vertical[] };

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1), HEADS = ["Department", "Vendor Name", "Expenses Head", "Charged To", "Nature of Expenses"];
const ROOM = 80, LATER = "FFF3F5F9"; // empty lines for expenses that are not listed yet; the ground of a month that has not ended

type Start = { department: DeptId; /** Null for a line that is only a name from the year before. */ key: string | null; row: Pick<YearRow, "vendor_name" | "expense_head" | "allocation" | "business_unit_id" | "remarks" | "aop" | "months"> };
/** What the file starts with: the lines of the year, and for a department that has none yet the names of the year before. */
export const startLines = (book: Sheets, departments: readonly DeptId[], fy: string, before?: string): Start[] => departments.flatMap((department): Start[] => {
  const own = book.rows(department, fy);
  return own.length || !before ? own.map((row) => ({ department, key: row.key, row })) : book.rows(department, before).map((row) => ({ department, key: null, row: { ...row, aop: null, months: [] } }));
});

export function buildActualTemplate({ fy, over, state, verticals, lines, title = "Non Payroll Cost", logo }: Omit<ActualYear, "rows"> & { lines: Start[]; title?: string; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Actual", { views: [{ showGridLines: false, state: "frozen", ySplit: 5, xSplit: 2 }] }), list = wb.addWorksheet("Lists", { state: "hidden" });
  wb.creator = "FINMIND AI";
  const planned = lines.some((l) => l.row.aop), first = HEADS.length + (planned ? 2 : 1), sum = first + 12, ref = sum + 1, start = 6, end = start + lines.length + ROOM - 1;
  const letter = (c: number) => ws.getColumn(c).letter, name = new Map(verticals.map((v) => [v.id, v.name])), charges = [ALLOCATED_LABEL.common, ALLOCATED_LABEL.mid, ...verticals.map((v) => v.name)];
  [18, 36, 30, 32, 30, ...(planned ? [17] : []), ...MONTHS.map(() => 15), 17].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  banner(wb, ws, `${title} · Actual ${fy}`, "Amounts in rupees. Fill in the months that have ended and add an expense that is not listed in the blank lines. Then select Upload Actual. A frozen or closed month takes no change.", logo);
  DEPARTMENTS.forEach((d, i) => (list.getCell(i + 1, 1).value = d.label)); charges.forEach((v, i) => (list.getCell(i + 1, 2).value = v));

  const head = ws.getRow(5);
  head.height = 34;
  HEADS.forEach((h, i) => headCell(head.getCell(i + 1), h, NAVY, "left"));
  if (planned) headCell(head.getCell(first - 1), `AOP ${fy}`, AOP[0], "right");
  for (const m of MONTHS) headCell(head.getCell(first + m - 1), `${monthLabel(fy, m)}\n${m > over ? `From ${uploadFrom(fy, m)}` : STATE_LABEL[state[m]]}`, m > over ? GREY : state[m] === "open" ? NAVY : FULL[0], "right");
  headCell(head.getCell(sum), `Total ${fy}`, FULL[0], "right");
  head.getCell(ref).value = "Line Ref"; ws.getColumn(ref).hidden = true; // finds a line again even when its name is changed

  const ground = (c: number) => (planned && c === first - 1 ? AOP[1] : c === sum ? FULL[1] : c < first || c > sum ? null : c - first + 1 > over ? LATER : state[c - first + 1] === "open" ? null : FULL[1]);
  const paint = (row: ExcelJS.Row, bold: boolean) => {
    for (let c = 1; c <= sum; c++) {
      const cell = row.getCell(c), fill = ground(c);
      cell.font = { size: 11, bold: bold || c === sum, color: { argb: bold ? NAVY : INK } };
      cell.border = { bottom: { style: "hair", color: { argb: RULE } } };
      if (c > HEADS.length) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; }
      if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    }
  };
  for (let n = start; n <= end; n++) {
    const l = lines[n - start], row = ws.getRow(n), cells = MONTHS.map((m) => l?.row.months[m - 1]?.amount || null);
    if (l) row.values = [deptLabel(l.department), l.row.vendor_name, l.row.expense_head, l.row.allocation === "vertical" ? name.get(l.row.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[l.row.allocation], l.row.remarks ?? "", ...(planned ? [l.row.aop || null] : []), ...cells];
    row.getCell(sum).value = { formula: `SUM(${letter(first)}${n}:${letter(sum - 1)}${n})`, result: cells.reduce<number>((t, v) => t + (v ?? 0), 0) };
    if (l?.key) row.getCell(ref).value = l.key;
    paint(row, false);
    [[1, "A", DEPARTMENTS.length, "Department"], [4, "B", charges.length, "Charged To"]].forEach(([c, at, to, what]) => (row.getCell(c as number).dataValidation = { type: "list", allowBlank: true, formulae: [`Lists!$${at}$1:$${at}$${to}`], showErrorMessage: true, errorTitle: what as string, error: "Choose from the list." }));
  }
  // The totals stand above the headings, so that they stay in sight and follow a filter.
  const top = ws.getRow(4);
  top.getCell(1).value = "Total";
  for (let c = HEADS.length + 1; c <= sum; c++) {
    const of = (l: Start) => (planned && c === first - 1 ? l.row.aop ?? 0 : c === sum ? l.row.months.reduce((t, x) => t + (x?.amount ?? 0), 0) : l.row.months[c - first]?.amount ?? 0);
    top.getCell(c).value = { formula: `SUBTOTAL(109,${letter(c)}${start}:${letter(c)}${end})`, result: lines.reduce((t, l) => t + of(l), 0) };
  }
  paint(top, true);
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: sum } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

type FileLine = Omit<Line, "amount_inr" | "source_key"> & { department: DeptId; ref: string | null; amounts: Record<number, number> };
export type Mentioned = { department: DeptId; vendor: string; head: string; amount: number };
export type ActualRead = {
  fy: string; /** The months the file fills in. */ months: number[]; /** Frozen or closed: another figure in the file is left out. */ kept: number[]; /** Not over yet, and left out as well. */ ahead: number[];
  /** What each department of the file has recorded in these months, and what it has in the file. */ departments: { department: DeptId; lines: number; was: number[]; now: number[] }[];
  /** All that is recorded in these months once the file is saved, with the departments it does not name. */ total: number[];
  /** Departments with cost this year and none in some of these months. */ owes: { department: DeptId; months: number[] }[];
  /** Not on this year's sheets yet. */ fresh: Mentioned[]; /** Recorded, and not in the file. */ gone: Mentioned[]; /** Written differently in the file. */ renamed: { department: DeptId; vendor: string; file: string }[];
  /** For fn_dept_months_save, one department after the other. */ work: { department: DeptId; cells: object[]; added: object[] }[];
};

const NAMES = ["apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?", "jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?"].map((n) => new RegExp(`^${n}(?![a-z])(?!\\s+to\\b)`));
/** The month a heading names, and the financial year when it says one: "Apr 2027", "April", "Apr-27", or a real date. */
export function monthOf(v: unknown): { m: number; fy: string | null } | null {
  const x = plain(v), s = text(v).toLowerCase(), m = x instanceof Date ? ((x.getUTCMonth() + 9) % 12) + 1 : NAMES.findIndex((n) => n.test(s)) + 1, said = x instanceof Date ? x.getUTCFullYear() : Number(/^[a-z]+[\s\-'/.]*(?:20)?(\d{2})(?!\d)/.exec(s)?.[1] ?? NaN) + 2000;
  if (!m) return null;
  const y = said - (m > 9 ? 1 : 0);
  return { m, fy: Number.isNaN(said) ? null : `FY ${y}-${String(y + 1).slice(2)}` };
}
const amountIn = (v: unknown) => { const x = plain(v); return typeof x === "number" ? paise(x) : x === null || x === undefined ? 0 : readAmount(String(x)); };

/** The line of the year each line of the file belongs to: the one it was downloaded as, then the one of its name, then the one it was
 *  downloaded as with its vendor written differently. What is left over is a new expense. */
function match(rows: YearRow[], file: FileLine[]): (YearRow | null)[] {
  const by = new Map(rows.map((r) => [r.key, r])), taken = new Set<YearRow>(), out: (YearRow | null)[] = file.map(() => null), take = (i: number, r: YearRow) => { out[i] = r; taken.add(r); };
  const byRef = (exact: boolean) => file.forEach((l, i) => {
    const r = l.ref && !out[i] ? by.get(l.ref) : undefined;
    if (r && !taken.has(r) && l.allocation === r.allocation && l.business_unit_id === r.business_unit_id && sameName(l.expense_head, r.expense_head) && (!exact || sameName(l.vendor_name, r.vendor_name))) take(i, r);
  });
  byRef(true);
  const rest = file.flatMap((_, i) => (out[i] ? [] : [i]));
  pair(rows, rest.map((i) => file[i]), () => true, taken).forEach((r, j) => r && take(rest[j], r));
  byRef(false);
  return out;
}

/** The file as it came back. In the months it fills in, it holds all there is of each department it names: what it leaves out becomes nil. */
export async function readActual(buf: ArrayBuffer, y: ActualYear): Promise<ActualRead | { error: string }> {
  const wb = new ExcelJS.Workbook(), { fy } = y;
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  const lines: FileLine[] = [], wrong: string[] = [], others = new Set<string>();
  let found = false, dated = false;
  for (const ws of wb.worksheets) {
    let at = 0, heads: string[] = [];
    for (let r = 1; r <= Math.min(20, ws.rowCount) && !at; r++) {
      const h = Array.from({ length: Math.min(60, ws.columnCount) }, (_, i) => text(ws.getCell(r, i + 1).value).toLowerCase());
      if (h.includes("department") && h.some((x) => /^vendor( name)?$/.test(x))) { at = r; heads = h; }
    }
    if (!at) continue;
    found = true;
    const col = (...res: RegExp[]) => res.reduce((c, re) => c || heads.findIndex((h) => re.test(h)) + 1, 0);
    const dep = col(/^department$/), vendor = col(/^vendor( name)?$/), nature = col(/^nature of expenses?$/, /^remarks?$/), head = col(/^expenses? head$/, /^category of expenses?$/) || nature, charge = col(/^charged? to$/, /^vertical$/), ref = col(/^line ref$/);
    if (!head || !charge) return { error: "The file needs the columns Expenses Head and Charged To. Use Download Template." };
    const cols = heads.flatMap((_, i) => { const x = monthOf(ws.getCell(at, i + 1).value); if (x?.fy && x.fy !== fy) others.add(x.fy); return x && (!x.fy || x.fy === fy) ? [{ c: i + 1, m: x.m }] : []; });
    if (cols.length) dated = true;
    for (let n = at + 1; n <= ws.rowCount && wrong.length < 6; n++) {
      const cell = (c: number) => (c ? text(ws.getCell(n, c).value) : ""), d = cell(dep), v = cell(vendor), h = cell(head), to = cell(charge), amounts: Record<number, number> = {};
      if ([d, v].some((x) => /^(grand )?total$/i.test(x))) continue;
      for (const { c, m } of cols) {
        const a = amountIn(ws.getCell(n, c).value);
        if (a === null || a < 0 || a > 1e12) wrong.push(`Row ${n}, ${monthLabel(fy, m)}: "${cell(c)}" is not a valid amount.`); else if (a) amounts[m] = paise((amounts[m] ?? 0) + a);
      }
      // A line without any amount counts only where it is known already.
      const some = Object.keys(amounts).length > 0, department = DEPT[d.toLowerCase()], goes = to || !some ? chargeOf(to, y.verticals) : null;
      if (some && !(department && v && h && goes)) wrong.push(!department ? `Row ${n}: "${d || "blank"}" is not a department in the system.` : !v ? `Row ${n}: enter the vendor name.` : !h ? `Row ${n}: enter the expenses head.` : to ? `Row ${n}: "${to}" is not a vertical or a common cost in the system.` : `Row ${n}: choose what ${v} is charged to.`);
      else if (department && v && h && goes) lines.push({ department, vendor_name: v.slice(0, 200), expense_head: h.slice(0, 200), ...goes, remarks: (nature && nature !== head ? cell(nature).slice(0, 500) : "") || null, ref: cell(ref) || null, amounts });
    }
  }
  if (!found) return { error: "No row with the headings Department and Vendor Name was found. Use Download Template." };
  if (!dated) return { error: others.size ? `The file has the months of ${[...others].join(" and ")}, and Actual ${fy} is open. Select the year of the file, or use the template of ${fy}.` : `The file has no month of ${fy}, such as ${monthLabel(fy, 1)}. Use Download Template.` };
  if (wrong.length) return { error: `${wrong.slice(0, 5).join(" ")}${wrong.length > 5 ? " Further lines need attention as well." : ""}` };

  const inFile = (m: number, of: FileLine[] = lines) => of.reduce((t, l) => t + (l.amounts[m] ?? 0), 0), named = DEPARTMENTS.map((d) => d.id).filter((id) => lines.some((l) => l.department === id)), rowsOf = (id: DeptId) => y.rows.get(id) ?? [];
  const filled = MONTHS.filter((m) => inFile(m) > 0), ahead = filled.filter((m) => m > y.over), months = filled.filter((m) => y.state[m] === "open"), shut = filled.filter((m) => m <= y.over && y.state[m] !== "open");
  if (!months.length) return { error: ahead.length ? `${monthsLabel(fy, ahead)} ${ahead.length > 1 ? "have" : "has"} not ended yet. ${monthLabel(fy, ahead[0])} can be uploaded from ${uploadFrom(fy, ahead[0])}.` : shut.length ? `${monthsLabel(fy, shut)} ${shut.length > 1 ? "are frozen or closed and take" : "is frozen or closed and takes"} no change. Fill in a month that is open, or ask the CFO to unfreeze.` : "No amount was found under the months." };

  const out: ActualRead = { fy, months, ahead, kept: shut.filter((m) => Math.abs(inFile(m) - named.reduce((t, id) => t + sumOf(rowsOf(id), m), 0)) >= 1), departments: [], total: [], owes: [], fresh: [], gone: [], renamed: [], work: [] };
  const add = (f: (m: number) => number) => months.reduce((t, m) => t + f(m), 0);
  for (const id of named) {
    const file = lines.filter((l) => l.department === id), rows = rowsOf(id), to = match(rows, file), typed: Typed = {}, more: NewExpense[] = [], own = new Map(to.flatMap((r, i) => (r ? [[r, file[i]] as const] : [])));
    for (const r of rows) {
      const l = own.get(r), had = add((m) => amountOf(r, m));
      typed[r.key] = Object.fromEntries(months.map((m) => [m, String(l?.amounts[m] ?? 0)]));
      if (!l && had > 0) out.gone.push({ department: id, vendor: r.vendor_name, head: r.expense_head, amount: had });
      if (l && !sameName(l.vendor_name, r.vendor_name) && !sameName(l.vendor_name, r.before)) out.renamed.push({ department: id, vendor: r.vendor_name, file: l.vendor_name });
    }
    file.forEach((l, i) => {
      const mine = months.filter((m) => l.amounts[m]);
      if (to[i] || !mine.length) return;
      more.push({ id: crypto.randomUUID(), vendor_name: l.vendor_name, expense_head: l.expense_head, allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: l.remarks, months: Object.fromEntries(mine.map((m) => [m, String(l.amounts[m])])) });
      out.fresh.push({ department: id, vendor: l.vendor_name, head: l.expense_head, amount: add((m) => l.amounts[m] ?? 0) });
    });
    const cells = changedCells(rows, typed, months), added = newExpenses(more, months);
    if (cells.length > 10000 || added.length > 500) return { error: `${deptLabel(id)} has ${added.length > 500 ? `${added.length} new expenses; up to 500` : `${cells.length} changes; up to 10,000`} can be saved at once. Please divide the file.` };
    if (cells.length + added.length) out.work.push({ department: id, cells, added });
    out.departments.push({ department: id, lines: file.length, was: months.map((m) => sumOf(rows, m)), now: months.map((m) => inFile(m, file)) });
  }
  const after = (id: DeptId, m: number) => (named.includes(id) ? inFile(m, lines.filter((l) => l.department === id)) : sumOf(rowsOf(id), m));
  out.total = months.map((m) => paise(DEPARTMENTS.reduce((t, d) => t + after(d.id, m), 0)));
  out.owes = DEPARTMENTS.flatMap((d) => { const none = rowsOf(d.id).length ? months.filter((m) => !after(d.id, m)) : []; return none.length ? [{ department: d.id, months: none }] : []; });
  return out;
}
