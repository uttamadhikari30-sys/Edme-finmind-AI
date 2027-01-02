/** The P&L asked for on P&L Builder as a workbook: the statement side by side and the summary, or month by month with a
 *  list of the businesses on the first sheet. The look is that of the other P&L workbooks. */
import ExcelJS from "exceljs";
import type { Structure } from "@/lib/groups";
import { PLATFORM } from "@/lib/scope";
import type { Spec } from "./ask";
import { firstOf, forLine, LINES, monthly, showLabel, sideBySide, titleOf, whenOf, type PlEngine } from "./group-pl";
import { headCell, type HeadCol } from "./head-render";
import { HEAD_ROWS } from "./head-structure";
import { buildHeadWorkbook, fmtFor, headFill, markFill, toneFor, type BlockKinds, type WbScope } from "./head-workbook";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", HAIR = "FFEDF0F7", PALE = "FFEFF3FC", CR = 1e7;
const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const TOP = 4, HEAD = 5, BODY = 6;

/** The figures of a column as they go into a cell: money in ₹ crore. */
function cellsOf(col: HeadCol) {
  return HEAD_ROWS.map((row) => { const c = headCell(col, row); return { kind: c.kind, v: c.num == null || c.kind === "blank" ? null : c.kind === "currency" ? c.num / CR : c.num }; });
}

export function buildGroupWorkbook(e: PlEngine, s: Structure, spec: Spec, logo?: Buffer): ExcelJS.Workbook {
  const title = titleOf(spec, s, e), side = sideBySide(e, s, spec), { months, sets } = side;
  if (spec.view === "months") {
    const kinds: BlockKinds = {}, whole = firstOf(sets)!, order = [whole, ...sets.filter((x) => x !== whole)], top = whole.b.whole ? PLATFORM : whole.b.name;
    const cols = (b: (typeof sets)[number]["b"]) => monthly(e, b, spec, months), tab = (n: string) => n.replace(/[\\/?*[\]:]/g, " ").slice(0, 28).toLowerCase(), used = new Set([tab(top)]);
    const scopes = order.map(({ b }, i): WbScope => {
      const data: Record<string, (number | null)[]> = {};
      for (const c of cols(b)) { const cells = cellsOf(c), old = (kinds.main ??= {})[c.key]; kinds.main[c.key] = cells.map((x, k) => (x.kind !== "blank" ? x.kind : old?.[k] ?? x.kind)); data[c.key] = cells.map((x) => x.v); }
      // A business and its only vertical may have one name, and a sheet has room for its beginning only; each needs its own.
      let name = i ? b.name : top; for (let k = 2; i && used.has(tab(name)); k++) name = `${b.name.slice(0, 24)} ${k}`;
      used.add(tab(name));
      return { kind: i ? "vertical" : "platform", name, company: top, data: { main: data } };
    });
    return buildHeadWorkbook({ title: "P&L Builder", subtitle: title, blocks: [{ key: "main", label: `${showLabel(spec.show, e, months)} by month · ${whenOf(spec, e)}`, columns: cols(whole.b).map((c) => ({ key: c.key, label: c.label, mark: c.mark })) }], kinds, scopes, logo });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI"; wb.created = new Date();
  const logoId = logo ? wb.addImage({ buffer: logo as any, extension: "png" }) : undefined;
  const sheet = (name: string, first: string, width: number, bands: { name: string; note?: string; span: number }[], labels: HeadCol[]) => {
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false, state: "frozen", xSplit: 1, ySplit: BODY - 1 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    if (logoId !== undefined) ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    ws.getRow(1).height = 26;
    // The title is beside the logo and is not merged, so it can run on over empty cells.
    Object.assign(ws.getCell(1, 2), { value: `FINMIND AI   ·   ${title}`, font: { bold: true, size: 14, color: { argb: NAVY } }, alignment: { vertical: "middle" } });
    Object.assign(ws.getCell(2, 2), { value: "Contribution-margin structure   ·   figures in ₹ Cr", font: { size: 10, color: { argb: GREY } } });
    ws.getColumn(1).width = width;
    ws.mergeCells(TOP, 1, HEAD, 1); ws.getCell(TOP, 1).value = first;
    let at = 2;
    for (const b of bands) {
      if (b.span > 1) ws.mergeCells(TOP, at, TOP, at + b.span - 1);
      ws.getCell(TOP, at).value = b.note ? { richText: [{ text: b.name, font: { bold: true, size: 11, color: { argb: WHITE } } }, { text: `   ${b.note}`, font: { size: 9, color: { argb: "FFC9D4EE" } } }] } : b.name;
      at += b.span;
    }
    labels.forEach((l, i) => { ws.getCell(HEAD, i + 2).value = l.label; ws.getColumn(i + 2).width = 13; });
    ws.getRow(TOP).height = 21; ws.getRow(HEAD).height = 30;
    for (const r of [TOP, HEAD]) for (let c = 1; c <= labels.length + 1; c++) Object.assign(ws.getCell(r, c), { fill: fill(headFill(r === HEAD ? labels[c - 2]?.mark : undefined)), font: { bold: true, size: r === TOP ? 11 : 10, color: { argb: WHITE } }, alignment: { horizontal: c === 1 ? "left" : r === TOP ? "center" : "right", vertical: "middle", wrapText: true } });
    return ws;
  };
  const hair = { bottom: { style: "hair" as const, color: { argb: HAIR } } }, line = { left: { style: "thin" as const, color: { argb: "FFD5DDEE" } } };
  const put = (cell: ExcelJS.Cell, v: number | null, kind: string, font: Partial<ExcelJS.Font>, bg: string | undefined, edge: boolean) => {
    Object.assign(cell, { value: v ?? "—", numFmt: v === null ? "@" : fmtFor(kind), alignment: { horizontal: "right" }, font: v === null ? { color: { argb: "FFA7B0C4" } } : font, border: edge ? { ...hair, ...line } : hair });
    if (bg) cell.fill = fill(bg);
  };

  const statement = () => {
    const cols = side.columns, ws = sheet("P&L", "P&L HEAD", 36, sets.map(({ b, cols: c }) => ({ name: b.name, note: b.note, span: c.length })), cols), cells = cols.map(cellsOf);
    HEAD_ROWS.forEach((h, i) => {
      const r = BODY + i, tone = toneFor(h.code, h.kind), lab = ws.getCell(r, 1);
      if (h.kind === "section") { for (let c = 1; c <= cols.length + 1; c++) ws.getCell(r, c).fill = fill(markFill(cols[c - 2]?.mark) ?? "FFE9ECF6"); Object.assign(lab, { value: h.label, font: { bold: true, color: { argb: NAVY }, size: 9 } }); return; }
      Object.assign(lab, { value: `${" ".repeat(3 * h.level)}${h.label}`, font: { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } }, border: hair });
      if (tone.fill) lab.fill = fill(tone.fill);
      cols.forEach((c, k) => put(ws.getCell(r, k + 2), cells[k][i].v, cells[k][i].kind, { bold: !!tone.bold, italic: !!tone.italic, color: { argb: tone.font } }, markFill(c.mark, tone.fill) ?? (c.sum ? "FFF7F9FD" : undefined), !!c.edge));
    });
    // The verticals of a group fold away under its total, as on screen.
    let at = 2; for (const { b, cols: c } of sets) { if (b.level) c.forEach((_, i) => (ws.getColumn(at + i).outlineLevel = 1)); at += c.length; }
  };
  const summary = () => {
    const cols = sets[0]?.cols ?? [], ws = sheet("Summary", "Business", 34, LINES.map((l) => ({ name: l.name, span: cols.length })), LINES.flatMap(() => cols));
    sets.forEach(({ b, cols: mine }, i) => {
      const r = BODY + i, strong = b.kind === "total" || !!b.open, bg = strong ? PALE : undefined, lab = ws.getCell(r, 1);
      Object.assign(lab, { value: `${b.level ? "      " : ""}${b.name}`, font: { bold: strong || !b.level, color: { argb: strong ? NAVY : INK } }, border: hair });
      if (bg) lab.fill = fill(bg);
      LINES.forEach((l, k) => mine.forEach((c, j) => { const cell = headCell(forLine(c, l.code), HEAD_ROWS.find((h) => h.code === l.code)!); put(ws.getCell(r, 2 + k * cols.length + j), cell.num == null || cell.kind === "blank" ? null : cell.kind === "currency" ? cell.num / CR : cell.num, cell.kind, { bold: strong, color: { argb: strong ? NAVY : INK } }, bg, !j); }));
      if (b.level) ws.getRow(r).outlineLevel = 1;
    });
  };
  if (spec.view === "summary") { summary(); statement(); } else { statement(); summary(); }
  return wb;
}
