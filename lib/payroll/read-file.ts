/** Reads the payroll workbook back into the amounts of the page. Rows go by vertical code, columns by their headings. Nothing is stored. */
import ExcelJS from "exceljs";
import { grouped } from "@/lib/amount";
import { monthOf } from "@/lib/dept-costs/actual-file";
import { monthLabel, monthsLabel, sheetKey, uploadFrom } from "@/lib/dept-costs/model";
import { paise, plain, text } from "@/lib/dept-costs/import-file";
import { headings } from "@/lib/dept-costs/one-sheet";
import { figures, monthKeys, put, putToDate, restKey, type Part, type PayrollYear, type Typed } from "./model";

const YTD = "ytd", isMonth = (period: string) => / M\d\d$/.test(period);
const clean = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** "Apr 2026" also for a heading that Excel turned into a date. */
const heading = (v: unknown) => { const x = plain(v); return x instanceof Date ? monthLabel(`FY ${x.getUTCFullYear() - (x.getUTCMonth() < 3 ? 1 : 0)}-00`, ((x.getUTCMonth() + 9) % 12) + 1) : text(v); };

/** `actual`: the file of the actual, of which only the months count. A month that is empty in the file stays as it is. */
export async function readPayroll(buf: ArrayBuffer, d: PayrollYear, actual = false): Promise<{ typed: Typed; note: string } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }
  const f = figures(d), months = Array.from({ length: 12 }, (_, i) => i + 1), ended = new Set(monthKeys(d));
  // What each heading stands for.
  const periods: [RegExp, string][] = [
    ...(actual ? [] : [[/^ytd\b/, YTD],
      [new RegExp(`^(aop )?${clean(d.fy)}( aop)?\\b(?! to)`), d.fy], [new RegExp(`^(aop )?${clean(d.next)}( aop)?\\b`), d.next], [new RegExp(`^${clean(headings(d.fy, d.next, d.last).rest)}\\b(?! \\d)`), restKey(d.fy)]] as [RegExp, string][]),
    ...months.map((m): [RegExp, string] => [new RegExp(`^${clean(monthLabel(d.fy, m))}\\b`), sheetKey(d.fy, m)]),
  ];
  const rows = new Map(d.rows.flatMap((r) => [r.code, r.name].filter(Boolean).map((k) => [clean(k), r.id] as const)));
  let typed: Typed = {};
  const cells: { id: string; period: string; part: Part; v: number }[] = [], others = new Set<string>(), ahead = new Set<string>();
  const skipped = new Set<string>(), unknown = new Set<string>(), toDate: { id: string; name: string; part: Part; v: number }[] = [];

  for (const ws of wb.worksheets) {
    // The row with the words "Fixed Pay", and above it the period of each group of columns.
    let at = 0;
    for (let r = 1; r <= Math.min(20, ws.rowCount) && !at; r++) for (let c = 1; c <= Math.min(80, ws.columnCount); c++) if (/^fixed( pay| ctc)?$/.test(clean(text(ws.getCell(r, c).value)))) { at = r; break; }
    if (!at) continue;
    const cols: { c: number; period: string; part: Part }[] = [];
    for (let c = 1, period = ""; c <= Math.min(80, ws.columnCount); c++) {
      const top = at > 1 ? clean(heading(ws.getCell(at - 1, c).value)) : "", part = clean(text(ws.getCell(at, c).value));
      if (top) period = periods.find(([re]) => re.test(top))?.[1] ?? "";
      const year = top && !period && at > 1 ? monthOf(ws.getCell(at - 1, c).value)?.fy : null;
      if (year && year !== d.fy) others.add(year);
      if (period && /^(fixed|variable)( pay| ctc)?$/.test(part)) cols.push({ c, period, part: part.startsWith("fixed") ? "fixed" : "variable" });
    }
    for (let n = at + 1; n <= ws.rowCount; n++) {
      const name = [1, 2].map((c) => text(ws.getCell(n, c).value)), id = name.map((x) => rows.get(clean(x))).find(Boolean);
      if (!id) { if (!name.some((x) => /^(grand )?total$/i.test(x)) && cols.some(({ c }) => Number(plain(ws.getCell(n, c).value)) > 0)) unknown.add(name.filter(Boolean).join(" ") || `row ${n}`); continue; }
      for (const { c, period, part } of cols) {
        const raw = text(ws.getCell(n, c).value).replace(/[,₹\s]/g, "");
        if (raw === "" && (period === restKey(d.fy) || period === YTD)) continue; // left to the estimate, and to the months
        const v = raw === "" || raw === "-" ? 0 : Number(raw);
        if (!Number.isFinite(v) || v < 0 || v > 1e12) return { error: `${ws.name}, row ${n}: "${text(ws.getCell(n, c).value)}" is not a valid amount.` };
        cells.push({ id, period, part, v: paise(v) });
        // The year to date is the sum of the months, unless an amount was typed over the formula.
        if (period === YTD && !ws.getCell(n, c).formula) toDate.push({ id, name: name.filter(Boolean).join(" "), part, v: paise(v) });
      }
    }
  }
  if (unknown.size) return { error: `The file names ${[...unknown].slice(0, 3).join(", ")}${unknown.size > 3 ? ` and ${unknown.size - 3} more` : ""}, which ${unknown.size > 1 ? "are" : "is"} not in the system. Use the codes of Download Excel.` };
  const filled = new Set(cells.filter((x) => x.v > 0).map((x) => x.period)), list = (periods: Iterable<string>) => [...periods].map((k) => Number(k.slice(-2))).sort((a, b) => a - b);
  if (others.size && !(actual ? filled.size : cells.length)) return { error: `The file has the months of ${[...others].join(" and ")}, and ${d.fy} is open. Select the year of the file first.` };
  if (actual ? !filled.size : !cells.length) return { error: `No payroll amounts were found. Use ${actual ? "Download Template" : "Download Excel for the template"}.` };
  for (const { id, period, part, v } of cells) {
    if (period === YTD || (isMonth(period) && !filled.has(period))) continue; // an empty month stays as it is
    if (isMonth(period) && !ended.has(period)) ahead.add(period);
    else if (Math.abs(v - f.pay(period, id)[part]) < 0.5) continue;
    else if (d.shut[period]) skipped.add(period);
    else typed = put(typed, period, id, part, v);
  }
  const early = list(ahead);
  if (early.length && early.length === filled.size) return { error: `${monthsLabel(d.fy, early)} ${early.length > 1 ? "have" : "has"} not ended yet. ${monthLabel(d.fy, early[0])} can be uploaded from ${uploadFrom(d.fy, early[0])}.` };
  // That amount goes into the months, as on the page. Where the file changes the months themselves, they decide.
  for (const { id, name, part, v } of toDate) {
    if (Math.abs(v - f.of.ytd(id)[part]) < 0.5 || Object.keys(typed).some((p) => isMonth(p) && typed[p][id]?.[part] !== undefined)) continue;
    const r = putToDate(d, typed, id, part, v);
    if ("least" in r) return { error: `${name}: ₹${grouped(r.least)} of the year to date is in months that are frozen or closed, so the amount cannot be lower.` };
    typed = r.typed;
  }
  const shut = [...skipped], closed = list(shut.filter(isMonth));
  return { typed, note: ["The file has been read.", closed.length ? `${monthsLabel(d.fy, closed)} ${closed.length > 1 ? "are frozen or closed and stay as they are" : "is frozen or closed and stays as it is"}.` : "", early.length ? `${monthsLabel(d.fy, early)} ${early.length > 1 ? "have" : "has"} not ended yet and ${early.length > 1 ? "are" : "is"} left out.` : "", ...shut.filter((k) => !isMonth(k)).map((k) => `The AOP of ${k.slice(0, 10)} stays as it is: ${d.shut[k]}`)].filter(Boolean).join(" ") };
}
