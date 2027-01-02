/** The actual-revenue Excel: one row per vertical, one column per month, in rupees.
 *  The app hands out the file, and reads the same file back. */
import ExcelJS from "exceljs";
import { unitLabel } from "@/lib/scope";

export type RevUnit = { id: string; code: string; name: string };
export type RevMonth = { id: string; label: string; end: string; /** Started, and not closed. */ open: boolean; closed?: boolean };
/** One month as read from the file. blank = verticals left empty in a month that has figures. */
export type RevRead = { month: RevMonth; rows: { unit: RevUnit; amount: number }[]; total: number; blank: string[] };

const NAVY = "FF1C3687", INK = "FF1B2234", GREY = "FF5D6576", FIELD = "FFF3F6FD";
const hair = { style: "hair" as const, color: { argb: "FFB9C6E4" } };
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const HEAD = 5;

/** have: actual revenue already loaded, "unit|period" to rupees, so a later file starts from it. */
export function buildRevenueFile(units: RevUnit[], months: RevMonth[], fy: string, have: Map<string, number>, logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Actual revenue", { views: [{ showGridLines: false, state: "frozen", xSplit: 2, ySplit: HEAD }] });
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("C1").value = `Actual revenue · ${fy}`;
  ws.getCell("C1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("A3").value = "Enter each vertical's actual revenue in rupees (₹), not lakh or crore. Leave a month empty until its books are closed.";
  ws.getCell("A3").font = { size: 10, color: { argb: GREY } };
  const last = 2 + months.length, total = last + 1, end = HEAD + units.length;
  const row = ws.getRow(HEAD);
  row.height = 22;
  ["Vertical Code", "Vertical", ...months.map((m) => m.label), "Total"].forEach((h, i) => {
    const c = row.getCell(i + 1);
    c.value = h; c.fill = fill(NAVY); c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.alignment = { horizontal: i > 1 ? "right" : "left", vertical: "middle" };
  });
  const L = (n: number) => ws.getColumn(n).letter;
  units.forEach((u, i) => {
    const r = ws.getRow(HEAD + 1 + i);
    r.getCell(1).value = u.code; r.getCell(2).value = u.name;
    months.forEach((m, k) => { const c = r.getCell(3 + k), v = have.get(`${u.id}|${m.id}`); if (v !== undefined) c.value = v; if (m.open) c.fill = fill(FIELD); });
    r.getCell(total).value = { formula: `SUM(C${r.number}:${L(last)}${r.number})`, result: months.reduce((t, m) => t + (have.get(`${u.id}|${m.id}`) ?? 0), 0) };
  });
  const sum = ws.getRow(end + 1);
  sum.getCell(2).value = "Total";
  for (let c = 3; c <= total; c++) sum.getCell(c).value = { formula: `SUM(${L(c)}${HEAD + 1}:${L(c)}${end})`, result: c === total ? [...have.values()].reduce((a, b) => a + b, 0) : units.reduce((t, u) => t + (have.get(`${u.id}|${months[c - 3].id}`) ?? 0), 0) };
  for (let n = HEAD + 1; n <= end + 1; n++) for (let c = 1; c <= total; c++) {
    const x = ws.getCell(n, c);
    x.border = { top: hair, bottom: hair, left: hair, right: hair };
    x.font = { color: { argb: INK }, bold: n === end + 1 || c === total };
    if (c > 2) x.numFmt = "#,##0;-#,##0;-";
  }
  ws.getColumn(1).width = 16; ws.getColumn(2).width = 24;
  for (let c = 3; c <= total; c++) ws.getColumn(c).width = 16;
  return wb;
}

const plain = (v: any): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return "result" in v ? plain(v.result) : "richText" in v ? v.richText.map((t: any) => t.text).join("") : "text" in v ? plain(v.text) : v instanceof Date ? v.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : v.error ? String(v.error) : "";
  return String(v).trim();
};

/** `have`, as in buildRevenueFile: a closed month may stand in the file as it was handed out, and is left as it is. */
export async function readRevenueFile(buf: ArrayBuffer, units: RevUnit[], months: RevMonth[], have = new Map<string, number>()): Promise<{ months: RevRead[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  let ws: ExcelJS.Worksheet | undefined, at = 0, code = 0, cols: { month: RevMonth; c: number }[] = [];
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
    const h = Array.from({ length: Math.min(60, s.columnCount) }, (_, i) => plain(s.getCell(r, i + 1).value).toLowerCase());
    const c = h.findIndex((x) => /^vertical( code)?$/.test(x));
    if (c < 0) continue;
    ws = s; at = r; code = c + 1;
    for (const m of months) {
      const hit = h.map((x, i) => (x === m.label.toLowerCase() ? i + 1 : 0)).filter(Boolean);
      if (hit.length > 1) return { error: `${m.label} appears in two columns.` };
      if (hit.length) cols.push({ month: m, c: hit[0] });
    }
  }
  if (!ws) return { error: "No row with the heading Vertical Code was found. Please download the template, complete it and upload it." };
  if (!cols.length) return { error: `No month of this year was found in the headings, such as ${months[0]?.label ?? "Apr 2026"}.` };

  const by = new Map(units.flatMap((u) => [[u.code.toLowerCase(), u], [u.name.toLowerCase(), u]] as [string, RevUnit][]));
  const seen = new Map<string, number>(), got = cols.map(() => new Map<string, number>());
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const key = plain(ws.getCell(n, code).value), raw = cols.map(({ c }) => plain(ws!.getCell(n, c).value));
    if (raw.every((x) => !x)) continue;
    if (/^(grand )?total$/i.test(key) || (!key && /^(grand )?total$/i.test(plain(ws.getCell(n, code + 1).value)))) continue;
    const u = by.get(key.toLowerCase());
    if (!u) return { error: key ? `Row ${n}: "${key}" is not a vertical in the system.` : `Row ${n}: enter the vertical code.` };
    if (seen.has(u.id)) return { error: `${unitLabel(u)} is on rows ${seen.get(u.id)} and ${n}. Keep one row for each vertical.` };
    seen.set(u.id, n);
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i].replace(/[,₹\s]/g, "").replace(/^\((.+)\)$/, "-$1");
      if (s === "") continue;
      const v = s === "-" ? 0 : Number(s);
      if (!Number.isFinite(v) || Math.abs(v) > 1e12) return { error: `Row ${n}, ${cols[i].month.label}: "${raw[i]}" is not an amount.` };
      got[i].set(u.id, Math.round(v * 100) / 100);
    }
  }
  const out: RevRead[] = [];
  for (let i = 0; i < cols.length; i++) {
    const { month } = cols[i], g = got[i];
    if (![...g.values()].some((v) => v !== 0)) continue; // an empty month is one not entered yet
    if (month.closed) {
      const other = units.find((u) => Math.abs((g.get(u.id) ?? 0) - (have.get(`${u.id}|${month.id}`) ?? 0)) >= 0.01);
      if (other) return { error: `${month.label} is closed, and the revenue of ${unitLabel(other)} differs from what is recorded. Leave the month empty, or reopen it in Month Close first.` };
      continue;
    }
    if (!month.open) return { error: `${month.label} has figures, but the month has not started.` };
    const rows = units.filter((u) => g.get(u.id)).map((unit) => ({ unit, amount: g.get(unit.id)! }));
    out.push({ month, rows, total: rows.reduce((t, r) => t + r.amount, 0), blank: units.filter((u) => !g.has(u.id)).map(unitLabel) });
  }
  return out.length ? { months: out } : { error: months.some((m) => m.closed) ? "The file does not contain any revenue for a month that is still open." : "The file does not contain any revenue." };
}
