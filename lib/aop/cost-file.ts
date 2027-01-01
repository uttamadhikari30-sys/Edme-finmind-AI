/** A vertical's cost plan as Excel: one row per role or cost head, amounts in rupees. The app
 *  hands out what is on screen and reads the same file back. A blank cell changes nothing. */
import ExcelJS from "exceljs";
import { norm, text } from "@/lib/policies/file";
import { readAmount } from "@/lib/amount";
import { MONTH_NAMES } from "@/lib/aop/months";
import type { CostLine, FileCost } from "@/lib/aop/cost-line";

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF5D6576", INK = "FF1B2234", GOLD = "FF9A6B00", GOLD_CELL = "FFFFF6DD";
const hair = { style: "hair" as const, color: { argb: "FFB9C6E4" } }, HEAD = 5, ROOM = 40, MOST = 500;
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const TYPE = { hiring: "Hiring", direct: "Direct cost" };

type Num = "headcount" | "ctc_fixed" | "ctc_variable" | "amount";
const COLS: { key: "category" | "label" | "start_month" | "cost" | Num; head: string; width: number; also: string[] }[] = [
  { key: "category", head: "Type", width: 14, also: ["category", "cost type"] },
  { key: "label", head: "Role or Cost Head", width: 42, also: ["label", "role", "cost head", "expense head", "role / label"] },
  { key: "headcount", head: "Head Count", width: 12, also: ["headcount", "heads"] },
  { key: "start_month", head: "Joining Month", width: 15, also: ["joining", "month of joining", "joining date", "date of joining", "start month"] },
  { key: "ctc_fixed", head: "Fixed CTC", width: 17, also: ["fixed", "ctc"] },
  { key: "ctc_variable", head: "Variable CTC", width: 17, also: ["variable"] },
  { key: "amount", head: "Annual Amount", width: 18, also: ["amount"] },
  { key: "cost", head: "Cost in the Year", width: 19, also: [] },
];
const HIRING: Num[] = ["headcount", "ctc_fixed", "ctc_variable"], LEFT = ["category", "label", "start_month"];

const SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));
/** "Oct", "October 2027", Oct-27 or a date, as its place in the year of the plan, April being 1. A month of another year is none. */
export function readMonth(s: string, fy?: string): number | null {
  const day = /^(\d{4})-(\d{2})-\d{2}$/.exec(s), word = /^([a-z]{3,9})\.?[ ,'/-]*(\d{4}|\d{2})?$/i.exec(s), from = Number(fy?.slice(3, 7)) || 0;
  const at = day ? (Number(day[2]) + 8) % 12 : word ? MONTH_NAMES.findIndex((m) => m.toLowerCase().startsWith(word[1].toLowerCase()) || (m === "September" && /^sept$/i.test(word[1]))) : -1;
  const year = day ? Number(day[1]) : word?.[2] ? Number(word[2]) % 100 + 2000 : 0;
  return at < 0 || (year && from && year !== from + (at > 8 ? 1 : 0)) ? null : at + 1;
}

export function buildCostFile(o: { vertical: string; fy: string; lines: CostLine[]; logo?: Buffer }): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Cost plan", { views: [{ showGridLines: false, state: "frozen", xSplit: 2, ySplit: HEAD }] });
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  const put = (at: string, v: string, font: Partial<ExcelJS.Font>) => { ws.getCell(at).value = v; ws.getCell(at).font = font; };
  put("C1", `${o.vertical} · ${o.fy} AOP cost plan`, { bold: true, size: 14, color: { argb: NAVY } });
  put("A2", "One row for each role to be hired and each direct cost, in rupees (₹). Hiring: fill Head Count, Joining Month and the yearly CTC of one person. Direct cost: fill Annual Amount.", { size: 10, color: { argb: GREY } });
  put("A3", "Cost in the Year is worked out for you; new hiring costs from the joining month to March. Upload the file in AOP Builder. A blank cell, or a row you leave out, keeps what the plan already has.", { size: 10, color: { argb: GREY } });
  ws.getRow(HEAD).height = 26;
  COLS.forEach((c, i) => {
    const x = ws.getCell(HEAD, i + 1);
    x.value = c.head; x.fill = fill(c.key === "cost" ? NAVY : GOLD); x.font = { bold: true, color: { argb: WHITE } }; x.alignment = { horizontal: LEFT.includes(c.key) ? "left" : "right", vertical: "middle", wrapText: true };
    ws.getColumn(i + 1).width = c.width;
  });
  const L = (key: string) => ws.getColumn(COLS.findIndex((c) => c.key === key) + 1).letter, end = HEAD + o.lines.length + ROOM, at = (key: string) => `${L(key)}${HEAD + 1}:${L(key)}${end}`;
  for (let n = HEAD + 1; n <= end; n++) {
    const l = o.lines[n - HEAD - 1];
    COLS.forEach((c, i) => {
      const x = ws.getCell(n, i + 1);
      if (c.key === "cost") x.value = { formula: `IF(${L("category")}${n}="${TYPE.hiring}",${L("headcount")}${n}*(${L("ctc_fixed")}${n}+${L("ctc_variable")}${n})*(13-IFERROR(MATCH(LEFT(${L("start_month")}${n},3),{${SHORT.map((m) => `"${m}"`).join(",")}},0),1))/12,${L("amount")}${n})`, result: l?.amount ?? 0 };
      else if (l) x.value = c.key === "category" ? TYPE[l.category] : c.key === "label" ? l.label : c.key === "start_month" ? (l.category === "hiring" ? MONTH_NAMES[l.start_month - 1] : null) : HIRING.includes(c.key) === (l.category === "hiring") ? l[c.key] : null;
      x.font = { color: { argb: INK }, bold: c.key === "label" || c.key === "cost" };
      x.border = { top: hair, bottom: hair, left: hair, right: hair };
      if (c.key !== "cost") x.fill = fill(GOLD_CELL);
      if (!LEFT.includes(c.key)) x.numFmt = "#,##0;-#,##0;-";
    });
  }
  const foot = ws.getRow(end + 1);
  foot.getCell(1).value = "Total";
  COLS.forEach((c, i) => {
    const x = foot.getCell(i + 1);
    if (c.key === "headcount" || c.key === "cost") { x.value = { formula: `SUM(${at(c.key)})`, result: o.lines.reduce((t, l) => t + (c.key === "cost" ? l.amount : l.headcount), 0) }; x.numFmt = "#,##0;-#,##0;-"; }
    x.font = { bold: true, color: { argb: NAVY } }; x.border = { top: hair, bottom: hair, left: hair, right: hair };
  });
  const rule = (key: string, v: object) => (ws as any).dataValidations.add(at(key), { allowBlank: true, showErrorMessage: true, ...v });
  rule("category", { type: "list", formulae: [`"${TYPE.hiring},${TYPE.direct}"`], errorTitle: "Type", error: "Choose from the list." });
  rule("start_month", { type: "list", formulae: [`"${MONTH_NAMES.join(",")}"`], errorTitle: "Joining Month", error: "Choose the month from the list." });
  rule("headcount", { type: "whole", operator: "greaterThanOrEqual", formulae: [0], errorTitle: "Head Count", error: "Enter a whole number." });
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

const SHOW = 12;
/** Reads that file, or any list with the headings Type and Role or Cost Head, for the AOP of a year. */
export async function readCostFile(buf: ArrayBuffer, fy?: string): Promise<{ rows: FileCost[] } | { errors: string[] }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { errors: ["This file could not be read as Excel (.xlsx)."] }; }
  let ws: ExcelJS.Worksheet | undefined, at = 0; const col = new Map<string, number>();
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
    const h = Array.from({ length: Math.min(40, s.columnCount) }, (_, i) => norm(text(s.getCell(r, i + 1).value))), of = (k: string) => { const c = COLS.find((x) => x.key === k)!; return h.findIndex((x) => x !== "" && (x === norm(c.head) || c.also.includes(x))); };
    if (of("category") < 0 || of("label") < 0) continue;
    ws = s; at = r;
    for (const c of COLS) if (c.key !== "cost" && of(c.key) >= 0) col.set(c.key, of(c.key) + 1);
  }
  if (!ws) return { errors: ["No row with the headings Type and Role or Cost Head was found. Please use Download Excel for the template."] };

  const errors: string[] = [], rows: FileCost[] = [];
  let more = 0; const bad = (n: number, m: string) => { errors.length < SHOW ? errors.push(`Row ${n}: ${m}`) : more++; };
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const get = (k: string) => (col.has(k) ? text(ws!.getCell(n, col.get(k)!).value) : "");
    const type = norm(get("category")), label = get("label"), typed = [...HIRING, "amount" as const].filter((k) => get(k));
    if ([type, norm(label)].some((x) => /^(grand )?total$/.test(x)) || (!type && !label && !typed.length)) continue;
    const category = /^(new )?hir(ing|e)$/.test(type) ? "hiring" : /^direct( costs?)?$/.test(type) ? "direct" : null;
    if (!category) { bad(n, type ? `Type is "${get("category")}". Enter Hiring or Direct cost.` : "choose the type, Hiring or Direct cost."); continue; }
    if (!label) { bad(n, category === "hiring" ? "enter the role." : "enter the cost head."); continue; }
    if (label.length > 200) { bad(n, "the name is longer than 200 characters."); continue; }
    const row: FileCost = { n, category, label }, joins = get("start_month");
    if (joins && category === "hiring") {
      const m = readMonth(joins, fy);
      if (m) row.start_month = m; else bad(n, `Joining Month is "${joins}". Enter a month${fy ? ` of ${fy}` : ""}, such as October.`);
    }
    for (const k of typed) {
      const s = get(k), v = readAmount(s), head = COLS.find((c) => c.key === k)!.head;
      if (v === null || v < 0 || v > 1e12 || (k === "headcount" && (!Number.isInteger(v) || v > 1e5))) { bad(n, `${head} is "${s}". Enter ${k === "headcount" ? "a whole number" : "an amount in rupees"}.`); continue; }
      if (HIRING.includes(k) === (category === "hiring")) row[k] = v;
      else if (v) bad(n, category === "hiring" ? `${head} is for a direct cost. For hiring, fill Head Count and the CTC.` : `${head} is for hiring. For a direct cost, fill Annual Amount.`);
    }
    rows.push(row);
    if (rows.length > MOST) return { errors: [`A cost plan can hold up to ${MOST} lines.`] };
  }
  if (more) errors.push(`${more} more ${more === 1 ? "point needs" : "points need"} attention.`);
  return errors.length ? { errors } : rows.length ? { rows } : { errors: ["The file does not contain any costs."] };
}
