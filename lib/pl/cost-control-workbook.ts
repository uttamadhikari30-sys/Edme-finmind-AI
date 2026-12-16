/**
 * 3-sheet Cost Control workbook (Payroll / Travel / Admin). Each sheet shows the
 * company cost flowed to every vertical as Direct (Front Office) / Mid (Mid
 * Office) / Support (Common). Branded, no gridlines.
 */

import ExcelJS from "exceljs";
import type { CostRow } from "./cost-control";

const NAVY = "FF1C3687";
const WHITE = "FFFFFFFF";
const GREY = "FF7888AA";
const CR = 1e7;
const CUR = '#,##0.00" Cr"';

export function buildCostControlWorkbook(opts: {
  datasetLabel: string;
  companyName: string;
  cats: { label: string; note: string; rows: CostRow[] }[];
  logo?: Buffer;
}): ExcelJS.Workbook {
  const { datasetLabel, companyName, cats, logo } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();

  let logoId: number | undefined;
  if (logo) {
    try {
      logoId = wb.addImage({ buffer: logo as any, extension: "png" });
    } catch {
      /* ignore */
    }
  }

  const headers = ["VERTICAL", "DIRECT (FO)", "MID (MO)", "SUPPORT", "TOTAL COST", "% OF CO."];

  for (const cat of cats) {
    const ws = wb.addWorksheet(cat.label.slice(0, 28), { views: [{ showGridLines: false, state: "frozen", ySplit: 6 }] });
    if (logoId != null) ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });

    ws.mergeCells(1, 3, 1, 6);
    const t = ws.getCell(1, 3);
    t.value = `FINMIND AI   ·   Cost Control — ${cat.label} — ${companyName}`;
    t.font = { bold: true, size: 14, color: { argb: NAVY } };
    t.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(1).height = 26;
    ws.mergeCells(2, 3, 2, 6);
    ws.getCell(2, 3).value = `${datasetLabel}   ·   ${cat.note}   ·   figures in ₹ Cr`;
    ws.getCell(2, 3).font = { size: 10, color: { argb: GREY } };

    // header row (row 5)
    headers.forEach((h, i) => {
      const cell = ws.getCell(5, i + 1);
      cell.value = h;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
      cell.alignment = { horizontal: i === 0 ? "left" : "right", vertical: "middle" };
    });
    ws.getRow(5).height = 18;

    const company = cat.rows.find((r) => r.isTotal);
    const coTotal = company?.total ?? 0;
    const ordered = [company, ...cat.rows.filter((r) => !r.isTotal).sort((a, b) => b.total - a.total)].filter(Boolean) as CostRow[];

    ordered.forEach((r, ri) => {
      const rowNum = 6 + ri;
      const isCo = !!r.isTotal;
      const put = (col: number, val: number | string, isNum = true) => {
        const cell = ws.getCell(rowNum, col);
        cell.value = val;
        if (isNum && typeof val === "number") cell.numFmt = col === 6 ? '0.0"%"' : CUR;
        cell.alignment = { horizontal: col === 1 ? "left" : "right" };
        cell.font = { bold: isCo, color: { argb: isCo ? NAVY : "FF3A4A63" } };
        if (isCo) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3FC" } };
        cell.border = { bottom: { style: "hair", color: { argb: "FFEDF0F7" } } };
      };
      put(1, isCo ? "Edme Platform · Company" : r.name, false);
      put(2, r.direct / CR);
      put(3, r.mid / CR);
      put(4, r.support / CR);
      put(5, r.total / CR);
      put(6, coTotal > 0 ? (r.total / coTotal) * 100 : 0);
    });

    ws.getColumn(1).width = 30;
    for (let c = 2; c <= 6; c++) ws.getColumn(c).width = 14;
  }

  return wb;
}
