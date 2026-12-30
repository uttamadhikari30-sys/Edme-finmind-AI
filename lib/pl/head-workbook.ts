/**
 * Branded multi-sheet Excel (.xlsx) for the P&L Head statement (ExcelJS).
 *   • Sheet 1 "Edme Platform" — Company + Vertical dropdowns at the top; every
 *     figure follows them, from a hidden _data sheet.
 *   • One static sheet per vertical.
 *   • MIS sheets place FTM and YTD side by side; AOP sheets a single block.
 *   • Edme logo, no gridlines, Edme-blue formatting on every sheet.
 */

import ExcelJS from "exceljs";
import { HEAD_ROWS } from "./head-structure";

export type WbColumn = { key: string; label: string };
export type WbBlock = { key: string; label: string; columns: WbColumn[] };
export type BlockKinds = Record<string, Record<string, ("currency" | "pct" | "pp" | "blank")[]>>;
/** Figures of the whole platform, of one company, or of one vertical and the company it belongs to. */
export type WbScope = { kind: "platform" | "company" | "vertical"; name: string; company: string; data: Record<string, Record<string, (number | null)[]>> };

const NAVY = "FF1C3687";
const WHITE = "FFFFFFFF";
const GREY = "FF7888AA";
const INK = "FF11192D";
const PLATFORM = "Edme Platform";
const ALL = "All verticals";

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
  blocks: WbBlock[];
  kinds: BlockKinds;
  /** The platform, its companies, then the verticals; or one vertical alone. */
  scopes: WbScope[];
  logo?: Buffer;
}): ExcelJS.Workbook {
  const { title, subtitle, blocks, kinds, scopes, logo } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();

  const R = HEAD_ROWS.length;
  const S = scopes.length;
  const companies = scopes.filter((s) => s.kind !== "vertical"), verticals = scopes.filter((s) => s.kind === "vertical");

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

  scopes.forEach((scope) => {
    if (scope.kind === "company") return; // chosen on the first sheet
    const interactive = scope.kind === "platform";
    const safe = scope.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
    const ws = wb.addWorksheet(safe, { views: [{ showGridLines: false, state: "frozen", ySplit: DATA_ROW0 - 1 }] });

    // Logo (top-left) — title starts at col C so they never overlap
    if (logoId != null) {
      ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    }

    // Title + subtitle (merged from col 3 → right of the logo). On the
    // interactive sheet the title is a formula so it follows the selection.
    ws.mergeCells(1, 3, 1, Math.max(totalCols, 4));
    const t = ws.getCell(1, 3), heading = `FINMIND AI   ·   ${title} — `, POS = `$${numToCol(totalCols + 3)}$1`;
    t.value = interactive
      ? ({ formula: `"${heading}"&IF(${POS}=0,$B$5&" is not a vertical of "&$B$4&". Select another vertical.",IF($B$5="${ALL}",$B$4,$B$5&"  ·  "&$B$4))`, result: `${heading}${scope.name}` } as ExcelJS.CellFormulaValue)
      : `${heading}${scope.name}`;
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
    compCell.value = scope.company;
    ws.getCell(5, 1).value = "Vertical";
    ws.getCell(5, 1).font = { bold: true, color: { argb: NAVY }, size: 10 };
    ws.mergeCells(5, 2, 5, 4);
    const vertCell = ws.getCell(5, 2);
    vertCell.value = interactive ? ALL : scope.name;
    ws.getRow(4).height = 19;
    ws.getRow(5).height = 19;
    [compCell, vertCell].forEach((c) => {
      c.font = { bold: true, color: { argb: NAVY } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3FC" } };
      c.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
      c.border = { top: fieldBorder, left: fieldBorder, bottom: fieldBorder, right: fieldBorder };
    });

    if (interactive) {
      // Hidden helper columns on the same sheet: which scope the two choices stand for (its
      // place in _data, 0 when the vertical is not of that company), the verticals with their
      // company, and for each company the list of its verticals.
      const at = totalCols + 3, n = verticals.length, A = (c: number, r: number) => `$${numToCol(c)}$${r}`, first = at + 3, last = first + companies.length - 1;
      verticals.forEach((v, i) => { ws.getCell(1 + i, at + 1).value = v.name; ws.getCell(1 + i, at + 2).value = v.company; });
      companies.forEach((c, i) => {
        const names = [ALL, ...verticals.filter((v) => c.kind === "platform" || v.company === c.name).map((v) => v.name)];
        ws.getCell(1, first + i).value = c.name;
        ws.getCell(2, first + i).value = names.length;
        names.forEach((name, k) => (ws.getCell(3 + k, first + i).value = name));
      });
      const names = `${A(at + 1, 1)}:${A(at + 1, Math.max(1, n))}`, owners = `${A(at + 2, 1)}:${A(at + 2, Math.max(1, n))}`, list = `${A(first, 1)}:${A(last, 1)}`;
      ws.getCell(1, at).value = {
        formula: `IFERROR(IF($B$5="${ALL}",MATCH($B$4,${list},0),IF(OR($B$4="${PLATFORM}",INDEX(${owners},MATCH($B$5,${names},0))=$B$4),${companies.length}+MATCH($B$5,${names},0),0)),0)`,
        result: 1,
      } as ExcelJS.CellFormulaValue;
      for (let c = at; c <= last; c++) ws.getColumn(c).hidden = true;
      compCell.dataValidation = { type: "list", allowBlank: false, formulae: [list], showErrorMessage: true };
      vertCell.dataValidation = { type: "list", allowBlank: false, formulae: [`OFFSET(${A(first, 3)},0,MATCH($B$4,${list},0)-1,INDEX(${A(first, 2)}:${A(last, 2)},MATCH($B$4,${list},0)),1)`], showErrorMessage: true };
    }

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
          // On the first sheet a figure the platform does not have may still be one of a vertical.
          if (kind === "blank" || (num == null && !interactive)) {
            cell.value = "—";
            cell.alignment = { horizontal: "right" };
            cell.font = { color: { argb: "FFA7B0C4" } };
          } else {
            if (interactive) {
              const from = 2 + gIndex[`${b.key}|${c.key}`] * S, pick = `INDEX(_data!$${numToCol(from)}$${i + 2}:$${numToCol(from + S - 1)}$${i + 2},1,${POS})`;
              cell.value = { formula: `IF(${POS}=0,"—",IF(${pick}="","—",${pick}))`, result: num ?? "—" } as ExcelJS.CellFormulaValue;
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
