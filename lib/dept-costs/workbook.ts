/** Department cost workbook. The download and the upload share one layout, so a
 *  downloaded file can be edited in Excel and sent straight back. */
import ExcelJS from "exceljs";
import { ALLOCATED_LABEL, DEPARTMENTS, EXPENSE_HEADS, deptLabel, type StoredLine, type Vertical } from "@/lib/dept-costs/model";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", FIELD = "FFF4F6FC";
export const HEADERS = ["Department", "Vendor Name", "Expense Head", "Cost (₹)", "Charge To", "Remarks"] as const;
const ALLOCATED = [ALLOCATED_LABEL.common, ALLOCATED_LABEL.mid];
const HEAD_ROW = 4;

export function buildDeptCostWorkbook(o: { title: string; fy: string; lines: StoredLine[]; verticals: Vertical[]; logo?: Buffer; blankRows?: number }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Department Costs", { views: [{ showGridLines: false, state: "frozen", ySplit: HEAD_ROW }] });
  const lists = wb.addWorksheet("_lists", { state: "veryHidden" });
  DEPARTMENTS.forEach((d, i) => (lists.getCell(i + 1, 1).value = d.label));
  EXPENSE_HEADS.forEach((h, i) => (lists.getCell(i + 1, 2).value = h));
  [...ALLOCATED, ...o.verticals.map((v) => v.name)].forEach((v, i) => (lists.getCell(i + 1, 3).value = v));

  [20, 38, 32, 20, 28, 40].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.mergeCells("B1:F1");
  ws.getCell("B1").value = `${o.title}   ·   ${o.fy}`;
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("B1").alignment = { vertical: "middle" };
  ws.mergeCells("B2:F2");
  ws.getCell("B2").value = "One line per vendor. Cost is the full-year amount in rupees. Charge To: the vertical it belongs to, or Common Cost for Support or Mid Office.";
  ws.getCell("B2").font = { size: 10, color: { argb: GREY } };

  const head = ws.getRow(HEAD_ROW);
  head.height = 22;
  HEADERS.forEach((h, i) => {
    const c = head.getCell(i + 1);
    c.value = h;
    c.font = { bold: true, size: 11, color: { argb: WHITE } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", horizontal: i === 3 ? "right" : "left" };
  });

  const name = new Map(o.verticals.map((v) => [v.id, v.name]));
  const count = o.lines.length + (o.blankRows ?? 0);
  for (let i = 0; i < count; i++) {
    const l = o.lines[i];
    const row = ws.getRow(HEAD_ROW + 1 + i);
    if (l) row.values = [deptLabel(l.department), l.vendor_name, l.expense_head, l.amount_inr, l.allocation === "vertical" ? name.get(l.business_unit_id ?? "") ?? "" : ALLOCATED_LABEL[l.allocation], l.remarks ?? ""];
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { size: 11, color: { argb: INK } };
      cell.border = { bottom: { style: "hair", color: { argb: "FFD5DCEB" } } };
      if (c === 4) { cell.numFmt = "#,##0"; cell.alignment = { horizontal: "right" }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FIELD } }; }
    }
    const n = row.number;
    ws.getCell(n, 1).dataValidation = { type: "list", allowBlank: true, formulae: [`_lists!$A$1:$A$${DEPARTMENTS.length}`], showErrorMessage: true, error: "Pick a department from the list." };
    ws.getCell(n, 3).dataValidation = { type: "list", allowBlank: true, formulae: [`_lists!$B$1:$B$${EXPENSE_HEADS.length}`], showErrorMessage: false };
    ws.getCell(n, 5).dataValidation = { type: "list", allowBlank: true, formulae: [`_lists!$C$1:$C$${o.verticals.length + ALLOCATED.length}`], showErrorMessage: true, error: "Pick a common cost or a vertical from the list." };
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

const plain = (v: any): any => (v && typeof v === "object" ? ("result" in v ? v.result : "richText" in v ? v.richText.map((t: any) => t.text).join("") : v.text ?? null) : v);
const text = (v: any) => String(plain(v) ?? "").trim();

/** Lines from an uploaded workbook, or a message naming the row to fix. */
export async function readDeptCostWorkbook(buf: ArrayBuffer, verticals: Vertical[]): Promise<{ lines: Omit<StoredLine, "fiscal_year">[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  const ws = wb.getWorksheet("Department Costs") ?? wb.worksheets[0];
  if (!ws) return { error: "The workbook has no sheets." };
  let header = 0;
  ws.eachRow((row, n) => { if (!header && text(row.getCell(1).value).toLowerCase() === "department") header = n; });
  if (!header || HEADERS.slice(0, 5).some((h, i) => text(ws.getCell(header, i + 1).value).toLowerCase() !== h.toLowerCase())) return { error: "Column headings do not match. Download the template and copy your numbers in." };

  const dept = new Map<string, StoredLine["department"]>([...DEPARTMENTS.map((d) => [d.label.toLowerCase(), d.id] as const), ["legal", "legal"]]); // "Legal" is the old name
  const vert = new Map(verticals.map((v) => [v.name.trim().toLowerCase(), v.id]));
  const lines: Omit<StoredLine, "fiscal_year">[] = [];
  for (let n = header + 1; n <= ws.rowCount; n++) {
    const [d, vendor, head, cost, to, remarks] = [1, 2, 3, 4, 5, 6].map((c) => text(ws.getCell(n, c).value));
    if (!d && !vendor && !head && !cost) continue;
    const department = dept.get(d.toLowerCase().replace(/\s+department$/, ""));
    if (!department) return { error: `Row ${n}: "${d || "blank"}" is not a department in the list.` };
    if (!vendor) return { error: `Row ${n}: vendor name is missing.` };
    if (!head) return { error: `Row ${n}: expense head is missing.` };
    const amount = Number(cost.replace(/[,₹\s]/g, ""));
    if (!cost || !Number.isFinite(amount) || amount < 0) return { error: `Row ${n}: cost "${cost || "blank"}" is not a valid amount.` };
    const mid = /^(common( cost)?\W+)?mid[ -]?office$/i.test(to);
    const common = !to || /^common( cost)?$|^(common( cost)?\W+)?support$/i.test(to);
    const bu = common || mid ? null : vert.get(to.toLowerCase()) ?? null;
    if (!common && !mid && !bu) return { error: `Row ${n}: "${to}" is not a vertical in the list.` };
    lines.push({ department, vendor_name: vendor.slice(0, 200), expense_head: head.slice(0, 200), amount_inr: Math.round(amount * 100) / 100, allocation: mid ? "mid" : common ? "common" : "vertical", business_unit_id: bu, remarks: remarks.slice(0, 500) || null });
  }
  return lines.length ? { lines } : { error: "No cost lines were found under the headings." };
}
