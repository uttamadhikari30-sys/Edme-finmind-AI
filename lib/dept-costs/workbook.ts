/** Department cost workbook: the ten columns of the screen, one sheet per department, or per vertical of the Sales Team.
 *  With several of them a Summary comes first, linked to each sheet. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, DEPT_COST_TITLE, monthLabel, monthsLabel, type Vertical } from "@/lib/dept-costs/model";
import { headings, vendorBefore, type SheetRow, type YearRow } from "@/lib/dept-costs/one-sheet";
import { MARK_FILL } from "@/lib/marks";
import { labelParts } from "@/lib/scope";

export const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", RULE = "FFD5DCEB";
/** Three columns have a colour of their own, as on screen: this year's AOP in blue, this year's total in
 *  green, and next year's AOP, which a department fills, in gold. Heading first, then the cells. */
export const [AOP, FULL, PLAN] = (["aop", "act", "hi"] as const).map((k) => [MARK_FILL[k].head, MARK_FILL[k].cell]);
const tone = (c: number, firstMoney: number, plan: number) => (c === firstMoney ? AOP : c === plan - 1 ? FULL : c === plan ? PLAN : null);
const ROOM = 40; // empty lines for new vendors in a file that will be filled in
type Heads = ReturnType<typeof headings>;
type Dept = { /** On the Summary. */ label: string; /** At the top of its sheet, when that is longer. */ title?: string; rows: SheetRow[]; /** This year's lines, for the month on month sheet. */ year?: YearRow[] };

export function buildDeptCostWorkbook(o: { next: string; heads: Heads; departments: Dept[]; verticals: Vertical[]; /** What a line can be charged to, for a file to fill in. Left out: everything. */ charges?: string[]; /** What each sheet is for. */ by?: "Department" | "Vertical"; logo?: Buffer; fill?: boolean; summary?: boolean; /** Finance only: the actual by month up to `last`. */ months?: { fy: string; last: number; frozen: number[]; /** In Month Close. */ closed?: number[] } }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook(), tabs = tabNames(o.departments.map((d) => d.label));
  wb.creator = "FINMIND AI";
  if (o.summary) addSummary(wb, o, tabs);
  o.departments.forEach((d, i) => addSheet(wb, d, tabs[i], o));
  if (o.months) addMonths(wb, o, o.months);
  if (o.fill) {
    const list = wb.addWorksheet("Charge To", { state: "hidden" });
    chargesOf(o).forEach((v, i) => (list.getCell(i + 1, 1).value = v));
  }
  return wb;
}
type Opts = Parameters<typeof buildDeptCostWorkbook>[0];
const chargesOf = (o: Opts) => o.charges ?? [ALLOCATED_LABEL.common, ALLOCATED_LABEL.mid, ...o.verticals.map((v) => v.name)];

/** Names that Excel takes for its tabs: at most 31 characters, none of \ / ? * [ ] : ', each one once, and none of the file's own sheets. */
function tabNames(labels: string[]): string[] {
  const used = new Set(["summary", "month on month", "charge to", "history"]);
  return labels.map((l) => {
    const base = labelParts(l).name.replace(/[\\/?*[\]:']/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).trim() || "Sheet";
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 27).trim()} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

const values = (r: SheetRow) => { const b = r.first ? r.base : null; return [b ? b.aop : null, b ? b.ytd : null, b ? b.rest : null, b ? b.total : 0, r.amount_inr]; };
const sumOf = (rows: SheetRow[], i: number) => rows.reduce((t, r) => t + (values(r)[i] ?? 0), 0);

function addSummary(wb: ExcelJS.Workbook, o: Opts, tabs: string[]) {
  const ws = wb.addWorksheet("Summary", { views: [{ showGridLines: false, state: "frozen", ySplit: 4, xSplit: 1 }] });
  const by = o.by ?? "Department", heads = [by, o.heads.aop, o.heads.ytd, o.heads.rest, o.heads.total, o.heads.next, o.heads.up];
  heads.forEach((_, i) => (ws.getColumn(i + 1).width = i === 0 ? 28 : 23));
  banner(wb, ws, `${by === "Vertical" ? "Sales Team" : DEPT_COST_TITLE} · ${o.next} AOP`, `Select a ${by.toLowerCase()} to open its sheet. ${note(o.heads)}`, o.logo);
  headRow(ws, heads, 2, 6);
  const start = 5, end = start + o.departments.length - 1;
  o.departments.forEach(({ label, rows }, i) => {
    const n = start + i, row = ws.getRow(n), name = tabs[i], foot = 5 + rows.length;
    row.getCell(1).value = { text: label, hyperlink: `#'${name}'!A1` };
    for (let c = 2; c <= 6; c++) row.getCell(c).value = { formula: `'${name}'!${"EFGHI"[c - 2]}${foot}`, result: sumOf(rows, c - 2) };
    row.getCell(7).value = { formula: `IF(F${n}=0,"",F${n}-E${n})`, result: sumOf(rows, 4) ? sumOf(rows, 4) - sumOf(rows, 3) : "" };
    paint(row, 7, 2, 6, false);
  });
  const row = ws.getRow(end + 1), all = o.departments.flatMap((d) => d.rows);
  row.getCell(1).value = "Total";
  if (o.departments.length) {
    for (let c = 2; c <= 6; c++) row.getCell(c).value = { formula: `SUM(${"ABCDEF"[c - 1]}${start}:${"ABCDEF"[c - 1]}${end})`, result: sumOf(all, c - 2) };
    // No increase in total until every sheet with cost has next year's AOP.
    const open = o.departments.some((d) => !sumOf(d.rows, 4) && sumOf(d.rows, 3));
    row.getCell(7).value = { formula: `IF(COUNTIFS(F${start}:F${end},0,E${start}:E${end},"<>0")>0,"",F${end + 1}-E${end + 1})`, result: open ? "" : sumOf(all, 4) - sumOf(all, 3) };
  }
  paint(row, 7, 2, 6, true);
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

const note = (h: Heads) => `Amounts in rupees. ${h.rest} is the figure entered on the sheet, otherwise an estimate${h.notes.rest.includes("AOP") ? " from the AOP" : " at the average monthly actual"}.`;

export function banner(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, title: string, sub: string, logo?: Buffer) {
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("B1").value = title;
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("B1").alignment = { vertical: "middle" };
  ws.getCell("B2").value = sub;
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };
}

function headRow(ws: ExcelJS.Worksheet, heads: string[], firstMoney: number, plan: number) {
  const head = ws.getRow(4);
  head.height = 32;
  heads.forEach((h, i) => headCell(head.getCell(i + 1), h, tone(i + 1, firstMoney, plan)?.[0] ?? NAVY, i + 1 >= firstMoney && i + 1 <= plan + 1 ? "right" : "left"));
}
export function headCell(c: ExcelJS.Cell, value: string, fill: string, horizontal: "left" | "center" | "right") {
  c.value = value;
  c.font = { bold: true, size: 11, color: { argb: WHITE } };
  c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  c.alignment = { vertical: "middle", wrapText: true, horizontal };
}

function paint(row: ExcelJS.Row, cols: number, firstMoney: number, plan: number, bold: boolean) {
  for (let c = 1; c <= cols; c++) {
    const cell = row.getCell(c);
    cell.font = { size: 11, bold, color: { argb: bold || (c === 1 && firstMoney === 2) ? NAVY : INK } };
    cell.border = { bottom: { style: "hair", color: { argb: RULE } } };
    if (c >= firstMoney && c <= plan + 1) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; }
    const own = tone(c, firstMoney, plan);
    if (own) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: own[1] } };
  }
}

function addSheet(wb: ExcelJS.Workbook, { label, title = label, rows }: Dept, tab: string, o: Opts) {
  const ws = wb.addWorksheet(tab, { views: [{ showGridLines: false, state: "frozen", ySplit: 4, xSplit: 1 }] });
  // A changed vendor keeps the earlier name in a column of its own: this year's, and the one it was planned with.
  const h = o.heads, current = h.total.slice(6), earlier = (r: SheetRow) => (r.first ? r.base?.before ?? null : null);
  const more = [{ head: `Vendor in ${current}`, of: vendorBefore }, { head: `Earlier Vendor in ${current}`, of: earlier }].filter((x) => rows.some(x.of));
  const heads = ["Vendor Name", "Expenses Head", "Charged To", "Nature of Expenses", h.aop, h.ytd, h.rest, h.total, h.next, h.up, ...more.map((x) => x.head)];
  heads.forEach((_, i) => (ws.getColumn(i + 1).width = [36, 28, 28, 34, 18, 18, 18, 18, 18, 18, 32, 32][i]));
  banner(wb, ws, `${title} · Non Payroll Cost · ${o.next} AOP`, o.fill ? `Enter ${h.next} for each vendor. ${h.rest} is an estimate and can be replaced with your own figure. Names can be changed and new vendors added in the blank lines. Then select Upload Excel.` : note(h), o.logo);
  if (o.summary) { ws.getCell("A2").value = { text: "Back to Summary", hyperlink: "#'Summary'!A1" }; ws.getCell("A2").font = { size: 10, underline: true, color: { argb: NAVY } }; }
  headRow(ws, heads, 5, 9);
  const name = new Map(o.verticals.map((v) => [v.id, v.name])), ref = heads.length + 1, foot = 5 + rows.length + (o.fill ? ROOM : 0);
  for (let n = 5; n < foot; n++) {
    const r = rows[n - 5], row = ws.getRow(n);
    if (r) {
      const v = values(r);
      row.values = [r.vendor_name, r.expense_head, r.allocation === "vertical" ? name.get(r.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[r.allocation], r.remarks ?? "", v[0], v[1], v[2], null, v[4], null, ...more.map((x) => x.of(r) ?? "")];
      if (r.source_key) row.getCell(ref).value = r.source_key;
    }
    row.getCell(8).value = { formula: `F${n}+G${n}`, result: r ? values(r)[3] ?? 0 : 0 };
    row.getCell(10).value = { formula: `IF(I${n}="","",I${n}-H${n})`, result: r && r.amount_inr !== null ? r.amount_inr - (values(r)[3] ?? 0) : "" };
    paint(row, heads.length, 5, 9, false);
    if (o.fill) row.getCell(3).dataValidation = { type: "list", allowBlank: true, formulae: [`'Charge To'!$A$1:$A$${chargesOf(o).length}`], showErrorMessage: true, errorTitle: "Charged To", error: "Choose from the list." };
  }
  // Matches a line to this year's even when its name is changed. In every file: Finance may edit a sheet under review by Excel too.
  ws.getRow(4).getCell(ref).value = "Line Ref"; ws.getColumn(ref).hidden = true;
  const row = ws.getRow(foot);
  row.getCell(1).value = "Total";
  for (let c = 5; c <= 9; c++) row.getCell(c).value = foot > 5 ? { formula: `SUM(${"ABCDEFGHI"[c - 1]}5:${"ABCDEFGHI"[c - 1]}${foot - 1})`, result: sumOf(rows, c - 5) } : 0;
  const any = rows.some((r) => r.amount_inr !== null);
  row.getCell(10).value = { formula: `IF(COUNT(I5:I${Math.max(5, foot - 1)})=0,"",I${foot}-H${foot})`, result: any ? sumOf(rows, 4) - sumOf(rows, 3) : "" };
  paint(row, heads.length, 5, 9, true);
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

/** Every line by month, with the month's state under its name: a frozen month is in the P&L. */
function addMonths(wb: ExcelJS.Workbook, o: Opts, { fy, last, frozen, closed = [] }: NonNullable<Opts["months"]>) {
  const ws = wb.addWorksheet("Month on Month", { views: [{ showGridLines: false, state: "frozen", ySplit: 4, xSplit: 2 }] });
  const months = Array.from({ length: last }, (_, i) => i + 1), first = 6, end = first + last, letter = (c: number) => ws.getColumn(c).letter;
  const heads = [o.by ?? "Department", "Vendor Name", "Expenses Head", "Charged To", "Nature of Expenses", ...months.map((m) => `${monthLabel(fy, m)}\n${frozen.includes(m) ? "Frozen" : closed.includes(m) ? "Closed" : "Open"}`), monthsLabel(fy, months)];
  heads.forEach((_, i) => (ws.getColumn(i + 1).width = [22, 36, 28, 28, 34][i] ?? 15));
  banner(wb, ws, `${DEPT_COST_TITLE} · Month on Month ${fy}`, "Amounts in rupees. A frozen month is included in the P&L of the verticals.", o.logo);
  headRow(ws, heads, first, end);
  const name = new Map(o.verticals.map((v) => [v.id, v.name])), lines = o.departments.flatMap((d) => (d.year ?? []).filter((r) => r.months.some((c) => c?.amount)).map((r) => ({ d: d.label, r })));
  const line = (row: ExcelJS.Row, n: number, bold: boolean) => {
    row.getCell(end).value = { formula: `SUM(${letter(first)}${n}:${letter(end - 1)}${n})`, result: months.reduce((t, m) => t + (Number((row.getCell(first + m - 1).value as any)?.result ?? row.getCell(first + m - 1).value) || 0), 0) };
    for (let c = 1; c <= end; c++) {
      const cell = row.getCell(c);
      cell.font = { size: 11, bold, color: { argb: bold ? NAVY : INK } };
      cell.border = { bottom: { style: "hair", color: { argb: RULE } } };
      if (c >= first) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; }
      if (c === end) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FULL[1] } };
    }
  };
  lines.forEach(({ d, r }, i) => {
    const row = ws.getRow(5 + i);
    row.values = [d, r.vendor_name, r.expense_head, r.allocation === "vertical" ? name.get(r.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[r.allocation], r.remarks ?? "", ...months.map((m) => r.months[m - 1]?.amount ?? 0)];
    line(row, 5 + i, false);
  });
  const foot = 5 + lines.length, row = ws.getRow(foot);
  row.getCell(1).value = "Total";
  for (const m of months) { const c = letter(first + m - 1); row.getCell(first + m - 1).value = lines.length ? { formula: `SUM(${c}5:${c}${foot - 1})`, result: lines.reduce((t, x) => t + (x.r.months[m - 1]?.amount ?? 0), 0) } : 0; }
  line(row, foot, true);
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}
