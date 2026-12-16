/**
 * Branded multi-sheet Excel (.xlsx) for the P&L Head statement (ExcelJS).
 *   • Sheet 1 "Edme Platform" — Company + Vertical dropdowns at the top; every
 *     figure recalculates via INDEX/MATCH against a hidden _data sheet.
 *   • One static sheet per vertical.
 *   • MIS sheets place FTM and YTD side by side; AOP sheets a single block.
 *   • Edme logo, no gridlines, Edme-blue formatting on every sheet.
 */

import ExcelJS from "exceljs";
import { HEAD_ROWS } from "./head-structure";

export type WbColumn = { key: string; label: string };
export type WbBlock = { key: string; label: string; columns: WbColumn[] };
export type BlockKinds = Record<string, Record<string, ("currency" | "pct" | "pp" | "blank")[]>>;
export type WbScope = { name: string; data: Record<string, Record<string, (number | null)[]>> };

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
function fmtFor(kind: string): string {
  if (kind === "pct") return '0.0"%"';
  if (kind === "pp") return '+0.0" pp";-0.0" pp"';
  if (kind === "currency") return '#,##0.00" Cr"';
  return "@";
}
const GOLD = "FFB07A1E";
const HAIR = "FFEDF0F7"; // hairline row separator
type Tone = { fill?: string; font: string; bold?: boolean; italic?: boolean };
function toneFor(code: string, kind: string): Tone {
  if (code === "PREMIUM") return { fill: "FFEFF3FC", font: NAVY, bold: true }; // top-line volume — prominent
  if (code === "YIELD") return { fill: "FFFBF4E6", font: GOLD, bold: true }; // key ratio — gold accent
  if (kind === "margin") return code.startsWith("EBITDA") ? { fill: "FFE6F4EF", font: "FF00875A", bold: true } : { fill: "FFEEF1FB", font: NAVY, bold: true };
  if (kind === "subtotal") return { fill: "FFF4F6FC", font: NAVY, bold: true };
  if (kind === "group") return { font: INK, bold: true };
  if (kind === "pct") return { font: "FF5A6B88", italic: true };
  if (kind === "memo") return { font: "FF5A6B88" };
  return { font: "FF3A4A63" };
}

export function buildHeadWorkbook(opts: {
  title: string;
  subtitle: string;
  companyName: string;
  companyNames: string[];
  blocks: WbBlock[];
  kinds: BlockKinds;
  scopes: WbScope[]; // [0] = Edme Platform (interactive)
  logo?: Buffer;
}): ExcelJS.Workbook {
  const { title, subtitle, companyName, companyNames, blocks, kinds, scopes, logo } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();

  const R = HEAD_ROWS.length;
  const S = scopes.length;
  const vertNames = scopes.map((s) => s.name);

  let logoId: number | undefined;
  if (logo) {
    try {
      logoId = wb.addImage({ buffer: logo as any, extension: "png" });
    } catch {
      /* ignore */
    }
  }

  // Column layout: each block = 1 label col + its data cols, blocks separated by 1 gap col.
  const blockStart: Record<string, number> = {};
  let col = 1;
  for (const b of blocks) {
    blockStart[b.key] = col;
    col += 1 + b.columns.length + 1; // label + data + gap
  }
  const totalCols = col - 1;
  const DATA_ROW0 = 9; // first head row
  const BLK_ROW = DATA_ROW0 - 2; // block header
  const HDR_ROW = DATA_ROW0 - 1; // column header

  // ---- hidden _data: a (verticals) table per (block,column) pair ----
  const data = wb.addWorksheet("_data", { state: "veryHidden" });
  const gIndex: Record<string, number> = {}; // `${block}|${col}` -> block index g
  let g = 0;
  for (const b of blocks)
    for (const c of b.columns) {
      gIndex[`${b.key}|${c.key}`] = g;
      const sc = 2 + g * S;
      scopes.forEach((scope, si) => {
        data.getCell(1, sc + si).value = scope.name;
        const vals = scope.data[b.key][c.key];
        const kds = kinds[b.key][c.key];
        for (let i = 0; i < R; i++) {
          const v = vals[i];
          if (v != null && kds[i] !== "blank") {
            const cell = data.getCell(i + 2, sc + si);
            cell.value = v;
            cell.numFmt = fmtFor(kds[i]);
          }
        }
      });
      g++;
    }

  scopes.forEach((scope, si) => {
    const interactive = si === 0;
    const safe = scope.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
    const ws = wb.addWorksheet(safe, { views: [{ showGridLines: false, state: "frozen", ySplit: DATA_ROW0 - 1 }] });

    // Logo (top-left) — title starts at col C so they never overlap
    if (logoId != null) {
      ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    }

    // Title + subtitle (merged from col 3 → right of the logo). On the
    // interactive sheet the title is a formula so it follows the selection.
    ws.mergeCells(1, 3, 1, Math.max(totalCols, 4));
    const t = ws.getCell(1, 3);
    const staticTitle = `FINMIND AI   ·   ${title} — ${scope.name}`;
    if (interactive) {
      t.value = { formula: `"FINMIND AI   ·   ${title} — "&$B$4&"  ·  "&$B$5`, result: `FINMIND AI   ·   ${title} — ${companyName}  ·  ${scope.name}` } as ExcelJS.CellFormulaValue;
    } else {
      t.value = staticTitle;
    }
    t.font = { bold: true, size: 14, color: { argb: NAVY } };
    t.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(1).height = 26;
    ws.mergeCells(2, 3, 2, Math.max(totalCols, 4));
    const sub = ws.getCell(2, 3);
    sub.value = `${subtitle}   ·   figures in ₹ Cr`;
    sub.font = { size: 10, color: { argb: GREY } };
    sub.alignment = { horizontal: "left" };

    // Company + Vertical stacked in Column A (rows 4 & 5) — clean form fields
    const fieldBorder = { style: "thin" as const, color: { argb: "FFBCCBE8" } };
    ws.getCell(4, 1).value = "Company";
    ws.getCell(4, 1).font = { bold: true, color: { argb: NAVY }, size: 10 };
    ws.mergeCells(4, 2, 4, 4);
    const compCell = ws.getCell(4, 2);
    compCell.value = companyName;
    ws.getCell(5, 1).value = "Vertical";
    ws.getCell(5, 1).font = { bold: true, color: { argb: NAVY }, size: 10 };
    ws.mergeCells(5, 2, 5, 4);
    const vertCell = ws.getCell(5, 2);
    vertCell.value = scope.name;
    ws.getRow(4).height = 19;
    ws.getRow(5).height = 19;
    [compCell, vertCell].forEach((c) => {
      c.font = { bold: true, color: { argb: NAVY } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3FC" } };
      c.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
      c.border = { top: fieldBorder, left: fieldBorder, bottom: fieldBorder, right: fieldBorder };
    });

    if (interactive) {
      // same-sheet hidden helper columns for dropdown lists (max compatibility)
      const vcol = totalCols + 3;
      const ccol = totalCols + 4;
      vertNames.forEach((n, i) => (ws.getCell(1 + i, vcol).value = n));
      companyNames.forEach((n, i) => (ws.getCell(1 + i, ccol).value = n));
      ws.getColumn(vcol).hidden = true;
      ws.getColumn(ccol).hidden = true;
      const vL = numToCol(vcol), cL = numToCol(ccol);
      vertCell.dataValidation = { type: "list", allowBlank: false, formulae: [`=$${vL}$1:$${vL}$${vertNames.length}`], showErrorMessage: true };
      compCell.dataValidation = { type: "list", allowBlank: false, formulae: [`=$${cL}$1:$${cL}$${companyNames.length}`], showErrorMessage: true };
    }

    const vertAddr = `$B$5`; // vertical dropdown cell drives the data

    // Render each block
    for (const b of blocks) {
      const start = blockStart[b.key];
      // block header (merged across block)
      ws.mergeCells(BLK_ROW, start, BLK_ROW, start + b.columns.length);
      const bh = ws.getCell(BLK_ROW, start);
      bh.value = b.label;
      bh.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      bh.font = { bold: true, color: { argb: WHITE }, size: 11 };
      bh.alignment = { horizontal: "center", vertical: "middle" };
      // column header
      ws.getCell(HDR_ROW, start).value = "P&L HEAD";
      b.columns.forEach((c, k) => (ws.getCell(HDR_ROW, start + 1 + k).value = c.label.toUpperCase()));
      for (let k = 0; k <= b.columns.length; k++) {
        const cell = ws.getCell(HDR_ROW, start + k);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
        cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
        cell.alignment = { horizontal: k === 0 ? "left" : "right", vertical: "middle" };
      }
      ws.getRow(HDR_ROW).height = 18;

      // body
      HEAD_ROWS.forEach((hr, i) => {
        const rowNum = DATA_ROW0 + i;
        const tone = toneFor(hr.code, hr.kind);
        if (hr.kind === "section") {
          ws.mergeCells(rowNum, start, rowNum, start + b.columns.length);
          const cell = ws.getCell(rowNum, start);
          cell.value = hr.label;
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE9ECF6" } };
          cell.font = { bold: true, color: { argb: NAVY }, size: 9 };
          return;
        }
        const indent = hr.level === 2 ? "      " : hr.level === 1 ? "   " : "";
        const lab = ws.getCell(rowNum, start);
        lab.value = indent + hr.label;
        lab.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
        if (tone.fill) lab.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };
        lab.border = { bottom: { style: "hair", color: { argb: HAIR } } };

        b.columns.forEach((c, k) => {
          const cell = ws.getCell(rowNum, start + 1 + k);
          const kind = kinds[b.key][c.key][i];
          const num = scope.data[b.key][c.key][i];
          if (num == null || kind === "blank") {
            cell.value = "—";
            cell.alignment = { horizontal: "right" };
            cell.font = { color: { argb: "FFA7B0C4" } };
          } else {
            if (interactive) {
              const gi = gIndex[`${b.key}|${c.key}`];
              const scLet = numToCol(2 + gi * S);
              const ecLet = numToCol(2 + gi * S + S - 1);
              cell.value = {
                formula: `INDEX(_data!$${scLet}$2:$${ecLet}$${R + 1}, ${i + 1}, MATCH(${vertAddr}, _data!$${scLet}$1:$${ecLet}$1, 0))`,
                result: num,
              } as ExcelJS.CellFormulaValue;
            } else {
              cell.value = num;
            }
            cell.numFmt = fmtFor(kind);
            cell.alignment = { horizontal: "right" };
            cell.font = { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } };
          }
          if (tone.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tone.fill } };
          cell.border = { bottom: { style: "hair", color: { argb: HAIR } } };
        });
      });

      // widths
      ws.getColumn(start).width = 36;
      b.columns.forEach((_, k) => (ws.getColumn(start + 1 + k).width = 12));
      if (start + b.columns.length + 1 <= totalCols) ws.getColumn(start + b.columns.length + 1).width = 2;
    }
  });

  return wb;
}
