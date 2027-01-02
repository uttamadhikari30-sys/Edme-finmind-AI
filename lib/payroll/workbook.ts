/** Payroll workbook: the page in two sheets, to fill in and upload again. The actual is entered by month; the year's sheet adds it up. */
import ExcelJS from "exceljs";
import { monthLabel, sheetKey, uploadFrom } from "@/lib/dept-costs/model";
import { headings } from "@/lib/dept-costs/one-sheet";
import { AOP, banner, FULL, GREY, headCell, INK, NAVY, PLAN, RULE } from "@/lib/dept-costs/workbook";
import { ctc, figures, PARTS, restKey, type Figures, type Part, type PayrollYear } from "./model";

export const YEAR_TAB = "Full Year", MONTH_TAB = "Month on Month", ACTUAL_TAB = "Actual";
const START = 6, letter = (c: number): string => (c > 26 ? letter(Math.floor((c - 1) / 26)) : "") + String.fromCharCode(65 + ((c - 1) % 26));

type Block = { head: string; note?: string; tone?: string[]; /** Fixed pay, variable pay. */ value: (id: string, p: Part) => number | null; /** In place of an amount: the cells of the month sheet that add up to it. */ sum?: (row: number, p: Part) => string };

export function buildPayrollWorkbook(d: PayrollYear, logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook(), f = figures(d), h = headings(d.fy, d.next, d.last), left = 12 - d.last;
  wb.creator = "FINMIND AI";
  const months = Array.from({ length: d.ended }, (_, i) => i + 1);
  const year: Block[] = [
    { head: h.aop, tone: AOP, value: (id, p) => shown(f.of.aop(id)[p]) },
    { head: h.ytd, note: `From ${MONTH_TAB}`, value: (id, p) => f.of.ytd(id)[p], sum: (n, p) => (months.length ? months.map((m) => `'${MONTH_TAB}'!${letter(at(m, p))}${n}`).join("+") : "0") },
    ...(left ? [{ head: h.rest, note: f.entered(restKey(d.fy)) ? "As entered" : "Estimate. Leave blank to keep it.", value: (id: string, p: Part) => (f.entered(restKey(d.fy)) ? shown(f.of.rest(id)[p]) : null) }] : []),
    { head: h.next, tone: PLAN, note: "New joiners are entered in AOP Builder", value: (id, p) => (f.planned ? shown(f.of.next(id)[p]) : null) },
  ];
  const sub = "Amounts in rupees. Fill in Fixed Pay and Variable Pay; Total CTC is calculated. Then select Upload Excel.";
  sheet(wb, d, YEAR_TAB, `Payroll Cost · ${d.fy}`, sub, year, logo);
  if (months.length) sheet(wb, d, MONTH_TAB, `Payroll Cost · Month on Month ${d.fy}`, `${sub} A frozen or closed month takes no change.`, months.map((m) => month(d, f, m)), logo);
  return wb;
}

const LATER = [GREY, "FFF3F5F9"], shown = (v: number) => (v ? v : null), at = (m: number, p: Part) => 3 + (m - 1) * 3 + (p === "variable" ? 1 : 0); // the column of a month
/** A month that has ended, with its state. */
function month(d: PayrollYear, f: Figures, m: number): Block {
  const key = sheetKey(d.fy, m), state = d.closed.includes(m) ? "Closed" : d.entries[key]?.frozen ? "Frozen" : d.entries[key] ? "Open" : ctc(f.sum("ytd")) && m <= d.last ? "Open, from the ledger" : "Open";
  return { head: monthLabel(d.fy, m), note: state, tone: state === "Frozen" || state === "Closed" ? FULL : undefined, value: (id, p) => shown(f.month(m, id)[p]) };
}
/** The actual alone: the twelve months of a year, to fill in and upload. `fy` is the year of the data, or the one after it, which has only
 *  its rows so far. */
export function buildPayrollTemplate(d: PayrollYear, fy: string, logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook(), f = figures(d), ended = fy === d.fy ? d.ended : 0, all = Array.from({ length: 12 }, (_, i) => i + 1);
  wb.creator = "FINMIND AI";
  sheet(wb, d, ACTUAL_TAB, `Payroll Cost · Actual ${fy}`, "Amounts in rupees. Fill in Fixed Pay and Variable Pay of the months that have ended; Total CTC is calculated. Then select Upload Actual. A frozen or closed month takes no change.", [
    ...all.map((m): Block => (m <= ended ? month(d, f, m) : { head: monthLabel(fy, m), note: `From ${uploadFrom(fy, m)}`, tone: LATER, value: () => null })),
    { head: `Total ${fy}`, note: "Calculated", tone: FULL, value: (id, p) => all.reduce((t, m) => t + (m <= ended ? f.month(m, id)[p] : 0), 0), sum: (n, p) => all.map((m) => `${letter(at(m, p))}${n}`).join("+") },
  ], logo);
  return wb;
}

/** Code, name, and for every block fixed pay, variable pay and their total. */
function sheet(wb: ExcelJS.Workbook, d: PayrollYear, tab: string, title: string, sub: string, blocks: Block[], logo?: Buffer) {
  const ws = wb.addWorksheet(tab, { views: [{ showGridLines: false, state: "frozen", ySplit: START - 1, xSplit: 2 }] }), end = START + d.rows.length, cols = 2 + blocks.length * 3;
  [14, 44].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  banner(wb, ws, title, sub, logo);
  ["Code", "Charged To"].forEach((x, i) => { headCell(ws.getCell(4, i + 1), x, NAVY, "left"); headCell(ws.getCell(5, i + 1), "", NAVY, "left"); });
  ws.getRow(4).height = 32; ws.getRow(5).height = 20;
  blocks.forEach((b, i) => {
    const c = 3 + i * 3, fill = b.tone?.[0] ?? NAVY;
    headCell(ws.getCell(4, c), b.note ? `${b.head}\n${b.note}` : b.head, fill, "center"); ws.mergeCells(4, c, 4, c + 2);
    [...PARTS.map((p) => p.label), "Total CTC"].forEach((x, j) => { headCell(ws.getCell(5, c + j), x, fill, "right"); ws.getColumn(c + j).width = 17; });
  });
  for (let n = START; n <= end; n++) {
    const r = d.rows[n - START], row = ws.getRow(n), last = n === end;
    row.getCell(1).value = last ? "" : r.code; row.getCell(2).value = last ? "Total" : r.name;
    blocks.forEach((b, i) => {
      const c = 3 + i * 3, v = (p: Part) => (last ? d.rows.reduce((t, x) => t + (b.value(x.id, p) ?? 0), 0) : b.value(r.id, p));
      PARTS.forEach((p, j) => { row.getCell(c + j).value = last ? { formula: `SUM(${letter(c + j)}${START}:${letter(c + j)}${end - 1})`, result: v(p.id) ?? 0 } : b.sum ? { formula: b.sum(n, p.id), result: v(p.id) ?? 0 } : v(p.id); });
      row.getCell(c + 2).value = { formula: `${letter(c)}${n}+${letter(c + 1)}${n}`, result: (v("fixed") ?? 0) + (v("variable") ?? 0) };
    });
    for (let c = 1; c <= cols; c++) {
      const cell = row.getCell(c), b = blocks[Math.floor((c - 3) / 3)], total = c > 2 && (c - 3) % 3 === 2;
      cell.font = { size: 11, bold: last || total, color: { argb: last ? NAVY : c === 1 ? GREY : INK } };
      cell.border = { bottom: { style: "hair", color: { argb: RULE } } };
      if (c > 2) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; }
      if (c > 2 && b.tone) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: b.tone[1] } };
    }
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}
