/** Department cost workbook: one cost column for an AOP, one per month for actuals. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, deptLabel, type Allocation, type DeptId, type Vertical } from "@/lib/dept-costs/model";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", FIELD = "FFF4F6FC";
export type BookRow = { department: DeptId; vendor_name: string; expense_head: string; allocation: Allocation; business_unit_id: string | null; remarks: string | null; amounts: (number | null)[]; was?: number | null; source_key?: string | null };
const ROOM = 40; // empty lines for new vendors in a file that will be filled in

export function buildDeptCostWorkbook(o: { title: string; note: string; columns: string[]; rows: BookRow[]; verticals: Vertical[]; logo?: Buffer; reference?: string; fill?: DeptId | null }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Department Costs", { views: [{ showGridLines: false, state: "frozen", ySplit: 4, xSplit: 2 }] });
  const many = o.columns.length > 1, first = o.reference ? 6 : 5, last = first + o.columns.length - 1;
  const heads = ["Department", "Vendor Name", "Expense Head", "Charge To", ...(o.reference ? [o.reference] : []), ...o.columns, ...(many ? ["Total"] : []), "Nature of Expenses"];
  const nature = heads.length;
  heads.forEach((_, i) => (ws.getColumn(i + 1).width = i < 4 ? [22, 36, 30, 28][i] : i === nature - 1 ? 40 : many ? 14 : 20));
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("B1").value = o.title;
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("B1").alignment = { vertical: "middle" };
  ws.getCell("B2").value = o.note;
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };

  const money = (c: number) => c >= 5 && c < nature;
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
      if (money(c)) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; if (c >= first) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FIELD } }; }
    }
  };
  const name = new Map(o.verticals.map((v) => [v.id, v.name]));
  const total = 5 + o.rows.length + (o.fill ? ROOM : 0);
  for (let n = 5; n < total; n++) {
    const r = o.rows[n - 5], row = ws.getRow(n);
    if (r) {
      row.values = [deptLabel(r.department), r.vendor_name, r.expense_head, r.allocation === "vertical" ? name.get(r.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[r.allocation], ...(o.reference ? [r.was ?? null] : []), ...r.amounts];
      row.getCell(nature).value = r.remarks ?? "";
      if (o.fill && r.source_key) row.getCell(nature + 1).value = r.source_key;
    } else row.getCell(1).value = deptLabel(o.fill!);
    if (many) row.getCell(last + 1).value = { formula: `SUM(${letter(first)}${n}:${letter(last)}${n})`, result: r ? r.amounts.reduce<number>((t, a) => t + (a ?? 0), 0) : 0 };
    paint(row);
    if (o.fill) row.getCell(4).dataValidation = { type: "list", allowBlank: true, formulae: [`'Charge To'!$A$1:$A$${o.verticals.length + 2}`], showErrorMessage: true, errorTitle: "Charge To", error: "Choose from the list." };
  }
  if (o.fill) {
    // Lets a line be matched to this year's even when its name is changed.
    ws.getRow(4).getCell(nature + 1).value = "Line Ref";
    ws.getColumn(nature + 1).hidden = true;
    const list = wb.addWorksheet("Charge To", { state: "hidden" });
    [ALLOCATED_LABEL.common, ALLOCATED_LABEL.mid, ...o.verticals.map((v) => v.name)].forEach((v, i) => (list.getCell(i + 1, 1).value = v));
  }
  if (total > 5) {
    const row = ws.getRow(total);
    row.getCell(1).value = "Total";
    for (let c = 5; c < nature; c++) {
      const sum = (r: BookRow) => (c < first ? r.was ?? 0 : c > last ? r.amounts.reduce<number>((t, a) => t + (a ?? 0), 0) : r.amounts[c - first] ?? 0);
      row.getCell(c).value = { formula: `SUM(${letter(c)}5:${letter(c)}${total - 1})`, result: o.rows.reduce((t, r) => t + sum(r), 0) };
    }
    paint(row, true);
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}
