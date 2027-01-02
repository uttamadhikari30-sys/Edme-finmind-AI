/**
 * Branded multi-sheet Excel (.xlsx) for the P&L Head statement (ExcelJS).
 *   • Sheet 1 "Edme Platform" — Company + Vertical dropdowns at the top; every
 *     figure follows them, from a hidden _data sheet.
 *   • One static sheet per vertical.
 *   • MIS sheets place FTM and YTD side by side; AOP sheets a single block.
 *   • Edme logo, no gridlines, Edme-blue formatting on every sheet.
 */

import ExcelJS from "exceljs";
import { MARK_FILL, type Mark } from "@/lib/marks";
import { labelParts } from "@/lib/scope";
import { HEAD_ROWS } from "./head-structure";
import { addScopePicker, ALL_VERTICALS, numToCol, placeOf, scopeTitle, type PickScope } from "./scope-picker";

export type WbColumn = { key: string; label: string; /** Its colour, as on screen. */ mark?: Mark };
export type WbBlock = { key: string; label: string; columns: WbColumn[] };
export type BlockKinds = Record<string, Record<string, ("currency" | "pct" | "pp" | "blank")[]>>;
/** Figures of the whole platform, of one company, or of one vertical and the company it belongs to. */
export type WbScope = PickScope & { data: Record<string, Record<string, (number | null)[]>> };

const NAVY = "FF1C3687";
const WHITE = "FFFFFFFF";
const GREY = "FF7888AA";
const INK = "FF11192D";

export function fmtFor(kind: string): string {
  if (kind === "pct") return '0.0"%"';
  if (kind === "pp") return '+0.0" pp";-0.0" pp"';
  if (kind === "currency") return '#,##0.00" Cr"';
  return "@";
}
const GOLD = "FFB07A1E";
const COL_WIDTH = 13;
/** How many lines of this width a heading takes, word by word. */
const linesOf = (text: string, width: number) => text.split(/\s+/).reduce((t, w) => (t.at && t.at + 1 + w.length <= width ? { n: t.n, at: t.at + 1 + w.length } : { n: t.n + 1, at: w.length }), { n: 0, at: 0 }).n;
const HAIR = "FFEDF0F7"; // hairline row separator
/** The colour under a heading, and under a figure on a line that has `line` for its own. */
export const headFill = (mark?: Mark) => (mark ? MARK_FILL[mark].head : NAVY);
export const markFill = (mark: Mark | undefined, line?: string) => (mark ? MARK_FILL[mark][line ? "sum" : "cell"] : line);
type Tone = { fill?: string; font: string; bold?: boolean; italic?: boolean };
export function toneFor(code: string, kind: string): Tone {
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
  /** The platform, its companies, the groups of verticals, then the verticals; or one vertical alone. */
  scopes: WbScope[];
  /** What the first sheet opens on: its place among the scopes, and the company in the list. Left out: everything. */
  start?: { place: number; company: string };
  logo?: Buffer;
}): ExcelJS.Workbook {
  const { title, subtitle, blocks, kinds, scopes, start: from, logo } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();

  const R = HEAD_ROWS.length;
  const S = scopes.length;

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
  // A heading longer than its column goes on in the next line, so that it can be read in full.
  const headHeight = 4 + 14 * Math.max(1, ...blocks.flatMap((b) => b.columns.map((c) => linesOf(c.label.toUpperCase(), COL_WIDTH - 1))));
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

  // A long name is cut to what a tab holds, and two tabs never have the same one.
  const tabs = new Set<string>(), tabOf = (name: string) => {
    const t = labelParts(name).name.replace(/[\\/?*[\]:]/g, " "); let tab = t.slice(0, 28) || "Sheet";
    for (let k = 2; tabs.has(tab.toLowerCase()); k++) tab = `${t.slice(0, 24)} ${k}`;
    tabs.add(tab.toLowerCase());
    return tab;
  };
  scopes.forEach((scope) => {
    if (scope.kind === "company" || scope.kind === "group") return; // chosen on the first sheet
    const interactive = scope.kind === "platform", /** What the sheet shows when it is opened. */ on = interactive && from ? scopes[from.place] : scope, whole = on.kind === "platform" || on.kind === "company", company = interactive ? from?.company ?? scope.company : scope.company;
    const ws = wb.addWorksheet(tabOf(scope.name), { views: [{ showGridLines: false, state: "frozen", ySplit: DATA_ROW0 - 1 }] });

    // Logo (top-left) — title starts at col C so they never overlap
    if (logoId != null) {
      ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    }

    // Title + subtitle (merged from col 3 → right of the logo). On the
    // interactive sheet the title is a formula so it follows the selection.
    ws.mergeCells(1, 3, 1, Math.max(totalCols, 4));
    const t = ws.getCell(1, 3), heading = `FINMIND AI   ·   ${title} — `, POS = placeOf(totalCols + 3);
    t.value = interactive
      ? ({ formula: scopeTitle(heading, totalCols + 3), result: `${heading}${whole ? company : `${on.name}  ·  ${company}`}` } as ExcelJS.CellFormulaValue)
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
    compCell.value = company;
    ws.getCell(5, 1).value = "Vertical";
    ws.getCell(5, 1).font = { bold: true, color: { argb: NAVY }, size: 10 };
    ws.mergeCells(5, 2, 5, 4);
    const vertCell = ws.getCell(5, 2);
    vertCell.value = interactive && whole ? ALL_VERTICALS : on.name;
    ws.getRow(4).height = 19;
    ws.getRow(5).height = 19;
    [compCell, vertCell].forEach((c) => {
      c.font = { bold: true, color: { argb: NAVY } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3FC" } };
      c.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
      c.border = { top: fieldBorder, left: fieldBorder, bottom: fieldBorder, right: fieldBorder };
    });

    if (interactive) addScopePicker(ws, totalCols + 3, scopes, (from?.place ?? 0) + 1); // the place of the choice is its place in _data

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
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headFill(b.columns[k - 1]?.mark) } };
        cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
        cell.alignment = { horizontal: k === 0 ? "left" : "right", vertical: "middle", wrapText: k > 0 };
      }
      ws.getRow(HDR_ROW).height = headHeight;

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
          const num = on.data[b.key][c.key][i];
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
          const fill = markFill(c.mark, tone.fill);
          if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
          cell.border = { bottom: { style: "hair", color: { argb: HAIR } } };
        });
      });

      // widths
      ws.getColumn(start).width = 36;
      b.columns.forEach((_, k) => (ws.getColumn(start + 1 + k).width = COL_WIDTH));
      if (start + b.columns.length + 1 <= totalCols) ws.getColumn(start + b.columns.length + 1).width = 2;
    }
  });

  return wb;
}
