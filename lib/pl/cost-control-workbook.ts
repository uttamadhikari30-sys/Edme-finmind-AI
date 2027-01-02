/**
 * The Control Sheet in Excel: one sheet for the AOP and one for the actual MIS, both by month.
 *   • Company and Vertical lists at the top; the figures follow them, from a hidden _data sheet.
 *   • Below them every vertical, by category. Then one sheet for each vertical with its AOP and actual.
 *   • Totals are formulas. Edme logo, no gridlines, amounts in ₹ Lakhs: a month of one vertical is small.
 */

import ExcelJS from "exceljs";
import { MARK_FILL } from "@/lib/marks";
import { labelParts, PLATFORM } from "@/lib/scope";
import { BUCKETS, BUCKET_LABEL, total, type MonthRow } from "./cost-control";
import { addScopePicker, ALL_VERTICALS, numToCol, placeOf, scopeTitle, type PickScope } from "./scope-picker";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF7888AA", INK = "FF3A4A63", HAIR = "FFEDF0F7", SOFT = "FFEFF3FC", BAND = "FFF4F6FC";
/** The total has the colour of the same figure on the department sheets. Heading, then the cells. */
const TONE = { aop: MARK_FILL.aop, full: MARK_FILL.act, plan: MARK_FILL.hi };
const NONE = "—", LAST = 14, PICK = LAST + 3; // a name, twelve months and the total; then the hidden columns of the lists

export type Side = {
  /** "AOP" or "Actual MIS", and the same with its year. */ sheet: string; label: string;
  months: string[]; totalLabel: string; tone: keyof typeof TONE;
  /** Each category as controlRows gives it: the company, its verticals, and what has none. */ cats: { label: string; rows: MonthRow[] }[];
};
type Value = number | null;
type Cell = { v: Value | string; f?: string };
const lakhs = (v: Value) => (v === null ? null : Math.round(v * 100) / 1e7);
const sum = (list: Value[]): Value => (list.every((v) => v === null) ? null : list.reduce<number>((t, v) => t + (v ?? 0), 0));
/** Adds up, and stays a dash while there is nothing to add. */
const SUM = (from: string, to = from) => `IF(COUNT(${from}:${to})=0,"${NONE}",SUM(${from}:${to}))`;
const at = (col: number, row: number) => `${numToCol(col)}${row}`;

export function buildCostControlWorkbook(o: { sides: Side[]; units: { id: string; name: string; company: string }[]; companies: string[]; notes: string[]; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  wb.created = new Date();
  const logo = o.logo ? wb.addImage({ buffer: o.logo as any, extension: "png" }) : undefined;
  const scopes: (PickScope & { ids: string[] | null })[] = [
    { kind: "platform", name: PLATFORM, company: PLATFORM, ids: null },
    ...o.companies.map((name) => ({ kind: "company" as const, name, company: name, ids: o.units.filter((u) => u.company === name).map((u) => u.id) })),
    ...o.units.map((u) => ({ kind: "vertical" as const, name: u.name, company: u.company, ids: [u.id] })),
  ];
  const lines = o.sides.map((s) => s.cats.map((c) => new Map(c.rows.map((r) => [r.key, r]))));
  /** Direct, Mid Office or Support of a scope in one month, in lakhs. */
  const amount = (side: number, cat: number, ids: string[] | null, bucket: number, m: number): Value => {
    const all = lines[side][cat].get("all");
    if (!all || all.months[m] === null) return null;
    return lakhs(ids ? ids.reduce((t, id) => t + (lines[side][cat].get(id)?.rows?.[bucket].months[m] ?? 0), 0) : all.rows![bucket].months[m]);
  };

  // Hidden _data: for every sheet and month a table of the scopes, one row for each category and part.
  const data = wb.addWorksheet("_data", { state: "veryHidden" }), S = scopes.length;
  const from = (side: number, m: number) => 2 + (side * 12 + m) * S, line = (cat: number, bucket: number) => 2 + cat * BUCKETS.length + bucket;
  o.sides.forEach((side, si) => side.months.forEach((_, m) => scopes.forEach((s, i) => {
    data.getCell(1, from(si, m) + i).value = s.name;
    side.cats.forEach((_c, c) => BUCKETS.forEach((_b, b) => { const v = amount(si, c, s.ids, b, m); if (v !== null) data.getCell(line(c, b), from(si, m) + i).value = v; }));
  })));

  const put = (ws: ExcelJS.Worksheet, row: number, col: number, c: Cell, style: { bold?: boolean; color?: string; fill?: string; indent?: number } = {}) => {
    const cell = ws.getCell(row, col), shown = c.v ?? NONE;
    cell.value = c.f ? ({ formula: c.f, result: shown } as ExcelJS.CellFormulaValue) : shown;
    cell.font = { size: 10.5, bold: !!style.bold, color: { argb: shown === NONE ? "FFA7B0C4" : style.color ?? INK } };
    cell.alignment = { horizontal: col === 1 ? "left" : "right", vertical: "middle", ...(style.indent ? { indent: style.indent } : {}) };
    cell.border = { bottom: { style: "hair", color: { argb: HAIR } } };
    if (col > 1) cell.numFmt = "#,##0.00";
    if (style.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: style.fill } };
  };
  /** A name, twelve months and their total. */
  const line14 = (ws: ExcelJS.Worksheet, row: number, name: string, months: Cell[], tone: Side["tone"], strong: boolean) => {
    const style = strong ? { bold: true, color: NAVY, fill: SOFT } : {};
    put(ws, row, 1, { v: name }, { ...style, indent: strong ? 0 : 2 });
    months.forEach((c, m) => put(ws, row, 2 + m, c, style));
    put(ws, row, LAST, { v: sum(months.map((c) => (typeof c.v === "number" ? c.v : null))), f: SUM(at(2, row), at(13, row)) }, { bold: true, color: strong ? NAVY : INK, fill: TONE[tone].cell });
  };
  const header = (ws: ExcelJS.Worksheet, row: number, first: string, side: Side) => {
    [first, ...side.months, side.totalLabel].forEach((h, i) => {
      const c = ws.getCell(row, i + 1);
      c.value = h;
      c.font = { bold: true, size: 10, color: { argb: WHITE } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: i + 1 === LAST ? TONE[side.tone].head : NAVY } };
      c.alignment = { horizontal: i ? "right" : "left", vertical: "middle", wrapText: i + 1 === LAST };
    });
    ws.getRow(row).height = 28;
  };
  /** Each category with its total, Direct, Mid Office and Support, from `top` down. `cell` gives the figures. */
  const table = (ws: ExcelJS.Worksheet, top: number, si: number, cell: (cat: number, bucket: number, m: number) => Cell) => {
    const side = o.sides[si];
    header(ws, top, side.label, side);
    side.cats.forEach((cat, c) => {
      const row = top + 1 + c * 4, parts = BUCKETS.map((_, b) => side.months.map((_m, m) => cell(c, b, m)));
      line14(ws, row, cat.label, side.months.map((_, m) => ({ v: sum(parts.map((p) => (typeof p[m].v === "number" ? (p[m].v as number) : null))), f: SUM(at(2 + m, row + 1), at(2 + m, row + 3)) })), side.tone, true);
      parts.forEach((p, b) => line14(ws, row + 1 + b, BUCKET_LABEL[BUCKETS[b]], p, side.tone, false));
    });
    return top + 1 + side.cats.length * 4;
  };
  const used = new Set<string>(["_data"]);
  const sheet = (name: string, frozen: number) => {
    const base = labelParts(name).name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Sheet";
    let n = base;
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 25)} ${i}`;
    used.add(n.toLowerCase());
    const ws = wb.addWorksheet(n, { views: [{ showGridLines: false, state: "frozen", ySplit: frozen, xSplit: 1 }], pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.getColumn(1).width = 32;
    for (let c = 2; c < LAST; c++) ws.getColumn(c).width = 11;
    ws.getColumn(LAST).width = 16;
    if (logo !== undefined) ws.addImage(logo, { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
    return ws;
  };
  const top = (ws: ExcelJS.Worksheet, title: Cell, sub: string, company: Cell, vertical: Cell) => {
    ws.mergeCells(1, 2, 1, LAST);
    ws.mergeCells(2, 2, 2, LAST);
    const t = ws.getCell(1, 2), s = ws.getCell(2, 2);
    t.value = title.f ? ({ formula: title.f, result: title.v } as ExcelJS.CellFormulaValue) : title.v;
    t.font = { bold: true, size: 14, color: { argb: NAVY } };
    t.alignment = { vertical: "middle" };
    ws.getRow(1).height = 32;
    s.value = `${sub}   ·   figures in ₹ Lakhs`;
    s.font = { size: 10, color: { argb: GREY } };
    const line = { style: "thin" as const, color: { argb: "FFBCCBE8" } };
    ([["Company", company], ["Vertical", vertical]] as [string, Cell][]).forEach(([name, v], i) => {
      const label = ws.getCell(4 + i, 1), field = ws.getCell(4 + i, 2);
      label.value = name;
      label.font = { bold: true, size: 10, color: { argb: NAVY } };
      label.alignment = { vertical: "middle" };
      ws.mergeCells(4 + i, 2, 4 + i, 5);
      field.value = v.f ? ({ formula: v.f, result: v.v } as ExcelJS.CellFormulaValue) : v.v;
      field.font = { bold: true, color: { argb: NAVY } };
      field.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } };
      field.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
      field.border = { top: line, left: line, bottom: line, right: line };
      ws.getRow(4 + i).height = 19;
    });
  };

  o.sides.forEach((side, si) => {
    const ws = sheet(side.sheet, 7), heading = `Cost Control   ·   ${side.label} — `, place = placeOf(PICK), follows = si > 0 ? `'${o.sides[0].sheet}'!` : "";
    // A choice on the first sheet is also the choice on the second, until another is made there.
    top(ws, { v: heading + PLATFORM, f: scopeTitle(heading, PICK) }, `${side.label}, month on month`, { v: PLATFORM, f: follows && `${follows}$B$4` }, { v: ALL_VERTICALS, f: follows && `${follows}$B$5` });
    addScopePicker(ws, PICK, scopes);
    let row = table(ws, 7, si, (c, b, m) => {
      const cells = `_data!$${numToCol(from(si, m))}$${line(c, b)}:$${numToCol(from(si, m) + S - 1)}$${line(c, b)}`, pick = `INDEX(${cells},1,${place})`;
      return { v: amount(si, c, null, b, m), f: `IF(${place}=0,"${NONE}",IF(${pick}="","${NONE}",${pick}))` };
    }) + 1;
    // Every vertical, whatever is chosen above.
    ws.mergeCells(row, 1, row, LAST);
    ws.getCell(row, 1).value = "Every vertical";
    ws.getCell(row, 1).font = { bold: true, size: 11, color: { argb: NAVY } };
    ws.getCell(row, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
    ws.getRow(row++).height = 20;
    for (const cat of side.cats) {
      const list = cat.rows.slice(1).filter((r) => Math.abs(total(r)) >= 1), head = row++, end = head + list.length;
      if (!list.length) { row--; continue; }
      list.forEach((r) => line14(ws, row++, r.name, r.months.map((v) => ({ v: lakhs(v) })), side.tone, false));
      line14(ws, head, cat.label, side.months.map((_, m) => ({ v: sum(list.map((r) => lakhs(r.months[m]))), f: SUM(at(2 + m, head + 1), at(2 + m, end)) })), side.tone, true);
    }
    o.notes.forEach((text, i) => {
      ws.getCell(row + 1 + i, 1).value = text;
      ws.getCell(row + 1 + i, 1).font = { size: 10, color: { argb: GREY } };
    });
  });

  for (const u of o.units) {
    const ws = sheet(u.name, 5);
    top(ws, { v: `Cost Control   ·   ${u.name}` }, `${o.sides.map((s) => s.label).join(" and ")}, month on month`, { v: u.company }, { v: u.name });
    o.sides.reduce((row, _, si) => table(ws, row, si, (c, b, m) => ({ v: amount(si, c, [u.id], b, m) })) + 1, 7);
  }
  return wb;
}
