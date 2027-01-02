/** This year's AOP as Excel: one row per vertical and account, one column per month, in rupees.
 *  The app hands out the file and reads the same file back. */
import ExcelJS from "exceljs";
import { raw, text } from "@/lib/policies/file";
import { readAmount } from "@/lib/amount";
import { unitLabel } from "@/lib/scope";

export type AopUnit = { id: string; code: string; name: string };
export type AopAccount = { code: string; name: string; type: "revenue" | "expense" };
/** unit is null for a cost that belongs to no single vertical. Twelve months, April first. */
export type AopFileLine = { unit: string | null; account: string; m: number[] };
export type AopFileRead = { lines: AopFileLine[]; revenue: number; cost: number; units: { name: string; revenue: number; cost: number }[]; /** Verticals with cost and no revenue, or the other way round. */ partial: string[]; /** Rows given for the year only, spread evenly. */ spread: number };

export const COMPANY = { code: "COMPANY", name: "Not charged to a vertical" };
const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF5D6576", INK = "FF1B2234", FIELD = "FFF3F6FD", TINT = "FFE4ECFB";
const hair = { style: "hair" as const, color: { argb: "FFB9C6E4" } }, HEAD = 6, FIXED = 5;
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
/** "Apr 2026" to "Mar 2027" for FY 2026-27. */
export const monthsOf = (fy: string) => MONTHS.map((m, i) => `${m} ${Number(fy.slice(3, 7)) + (i > 8 ? 1 : 0)}`);

/** have: what was loaded before, so that a later file starts from it. */
export function buildAopFile(fy: string, units: AopUnit[], accounts: AopAccount[], have: AopFileLine[], logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook(), months = monthsOf(fy);
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("AOP", { views: [{ showGridLines: false, state: "frozen", xSplit: FIXED, ySplit: HEAD }] });
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  const put = (at: string, v: string, font: Partial<ExcelJS.Font>) => { ws.getCell(at).value = v; ws.getCell(at).font = font; };
  put("D1", `AOP by month · ${fy}`, { bold: true, size: 14, color: { argb: NAVY } });
  put("A3", "Enter the AOP of each vertical and account in rupees (₹), not lakh or crore. Leave a row empty where there is nothing.", { size: 10, color: { argb: GREY } });
  put("A4", `Where only the year is known, type it in the Year column and leave the months empty: it is spread evenly. ${COMPANY.code} is for cost that belongs to no single vertical.`, { size: 10, color: { argb: GREY } });
  ws.getRow(HEAD).height = 22;
  ["Vertical Code", "Vertical", "Account Code", "Account", "Type", ...months, "Year"].forEach((h, i) => {
    const c = ws.getCell(HEAD, i + 1);
    c.value = h; c.fill = fill(NAVY); c.font = { bold: true, color: { argb: WHITE } }; c.alignment = { horizontal: i >= FIXED ? "right" : "left", vertical: "middle" };
  });
  const L = (n: number) => ws.getColumn(n).letter, first = FIXED + 1, last = FIXED + 12, year = last + 1, at = new Map(have.map((l) => [`${l.unit}|${l.account}`, l.m]));
  const rows = [...units.flatMap((u) => accounts.map((a) => ({ id: u.id as string | null, code: u.code, name: u.name, a }))), ...accounts.filter((a) => a.type === "expense").map((a) => ({ id: null, ...COMPANY, a }))];
  rows.forEach((r, i) => {
    const n = HEAD + 1 + i, m = at.get(`${r.id}|${r.a.code}`);
    [r.code, r.name, r.a.code, r.a.name, r.a.type === "revenue" ? "Revenue" : "Cost"].forEach((v, k) => (ws.getCell(n, k + 1).value = v));
    for (let k = 0; k < 12; k++) { const c = ws.getCell(n, first + k); if (m?.[k]) c.value = m[k]; }
    ws.getCell(n, year).value = { formula: `SUM(${L(first)}${n}:${L(last)}${n})`, result: m?.reduce((t, v) => t + v, 0) ?? 0 };
    for (let c = 1; c <= year; c++) {
      const x = ws.getCell(n, c);
      x.border = { top: hair, bottom: hair, left: hair, right: hair }; x.font = { color: { argb: INK }, bold: c === year || c === 2 };
      if (r.a.type === "revenue" && c <= FIXED) x.fill = fill(TINT);
      if (c > FIXED) { x.numFmt = "#,##0;-#,##0;-"; if (c < year) x.fill = fill(FIELD); }
    }
  });
  const end = HEAD + rows.length;
  (["Revenue", "Cost"] as const).forEach((type, k) => {
    const n = end + 1 + k;
    ws.getCell(n, 2).value = `Total ${type.toLowerCase()}`;
    for (let c = first; c <= year; c++) ws.getCell(n, c).value = { formula: `SUMIF($E$${HEAD + 1}:$E$${end},"${type}",${L(c)}$${HEAD + 1}:${L(c)}$${end})`, result: rows.reduce((t, r) => { const m = at.get(`${r.id}|${r.a.code}`); return t + (m && (r.a.type === "revenue") === (type === "Revenue") ? (c === year ? m.reduce((s, v) => s + v, 0) : m[c - first]) : 0); }, 0) };
    for (let c = 1; c <= year; c++) { const x = ws.getCell(n, c); x.border = { top: hair, bottom: hair, left: hair, right: hair }; x.font = { bold: true, color: { argb: NAVY } }; if (c > FIXED) x.numFmt = "#,##0;-#,##0;-"; }
  });
  [14, 24, 14, 24, 10, ...Array(12).fill(15), 17].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: end, column: FIXED } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

/** A heading as text, with "Apr-26", "April 2026" or an Excel date read as "apr 2026". */
function heading(v: any): string {
  const d = raw(v), s = d instanceof Date ? "" : text(v).toLowerCase(), m = s.match(/^([a-z]{3,9})[-'’ ./]*(\d{4}|\d{2})$/);
  if (d instanceof Date) return `${MONTHS[(d.getUTCMonth() + 9) % 12]} ${d.getUTCFullYear()}`.toLowerCase();
  return m && MONTHS.some((x) => x.toLowerCase() === m[1].slice(0, 3)) ? `${m[1].slice(0, 3)} ${m[2].length === 2 ? `20${m[2]}` : m[2]}` : s;
}

/** Twelve equal parts of a yearly amount that add up to it exactly. */
const evenly = (v: number) => { const part = Math.floor((v / 12) * 100) / 100; return Array.from({ length: 12 }, (_, i) => (i < 11 ? part : Math.round((v - part * 11) * 100) / 100)); };

export async function readAopFile(buf: ArrayBuffer, fy: string, units: AopUnit[], accounts: AopAccount[]): Promise<AopFileRead | { error: string }> {
  const wb = new ExcelJS.Workbook(), months = monthsOf(fy);
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  let ws: ExcelJS.Worksheet | undefined, at = 0, unitCol = 0, accountCol = 0, yearCol = 0, cols: number[] = [];
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
    const h = Array.from({ length: Math.min(60, s.columnCount) }, (_, i) => heading(s.getCell(r, i + 1).value)), find = (re: RegExp) => h.findIndex((x) => re.test(x)) + 1;
    const u = find(/^vertical( code)?$/), a = find(/^account( code)?$/);
    if (!u || !a) continue;
    ws = s; at = r; unitCol = u; accountCol = a; yearCol = find(/^(year|total|full year)$/);
    for (const m of months) {
      const hit = h.map((x, i) => (x === m.toLowerCase() ? i + 1 : 0)).filter(Boolean);
      if (hit.length > 1) return { error: `${m} appears in two columns.` };
      cols.push(hit[0] ?? 0);
    }
  }
  if (!ws) return { error: "No row with the headings Vertical Code and Account Code was found. Please download the template, complete it and upload it." };
  const missing = months.filter((_, i) => !cols[i]);
  if (missing.length && (missing.length < 12 || !yearCol)) return { error: `The file needs one column for each month of ${fy}. ${missing.length > 3 ? `${missing.length} months are` : `${missing.join(", ")} ${missing.length > 1 ? "are" : "is"}`} missing.` };

  const unitBy = new Map(units.flatMap((u) => [[u.code.toLowerCase(), u], [u.name.toLowerCase(), u]] as [string, AopUnit][])), accountBy = new Map(accounts.flatMap((a) => [[a.code.toLowerCase(), a], [a.name.toLowerCase(), a]] as [string, AopAccount][]));
  const seen = new Map<string, number>(), lines: AopFileLine[] = [], by = new Map<string | null, { revenue: number; cost: number }>();
  let spread = 0;
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const key = text(ws.getCell(n, unitCol).value), account = text(ws.getCell(n, accountCol).value), cells = cols.map((c) => (c ? text(ws!.getCell(n, c).value) : "")), typed = yearCol ? ws.getCell(n, yearCol).value : null;
    // A formula in the Year column only repeats the months. A figure typed over it is the year itself.
    const whole = typed && typeof typed === "object" && ("formula" in typed || "sharedFormula" in typed) ? "" : text(typed);
    if (cells.every((x) => !x) && !whole) continue;
    if (!account && (!key || /^(grand )?total/i.test(key))) continue;
    const unit = key.toLowerCase() === COMPANY.code.toLowerCase() || key.toLowerCase() === COMPANY.name.toLowerCase() ? null : unitBy.get(key.toLowerCase()), acc = accountBy.get(account.toLowerCase());
    if (unit === undefined) return { error: key ? `Row ${n}: "${key}" is not a vertical in the system.` : `Row ${n}: enter the vertical code, or ${COMPANY.code} for cost that belongs to no single vertical.` };
    if (!acc) return { error: account ? `Row ${n}: "${account}" is not an income or expense account in the system.` : `Row ${n}: enter the account code.` };
    if (!unit && acc.type === "revenue") return { error: `Row ${n}: revenue needs a vertical.` };
    const where = `${unit?.id ?? null}|${acc.code}`;
    if (seen.has(where)) return { error: `${unit ? unitLabel(unit) : COMPANY.name}, ${acc.name} is on rows ${seen.get(where)} and ${n}. Keep one row for each vertical and account.` };
    seen.set(where, n);
    const amounts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const v = cells[i] === "-" ? 0 : readAmount(cells[i]);
      if (v === null || v < 0 || v > 1e12) return { error: `Row ${n}, ${months[i]}: "${cells[i]}" is not an amount of zero or more.` };
      amounts.push(v);
    }
    const sum = amounts.reduce((t, v) => t + v, 0), year = whole ? readAmount(whole) : null;
    if (whole && (year === null || year < 0 || year > 1e13)) return { error: `Row ${n}, Year: "${whole}" is not an amount of zero or more.` };
    if (year && sum && Math.abs(year - sum) > 12) return { error: `Row ${n}: the months add up to ${Math.round(sum).toLocaleString("en-IN")} and the Year column says ${Math.round(year).toLocaleString("en-IN")}.` };
    if (year && !sum) spread++;
    const m = sum || !year ? amounts : evenly(year), t = by.get(unit?.id ?? null) ?? { revenue: 0, cost: 0 };
    if (!sum && !year) continue;
    lines.push({ unit: unit?.id ?? null, account: acc.code, m });
    t[acc.type === "revenue" ? "revenue" : "cost"] += m.reduce((s, v) => s + v, 0);
    by.set(unit?.id ?? null, t);
  }
  if (!lines.length) return { error: "The file does not contain any AOP figures." };
  const list = [...units.map((u) => ({ id: u.id as string | null, name: unitLabel(u) })), { id: null, name: COMPANY.name }].filter((u) => by.has(u.id)).map((u) => ({ id: u.id, name: u.name, ...by.get(u.id)! }));
  const revenue = list.reduce((t, u) => t + u.revenue, 0), cost = list.reduce((t, u) => t + u.cost, 0);
  // Worth pointing out only when the file has both kinds.
  const partial = revenue && cost ? list.filter((u) => u.id && (!u.revenue || !u.cost)).map((u) => `${u.name} has no ${u.revenue ? "cost" : "revenue"}`) : [];
  return { lines, revenue, cost, units: list.map(({ id: _, ...u }) => u), partial, spread };
}
