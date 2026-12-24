/** Department cost workbook: one cost column for an AOP, one per month for actuals. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, deptLabel, type Allocation, type DeptId, type Vertical } from "@/lib/dept-costs/model";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", FIELD = "FFF4F6FC";
export type BookRow = { department: DeptId; vendor_name: string; expense_head: string; allocation: Allocation; business_unit_id: string | null; remarks: string | null; amounts: (number | null)[] };

export function buildDeptCostWorkbook(o: { title: string; note: string; columns: string[]; rows: BookRow[]; verticals: Vertical[]; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Department Costs", { views: [{ showGridLines: false, state: "frozen", ySplit: 4, xSplit: 2 }] });
  const many = o.columns.length > 1, first = 5, last = first + o.columns.length - 1;
  const heads = ["Department", "Vendor Name", "Expense Head", "Charge To", ...o.columns, ...(many ? ["Total"] : []), "Remarks"];
  heads.forEach((_, i) => (ws.getColumn(i + 1).width = i < 4 ? [22, 36, 30, 28][i] : i === heads.length - 1 ? 40 : many ? 14 : 20));
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("B1").value = o.title;
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("B1").alignment = { vertical: "middle" };
  ws.getCell("B2").value = o.note;
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };

  const money = (c: number) => c >= first && c < heads.length;
  const letter = (c: number) => ws.getColumn(c).letter;
  const head = ws.getRow(4);
  head.height = 22;
  heads.forEach((h, i) => {
    const c = head.getCell(i + 1);
    c.value = h;
    c.font = { bold: true, size: 11, color: { argb: WHITE } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", horizontal: money(i + 1) ? "right" : "left" };
  });
  const paint = (row: ExcelJS.Row, bold = false) => {
    for (let c = 1; c <= heads.length; c++) {
      const cell = row.getCell(c);
      cell.font = { size: 11, bold, color: { argb: bold ? NAVY : INK } };
      cell.border = { bottom: { style: "hair", color: { argb: "FFD5DCEB" } } };
      if (money(c)) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FIELD } }; }
    }
  };
  const name = new Map(o.verticals.map((v) => [v.id, v.name]));
  o.rows.forEach((r, i) => {
    const n = 5 + i, row = ws.getRow(n);
    row.values = [deptLabel(r.department), r.vendor_name, r.expense_head, r.allocation === "vertical" ? name.get(r.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[r.allocation], ...r.amounts];
    if (many) row.getCell(last + 1).value = { formula: `SUM(${letter(first)}${n}:${letter(last)}${n})`, result: r.amounts.reduce<number>((t, a) => t + (a ?? 0), 0) };
    row.getCell(heads.length).value = r.remarks ?? "";
    paint(row);
  });
  if (o.rows.length) {
    const n = 5 + o.rows.length, row = ws.getRow(n);
    row.getCell(1).value = "Total";
    for (let c = first; c < heads.length; c++) {
      const sum = (r: BookRow) => (c > last ? r.amounts.reduce<number>((t, a) => t + (a ?? 0), 0) : r.amounts[c - first] ?? 0);
      row.getCell(c).value = { formula: `SUM(${letter(c)}5:${letter(c)}${n - 1})`, result: o.rows.reduce((t, r) => t + sum(r), 0) };
    }
    paint(row, true);
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}
