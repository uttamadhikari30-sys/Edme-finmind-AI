/** A vertical's revenue plan as Excel: one row per client and product, amounts in rupees. The
 *  app hands out what is on screen and reads the same file back. A blank cell changes nothing. */
import ExcelJS from "exceljs";
import { norm, raw, text } from "@/lib/policies/file";
import { AOP_CONV_THRESHOLD, brokerageBefore, committedBrokerage, isCommitted, paperImpact } from "@/lib/aop/economics";
import { sameName, yearPremium, type PlanLine } from "@/lib/aop/plan-line";
import { readAmount } from "@/lib/amount";

export type Product = { id: string; code: string; name: string };
type Num = "last_year_premium" | "ytd_actual" | "est_dec" | "est_jan" | "est_feb" | "est_mar" | "planned_premium" | "brokerage_pct" | "irdai_pct" | "conversion_pct";
/** A row of an uploaded file. What was blank is left out. n is the Excel row. */
export type FileLine = { n: number; client: string; product_line_id: string; product: string; basis?: "renewal" | "new" } & Partial<Record<Num, number>>;

const NAVY = "FF1C3687", WHITE = "FFFFFFFF", GREY = "FF5D6576", INK = "FF1B2234", GOLD = "FF9A6B00", GOLD_CELL = "FFFFF6DD";
const hair = { style: "hair" as const, color: { argb: "FFB9C6E4" } }, HEAD = 5, ROOM = 60;
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

/** The columns, in order. last, now and next are years, such as FY 2027-28. */
const columns = (last: string, now: string, next: string) => [
  { key: "client", head: "Client", width: 36 }, { key: "product", head: "Product", width: 26 }, { key: "basis", head: "New or Renewal", width: 13 },
  { key: "last_year_premium", head: `Premium ${last}`, width: 18 },
  { key: "ytd_actual", head: `${now} booked Apr to Nov`, width: 18 }, { key: "est_dec", head: `${now} Dec`, width: 16 }, { key: "est_jan", head: `${now} Jan`, width: 16 }, { key: "est_feb", head: `${now} Feb`, width: 16 }, { key: "est_mar", head: `${now} Mar`, width: 16 },
  { key: "year", head: `Premium ${now}`, width: 18 },
  { key: "planned_premium", head: `AOP premium ${next}`, width: 19, plan: true }, { key: "brokerage_pct", head: "Brokerage %", width: 12, plan: true }, { key: "irdai_pct", head: "Consultation Paper %", width: 14, plan: true }, { key: "conversion_pct", head: "Conversion %", width: 13, plan: true },
  { key: "normal", head: "Normal Brokerage", width: 18, plan: true }, { key: "impact", head: "Consultation Paper Impact", width: 18, plan: true }, { key: "brokerage", head: `Committed brokerage ${next}`, width: 20, plan: true },
] as { key: "client" | "product" | "basis" | "year" | Worked | Num; head: string; width: number; plan?: boolean }[];
/** Worked out by the file itself, from the columns before them. Only what counts is in them, so the first two add up to the third. */
type Worked = "normal" | "impact" | "brokerage";
const WORKED: Record<Worked, (l: PlanLine) => number> = { normal: (l) => (isCommitted(l) ? brokerageBefore(l) : 0), impact: (l) => (isCommitted(l) ? paperImpact(l) : 0), brokerage: committedBrokerage };
const worked = (key: string): key is Worked => key in WORKED;
const PCT = new Set(["brokerage_pct", "irdai_pct", "conversion_pct"]);

export function buildPlanFile(o: { vertical: string; years: [string, string, string]; lines: PlanLine[]; products: Product[]; logo?: Buffer }): ExcelJS.Workbook {
  const [last, now, next] = o.years, cols = columns(last, now, next), wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Client plan", { views: [{ showGridLines: false, state: "frozen", xSplit: 2, ySplit: HEAD }] });
  if (o.logo) ws.addImage(wb.addImage({ buffer: o.logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  const put = (at: string, v: string, font: Partial<ExcelJS.Font>) => { ws.getCell(at).value = v; ws.getCell(at).font = font; };
  put("B1", `${o.vertical} · ${next} AOP client plan`, { bold: true, size: 14, color: { argb: NAVY } });
  put("A2", `One row for each client and product. Premium in rupees (₹). Fill the coloured columns for ${next}, then upload the file in AOP Builder. The ${now} figures come from the policy list.`, { size: 10, color: { argb: GREY } });
  put("A3", `New business counts from ${AOP_CONV_THRESHOLD}% conversion. A blank Consultation Paper % is taken from the paper. A blank cell, or a row you leave out, keeps what the plan already has.`, { size: 10, color: { argb: GREY } });
  ws.getRow(HEAD).height = 32;
  cols.forEach((c, i) => {
    const x = ws.getCell(HEAD, i + 1);
    x.value = c.head; x.fill = fill(c.plan ? GOLD : NAVY); x.font = { bold: true, color: { argb: WHITE } }; x.alignment = { horizontal: i > 2 ? "right" : "left", vertical: "middle", wrapText: true };
    ws.getColumn(i + 1).width = c.width;
  });
  const L = (key: string) => ws.getColumn(cols.findIndex((c) => c.key === key) + 1).letter, end = HEAD + o.lines.length + ROOM, name = new Map(o.products.map((p) => [p.id, p.name]));
  for (let n = HEAD + 1; n <= end; n++) {
    const l = o.lines[n - HEAD - 1];
    cols.forEach((c, i) => {
      const x = ws.getCell(n, i + 1);
      if (c.key === "year") x.value = { formula: `SUM(${L("ytd_actual")}${n}:${L("est_mar")}${n})`, result: l ? yearPremium(l) : 0 };
      else if (worked(c.key)) x.value = {
        formula: c.key === "normal" ? `IF(OR(${L("basis")}${n}="Renewal",${L("conversion_pct")}${n}>=${AOP_CONV_THRESHOLD}),${L("planned_premium")}${n}*${L("brokerage_pct")}${n}/100,0)` : c.key === "impact" ? `${L("normal")}${n}*${L("irdai_pct")}${n}/100` : `${L("normal")}${n}+${L("impact")}${n}`,
        result: l ? WORKED[c.key](l) : 0,
      };
      else if (l) x.value = c.key === "product" ? name.get(l.product_line_id) ?? l.product : c.key === "basis" ? (l.basis === "new" ? "New" : "Renewal") : l[c.key];
      x.font = { color: { argb: INK }, bold: c.key === "client" || c.key === "planned_premium" };
      x.border = { top: hair, bottom: hair, left: hair, right: hair };
      if (c.plan) x.fill = fill(GOLD_CELL);
      if (i > 2) x.numFmt = PCT.has(c.key) ? "0.00" : "#,##0;-#,##0;-";
    });
  }
  const foot = ws.getRow(end + 1);
  foot.getCell(1).value = "Total";
  cols.forEach((c, i) => {
    const x = foot.getCell(i + 1);
    if (i > 2 && !PCT.has(c.key)) { x.value = { formula: `SUM(${L(c.key)}${HEAD + 1}:${L(c.key)}${end})`, result: o.lines.reduce((t, l) => t + (c.key === "year" ? yearPremium(l) : worked(c.key) ? WORKED[c.key](l) : (l as any)[c.key]), 0) }; x.numFmt = "#,##0;-#,##0;-"; }
    x.font = { bold: true, color: { argb: NAVY } }; x.border = { top: hair, bottom: hair, left: hair, right: hair };
    if (c.plan) x.fill = fill(GOLD_CELL);
  });
  const list = wb.addWorksheet("Products", { state: "hidden" });
  o.products.forEach((p, i) => (list.getCell(i + 1, 1).value = p.name));
  const pick = (key: string, formulae: string[], what: string) => (ws as any).dataValidations.add(`${L(key)}${HEAD + 1}:${L(key)}${end}`, { type: "list", allowBlank: true, formulae, showErrorMessage: true, errorTitle: what, error: "Choose from the list." });
  if (o.products.length) pick("product", [`Products!$A$1:$A$${o.products.length}`], "Product");
  pick("basis", ['"Renewal,New"'], "New or Renewal");
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}

const SHOW = 12;
/** Reads that file, or any list with the headings Client, Product and Premium. */
export async function readPlanFile(buf: ArrayBuffer, products: Product[], years: [string, string, string]): Promise<{ rows: FileLine[] } | { errors: string[] }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { errors: ["This file could not be read as Excel (.xlsx)."] }; }
  const cols = columns(...years).filter((c) => c.key !== "year" && !worked(c.key));
  const also: Record<string, string[]> = { client: ["client name", "customer"], product: ["product name", "product code"], basis: ["basis", "business type"], planned_premium: ["aop premium", "planned premium", "premium"], brokerage_pct: ["brokerage", "brokerage percent"], irdai_pct: ["consultation paper", "irdai"], conversion_pct: ["conversion"] };
  let ws: ExcelJS.Worksheet | undefined, at = 0; const col = new Map<string, number>();
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
    const h = Array.from({ length: Math.min(60, s.columnCount) }, (_, i) => norm(text(s.getCell(r, i + 1).value)));
    if (!["client", ...also.client].some((x) => h.includes(x)) || !["product", ...also.product].some((x) => h.includes(x))) continue;
    ws = s; at = r;
    for (const c of cols) { const i = h.findIndex((x) => x !== "" && (x === norm(c.head) || also[c.key]?.includes(x))); if (i >= 0) col.set(c.key, i + 1); }
  }
  if (!ws) return { errors: ["No row with the headings Client and Product was found. Please use Download Excel for the template."] };
  if (!cols.some((c) => c.plan && col.has(c.key))) return { errors: [`The file has no column for ${years[2]}, such as AOP premium ${years[2]}.`] };

  const code = new Map(products.flatMap((p) => [[norm(p.code), p], [norm(p.name), p]] as [string, Product][])), seen = new Map<string, number>(), errors: string[] = [], rows: FileLine[] = [];
  let more = 0; const bad = (n: number, m: string) => { errors.length < SHOW ? errors.push(`Row ${n}: ${m}`) : more++; };
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const get = (k: string) => (col.has(k) ? text(ws!.getCell(n, col.get(k)!).value) : "");
    const client = get("client"), given = get("product");
    if (/^(grand )?total$/i.test(client) || (!client && !given)) continue;
    if (!client || !given) { bad(n, client ? "choose the product." : "enter the client."); continue; }
    if (client.length > 200) { bad(n, "the client name is longer than 200 characters."); continue; }
    const p = code.get(norm(given));
    if (!p) { bad(n, `"${given}" is not a product in the system.`); continue; }
    const key = `${sameName(client)}|${p.id}`, before = seen.get(key);
    if (before) { bad(n, `${client} has ${p.name} on row ${before} as well. Keep one row for each client and product.`); continue; }
    seen.set(key, n);
    const l: FileLine = { n, client, product_line_id: p.id, product: p.code }, type = norm(get("basis"));
    if (type) { if (type === "new" || type === "renewal") l.basis = type; else bad(n, `New or Renewal is "${get("basis")}". Enter New or Renewal.`); }
    for (const c of cols.slice(3)) {
      const s = get(c.key); if (!s) continue;
      const cell = ws.getCell(n, col.get(c.key)!), pct = PCT.has(c.key);
      const v = pct ? Number(s.replace("%", "").replace("−", "-")) * (typeof raw(cell.value) === "number" && /%/.test(cell.numFmt ?? "") ? 100 : 1) : readAmount(s);
      if (v === null || !Number.isFinite(v) || v > (pct ? 100 : 1e12) || v < (c.key === "irdai_pct" ? -100 : 0)) { bad(n, `${c.head} is "${s}". Enter ${pct ? "a percentage, such as 12.5" : "an amount in rupees"}.`); continue; }
      l[c.key as Num] = Math.round(v * 100) / 100;
    }
    rows.push(l);
    if (rows.length > 2000) return { errors: ["A plan can hold up to 2,000 lines."] };
  }
  if (more) errors.push(`${more} more ${more === 1 ? "point needs" : "points need"} attention.`);
  return errors.length ? { errors } : rows.length ? { rows } : { errors: ["The file does not contain any clients."] };
}
