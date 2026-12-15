/**
 * Builds a multi-sheet, branded Excel (.xlsx) workbook for the P&L Head
 * statement using ExcelJS (server-side):
 *   • Sheet 1 "Platform (interactive)" — an in-Excel dropdown to pick the
 *     company/vertical; every figure updates via INDEX/MATCH.
 *   • One static sheet per vertical.
 *   • A hidden "_data" sheet holding each scope's values that the dropdown reads.
 *
 * Values are written in ₹ Cr (currency), % (pct rows) or pp (variance on pct
 * rows) as real numbers, so the book stays analysable in Excel.
 */

import ExcelJS from "exceljs";
import { HEAD_ROWS } from "./head-structure";

export type WbColumn = { key: string; label: string };
export type CellKindGrid = Record<string, ("currency" | "pct" | "pp" | "blank")[]>; // [colKey][rowIdx]
export type ScopeData = { name: string; values: Record<string, (number | null)[]> }; // [colKey] -> per-row display numbers

const NAVY = "FF1C3687";
const WHITE = "FFFFFFFF";
const GREY = "FF7888AA";
const INK = "FF11192D";

function numToCol(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function fmtFor(kind: "currency" | "pct" | "pp" | "blank"): string {
  if (kind === "pct") return '0.0"%"';
  if (kind === "pp") return '+0.0" pp";-0.0" pp"';
  if (kind === "currency") return '#,##0.00" Cr"';
  return "@";
}

type Tone = { fill?: string; font: string; bold?: boolean; italic?: boolean };
function toneFor(rowCode: string, kind: string, strong?: boolean): Tone {
  if (kind === "margin") return rowCode.startsWith("EBITDA") ? { fill: "FFE6F4EF", font: "FF00875A", bold: true } : { fill: "FFEEF1FB", font: NAVY, bold: true };
  if (kind === "subtotal") return { fill: "FFF4F6FC", font: NAVY, bold: true };
  if (kind === "group") return { font: INK, bold: true };
  if (kind === "pct") return { font: GREY, italic: true };
  if (kind === "memo") return { font: GREY };
  return { font: "FF3A4A63" };
}

function styleHeaderRow(ws: ExcelJS.Worksheet, rowNum: number, nCols: number) {
  const row = ws.getRow(rowNum);
  for (let c = 1; c <= nCols; c++) {
    const cell = row.getCell(c);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
    cell.alignment = { horizontal: c === 1 ? "left" : "right", vertical: "middle" };
  }
  row.height = 20;
}

/** Writes the label + data cells for one row into a worksheet, as static values. */
function writeRow(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  rowIdx: number,
  columns: WbColumn[],
  kinds: CellKindGrid,
  values: Record<string, (number | null)[]>
) {
  const hr = HEAD_ROWS[rowIdx];
  const row = ws.getRow(rowNum);
  const tone = toneFor(hr.code, hr.kind, hr.strong);

  if (hr.kind === "section") {
    for (let c = 1; c <= columns.length + 1; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE9ECF6" } };
      if (c === 1) cell.font = { bold: true, color: { argb: NAVY }, size: 9 };
    }
    row.getCell(1).value = hr.label;
    return;
  }

  const indent = hr.level === 2 ? "      " : hr.level === 1 ? "   " : "";
  const lab = row.getCell(1);
  lab.value = indent + hr.label;
  lab.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
  if (tone.fill) lab.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };
  lab.alignment = { horizontal: "left" };

  columns.forEach((col, k) => {
    const cell = row.getCell(k + 2);
    const kind = kinds[col.key][rowIdx];
    const v = values[col.key][rowIdx];
    if (v == null || kind === "blank") {
      cell.value = "—";
      cell.alignment = { horizontal: "right" };
      cell.font = { color: { argb: "FFA7B0C4" } };
    } else {
      cell.value = v;
      cell.numFmt = fmtFor(kind);
      cell.alignment = { horizontal: "right" };
      cell.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
    }
    if (tone.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };
  });
}

function titleBlock(ws: ExcelJS.Worksheet, title: string, subtitle: string, nCols: number) {
  ws.mergeCells(1, 1, 1, nCols + 1);
  const t = ws.getCell(1, 1);
  t.value = `FINMIND AI  ·  ${title}`;
  t.font = { bold: true, size: 15, color: { argb: NAVY } };
  ws.getRow(1).height = 22;
  ws.mergeCells(2, 1, 2, nCols + 1);
  const s = ws.getCell(2, 1);
  s.value = `${subtitle}  ·  figures in ₹ Cr`;
  s.font = { size: 10, color: { argb: GREY } };
}

export function buildHeadWorkbook(opts: {
  title: string;
  subtitle: string;
  columns: WbColumn[];
  kinds: CellKindGrid;
  scopes: ScopeData[]; // index 0 = Platform/consolidated
}): ExcelJS.Workbook {
  const { title, subtitle, columns, kinds, scopes } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();

  const R = HEAD_ROWS.length;
  const S = scopes.length;

  // ---- hidden _data sheet: side-by-side block per display column ----
  const data = wb.addWorksheet("_data", { state: "veryHidden" });
  // Col A = head labels (rows 2..R+1). Block k occupies cols [2+k*S .. 1+k*S+S], row 1 = scope names.
  HEAD_ROWS.forEach((hr, i) => (data.getCell(i + 2, 1).value = hr.label));
  columns.forEach((col, k) => {
    const startCol = 2 + k * S;
    scopes.forEach((sc, si) => {
      data.getCell(1, startCol + si).value = sc.name;
      for (let i = 0; i < R; i++) {
        const v = sc.values[col.key][i];
        const kind = kinds[col.key][i];
        const cell = data.getCell(i + 2, startCol + si);
        if (v != null && kind !== "blank") {
          cell.value = v;
          cell.numFmt = fmtFor(kind);
        }
      }
    });
  });

  // ---- Sheet 1: interactive (dropdown) ----
  const summary = wb.addWorksheet("Platform (pick vertical)", { views: [{ state: "frozen", ySplit: 5 }] });
  titleBlock(summary, title, subtitle, columns.length);
  // Dropdown row
  summary.getCell(4, 1).value = "VIEW:";
  summary.getCell(4, 1).font = { bold: true, color: { argb: NAVY }, size: 10 };
  const ddRef = "B4";
  const dd = summary.getCell(4, 2);
  dd.value = scopes[0].name;
  dd.font = { bold: true, color: { argb: WHITE } };
  dd.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFED1B2F" } };
  dd.alignment = { horizontal: "center" };
  summary.mergeCells(4, 2, 4, Math.min(columns.length + 1, 4));
  // Dropdown list source: a hidden helper column on THIS sheet (same-sheet
  // validation is the most broadly compatible — avoids any Excel repair prompt).
  const helperCol = columns.length + 4;
  const helperLetter = numToCol(helperCol);
  scopes.forEach((sc, si) => (summary.getCell(1 + si, helperCol).value = sc.name));
  summary.getColumn(helperCol).hidden = true;
  dd.dataValidation = {
    type: "list",
    allowBlank: false,
    formulae: [`=$${helperLetter}$1:$${helperLetter}$${S}`],
    showErrorMessage: true,
  };

  // Header + formula rows
  const headerRowNum = 5;
  summary.getCell(headerRowNum, 1).value = "P&L HEAD";
  columns.forEach((col, k) => (summary.getCell(headerRowNum, k + 2).value = col.label.toUpperCase()));
  styleHeaderRow(summary, headerRowNum, columns.length + 1);

  HEAD_ROWS.forEach((hr, i) => {
    const rowNum = headerRowNum + 1 + i;
    const tone = toneFor(hr.code, hr.kind, hr.strong);
    if (hr.kind === "section") {
      for (let c = 1; c <= columns.length + 1; c++) {
        const cell = summary.getCell(rowNum, c);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE9ECF6" } };
        if (c === 1) cell.font = { bold: true, color: { argb: NAVY }, size: 9 };
      }
      summary.getCell(rowNum, 1).value = hr.label;
      return;
    }
    const indent = hr.level === 2 ? "      " : hr.level === 1 ? "   " : "";
    const lab = summary.getCell(rowNum, 1);
    lab.value = indent + hr.label;
    lab.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
    if (tone.fill) lab.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };

    columns.forEach((col, k) => {
      const cell = summary.getCell(rowNum, k + 2);
      const kind = kinds[col.key][i];
      const startCol = 2 + k * S;
      const sc = numToCol(startCol);
      const ec = numToCol(startCol + S - 1);
      const cached = scopes[0].values[col.key][i];
      if (cached == null || kind === "blank") {
        cell.value = "—";
        cell.alignment = { horizontal: "right" };
        cell.font = { color: { argb: "FFA7B0C4" } };
      } else {
        cell.value = {
          formula: `INDEX(_data!$${sc}$2:$${ec}$${R + 1}, ${i + 1}, MATCH($${ddRef}, _data!$${sc}$1:$${ec}$1, 0))`,
          result: cached,
        } as ExcelJS.CellFormulaValue;
        cell.numFmt = fmtFor(kind);
        cell.alignment = { horizontal: "right" };
        cell.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
      }
      if (tone.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };
    });
  });
  summary.getColumn(1).width = 34;
  for (let c = 2; c <= columns.length + 1; c++) summary.getColumn(c).width = 15;

  // ---- static per-scope sheets (Platform first, then verticals) ----
  scopes.forEach((sc) => {
    const safeName = sc.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
    const ws = wb.addWorksheet(safeName, { views: [{ state: "frozen", ySplit: 4 }] });
    titleBlock(ws, `${title} — ${sc.name}`, subtitle, columns.length);
    const hrow = 4;
    ws.getCell(hrow, 1).value = "P&L HEAD";
    columns.forEach((col, k) => (ws.getCell(hrow, k + 2).value = col.label.toUpperCase()));
    styleHeaderRow(ws, hrow, columns.length + 1);
    HEAD_ROWS.forEach((_, i) => writeRow(ws, hrow + 1 + i, i, columns, kinds, sc.values));
    ws.getColumn(1).width = 34;
    for (let c = 2; c <= columns.length + 1; c++) ws.getColumn(c).width = 15;
  });

  return wb;
}
