/** The policy list as Excel: one row per policy, amounts in rupees. The app hands
 *  out the file and reads it back. A blank cell never clears what the list has. */
import ExcelJS from "exceljs";

export type Named = { id: string; code: string; name: string };
export type PolicyLists = { units: Named[]; products: Named[]; branches: Named[]; states: string[] };
/** A row as the database takes it (fn_policies_import). n is the Excel row. */
export type PolicyIn = {
  n: number; policy_no: string; client?: string; unit?: string; product?: string; insurer?: string; starts?: string; expires?: string; premium?: number; brokerage?: number;
  type?: "new" | "renewal"; status?: "open" | "renewed" | "lost"; chance?: number; industry?: string; state?: string; branch?: string;
};
/** A policy already in the list, for the download. */
export type PolicyOut = Omit<PolicyIn, "n"> & { client: string };

type Key = Exclude<keyof PolicyIn, "n">;
const COLS: { key: Key; head: string; also: string[]; width: number; must?: boolean; right?: boolean }[] = [
  { key: "policy_no", head: "Policy Number", also: ["policy no", "policy"], width: 24, must: true },
  { key: "client", head: "Client", also: ["client name", "customer", "insured", "insured name"], width: 34, must: true },
  { key: "unit", head: "Vertical", also: ["vertical code", "vertical name"], width: 20, must: true },
  { key: "product", head: "Product", also: ["product name", "line of business"], width: 26 },
  { key: "insurer", head: "Insurer", also: ["insurance company"], width: 22 },
  { key: "starts", head: "Start Date", also: ["inception date", "policy start date"], width: 14 },
  { key: "expires", head: "Expiry Date", also: ["expiry", "end date", "policy expiry date"], width: 14, must: true },
  { key: "premium", head: "Premium (₹)", also: ["premium amount"], width: 18, right: true },
  { key: "brokerage", head: "Brokerage (₹)", also: ["brokerage amount"], width: 18, must: true, right: true },
  { key: "type", head: "New or Renewal", also: ["business type"], width: 16 },
  { key: "status", head: "Renewal Status", also: [], width: 16 },
  { key: "chance", head: "Chance of Renewal (%)", also: ["renewal probability"], width: 22, right: true },
  { key: "industry", head: "Industry", also: [], width: 26 },
  { key: "state", head: "State", also: [], width: 20 },
  { key: "branch", head: "Branch", also: [], width: 18 },
];
export const INDUSTRIES = ["Agri-business", "Automotive", "BFSI", "Education", "Energy & Power", "Hospitality", "Infrastructure & Real Estate", "IT/ITeS", "Logistics & Transport", "Manufacturing", "Pharma & Healthcare", "Retail & Consumer"];
export const MAX_ROWS = 10_000;
const TYPES = { new: "New", renewal: "Renewal" } as const, STATUSES = { open: "Open", renewed: "Renewed", lost: "Lost" } as const;

const NAVY = "FF1C3687", INK = "FF1B2234", GREY = "FF5D6576", FIELD = "FFF3F6FD", HEAD = 5, SPARE = 300;
const hair = { style: "hair" as const, color: { argb: "FFB9C6E4" } }, box = { top: hair, bottom: hair, left: hair, right: hair };
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const headOf = (c: ExcelJS.Cell, v: string, right = false) => { c.value = v; c.fill = fill(NAVY); c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.alignment = { horizontal: right ? "right" : "left", vertical: "middle" }; c.border = box; };

export function buildPolicyFile(lists: PolicyLists, have: PolicyOut[], logo?: Buffer): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Policy list", { views: [{ showGridLines: false, state: "frozen", xSplit: 2, ySplit: HEAD }] });
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 150, height: 36 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  ws.getCell("B1").value = "Policy list"; ws.getCell("B1").font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell("A2").value = "One row for each policy. Amounts in rupees (₹), not lakh or crore. Dates as day-month-year. Columns marked * are required for a new policy.";
  ws.getCell("A3").value = "To update a policy already in FINMIND, enter its policy number and only what has changed. A blank cell keeps the present value.";
  for (const a of ["A2", "A3"]) ws.getCell(a).font = { size: 10, color: { argb: GREY } };
  ws.getRow(HEAD).height = 22;
  COLS.forEach((c, i) => { headOf(ws.getCell(HEAD, i + 1), c.head + (c.must ? " *" : ""), c.right); ws.getColumn(i + 1).width = c.width; });

  const name = (l: Named[], id?: string) => l.find((x) => x.id === id)?.name, date = (d?: string) => (d ? new Date(d + "T00:00:00Z") : undefined);
  const last = HEAD + have.length + SPARE;
  for (let n = HEAD + 1; n <= last; n++) {
    const p = have[n - HEAD - 1];
    COLS.forEach((c, i) => {
      const x = ws.getCell(n, i + 1);
      if (p) {
        const v = c.key === "unit" ? name(lists.units, p.unit) : c.key === "product" ? name(lists.products, p.product) : c.key === "branch" ? name(lists.branches, p.branch)
          : c.key === "starts" || c.key === "expires" ? date(p[c.key]) : c.key === "type" ? p.type && TYPES[p.type] : c.key === "status" ? p.status && STATUSES[p.status] : p[c.key];
        if (v !== undefined && v !== null) x.value = v as any;
      } else if (c.must) x.fill = fill(FIELD);
      x.border = box; x.font = { color: { argb: INK }, bold: c.key === "policy_no" };
      if (c.key === "policy_no") x.numFmt = "@"; // long numbers stay as typed
      if (c.key === "starts" || c.key === "expires") x.numFmt = "dd-mmm-yyyy";
      if (c.key === "premium" || c.key === "brokerage") x.numFmt = "#,##0";
    });
  }

  const ls = wb.addWorksheet("Choices", { views: [{ showGridLines: false, state: "frozen", ySplit: 1 }] });
  const choices: [Key, string, string[], boolean][] = [["unit", "Vertical", lists.units.map((x) => x.name), true], ["product", "Product", lists.products.map((x) => x.name), true], ["type", "New or Renewal", Object.values(TYPES), true],
    ["status", "Renewal Status", Object.values(STATUSES), true], ["industry", "Industry", INDUSTRIES, false], ["state", "State", lists.states, true], ["branch", "Branch", lists.branches.map((x) => x.name), true]];
  choices.forEach(([key, title, vals, strict], i) => {
    headOf(ls.getCell(1, i + 1), title); ls.getColumn(i + 1).width = 28;
    vals.forEach((v, k) => { const x = ls.getCell(k + 2, i + 1); x.value = v; x.border = box; x.font = { color: { argb: INK } }; });
    if (!vals.length) return;
    const col = ws.getColumn(COLS.findIndex((c) => c.key === key) + 1).letter, L = ls.getColumn(i + 1).letter;
    (ws as any).dataValidations.add(`${col}${HEAD + 1}:${col}${last}`, { type: "list", allowBlank: true, formulae: [`Choices!$${L}$2:$${L}$${vals.length + 1}`], showErrorMessage: strict, errorTitle: title, error: "Please select a value from the list." });
  });
  return wb;
}

export const text = (v: any): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") return "result" in v ? text(v.result) : "richText" in v ? v.richText.map((t: any) => t.text).join("").trim() : "text" in v ? text(v.text) : v.error ? String(v.error) : "";
  return String(v).replace(/\s+/g, " ").trim();
};
export const raw = (v: any): any => (v && typeof v === "object" && !(v instanceof Date) && "result" in v ? v.result : v);
export const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)|[*.:₹%]/g, " ").replace(/\s+/g, " ").trim();
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** 31-03-2027, 31/3/27, 31 Mar 2027, 2027-03-31, or an Excel date. Day comes before month. */
export function readDate(v: any): string | null {
  v = raw(v);
  let y = 0, m = 0, d = 0;
  if (v instanceof Date) { const r = new Date(v.getTime() + 500); [y, m, d] = [r.getUTCFullYear(), r.getUTCMonth() + 1, r.getUTCDate()]; }
  else if (typeof v === "number" && v > 20_000 && v < 80_000) { const r = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000); [y, m, d] = [r.getUTCFullYear(), r.getUTCMonth() + 1, r.getUTCDate()]; }
  else {
    const s = text(v).toLowerCase(); let k: RegExpMatchArray | null;
    if ((k = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t ].*)?$/))) [y, m, d] = [+k[1], +k[2], +k[3]];
    else if ((k = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/))) [d, m, y] = [+k[1], +k[2], +k[3]];
    else if ((k = s.match(/^(\d{1,2})[-/. ]?([a-z]{3,9})[-/., ]*(\d{4}|\d{2})$/))) [d, m, y] = [+k[1], MONTHS.indexOf(k[2].slice(0, 3)) + 1, +k[3]];
    else return null;
    if (y < 100) y += 2000;
  }
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

const SHOW = 12;
export async function readPolicyFile(buf: ArrayBuffer, lists: PolicyLists): Promise<{ rows: PolicyIn[] } | { errors: string[] }> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { errors: ["This file could not be read as Excel (.xlsx)."] }; }
  let ws: ExcelJS.Worksheet | undefined, at = 0; const col = new Map<Key, number>();
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount) && !at; r++) {
    const h = Array.from({ length: Math.min(80, s.columnCount) }, (_, i) => norm(text(s.getCell(r, i + 1).value)));
    if (!h.some((x) => x === "policy number" || x === "policy no")) continue;
    ws = s; at = r;
    for (const c of COLS) {
      const names = [norm(c.head), ...c.also], hit = h.map((x, i) => (names.includes(x) ? i + 1 : 0)).filter(Boolean);
      if (hit.length > 1) return { errors: [`The heading ${c.head} appears in two columns. Keep one.`] };
      if (hit.length) col.set(c.key, hit[0]);
    }
  }
  if (!ws) return { errors: ["No row with the heading Policy Number was found. Please download the template, complete it and upload it."] };
  if (col.size < 2) return { errors: ["The file has policy numbers only. Add at least one more column, such as Renewal Status."] };

  const find = (l: Named[]) => { const m = new Map<string, string>(); for (const x of l) { m.set(norm(x.code), x.id); m.set(norm(x.name), x.id); } return m; };
  const units = find(lists.units), products = find(lists.products), branches = find(lists.branches), states = new Map(lists.states.map((s) => [norm(s), s]));
  const errors: string[] = [], rows: PolicyIn[] = [], seen = new Map<string, number>(), facts = new Map<string, { v: string; n: number }>();
  let more = 0; const bad = (n: number, m: string) => { errors.length < SHOW ? errors.push(`Row ${n}: ${m}`) : more++; };

  for (let n = at + 1; n <= ws.rowCount; n++) {
    const cell = (k: Key) => (col.has(k) ? ws!.getCell(n, col.get(k)!) : null), get = (k: Key) => text(cell(k)?.value);
    if (![...col.keys()].some((k) => get(k))) continue;
    const no = get("policy_no");
    if (/^(grand )?total$/i.test(no) || (!no && /^(grand )?total$/i.test(get("client")))) continue;
    if (!no) { bad(n, "enter the policy number."); continue; }
    if (/^\d(\.\d+)?e\+\d+$/i.test(no) || (typeof raw(cell("policy_no")!.value) === "number" && raw(cell("policy_no")!.value) >= 1e15)) { bad(n, `Excel may have changed the last digits of policy number ${no}. Format the column as Text and enter it again.`); continue; }
    if (no.length > 100) { bad(n, "the policy number is longer than 100 characters."); continue; }
    const before = seen.get(no.toLowerCase());
    if (before) { bad(n, `policy ${no} is also on row ${before}. Keep one row for each policy.`); continue; }
    seen.set(no.toLowerCase(), n);
    const p: PolicyIn = { n, policy_no: no };
    for (const k of ["client", "insurer", "industry"] as const) { const v = get(k); if (v.length > (k === "industry" ? 100 : 200)) bad(n, `the ${k} is too long.`); else if (v) p[k] = v; }
    const pick = (k: "unit" | "product" | "branch", m: Map<string, string>, what: string) => { const v = get(k); if (!v) return; const id = m.get(norm(v)); if (id) p[k] = id; else bad(n, `"${v}" is not a ${what} in FINMIND.`); };
    pick("unit", units, "vertical"); pick("product", products, "product"); pick("branch", branches, "branch");
    if (get("state")) { const s = states.get(norm(get("state"))); if (s) p.state = s; else bad(n, `"${get("state")}" is not a state of India.`); }
    for (const [k, what] of [["starts", "start date"], ["expires", "expiry date"]] as const) if (get(k)) { const d = readDate(cell(k)!.value); if (d) p[k] = d; else bad(n, `the ${what} "${get(k)}" is not a date. Enter it as 31-03-2027.`); }
    for (const [k, what] of [["premium", "premium"], ["brokerage", "brokerage"]] as const) if (get(k)) {
      const v = Number(get(k).replace(/[,₹\s]|rs\.?/gi, ""));
      if (!Number.isFinite(v) || v > 1e12) bad(n, `the ${what} "${get(k)}" is not an amount.`); else if (v < 0) bad(n, `the ${what} cannot be negative.`); else p[k] = Math.round(v * 100) / 100;
    }
    if (p.premium && p.brokerage && p.brokerage > p.premium) bad(n, "the brokerage is more than the premium.");
    if (p.starts && p.expires && p.starts > p.expires) bad(n, "the start date is after the expiry date.");
    if (get("type")) { const t = norm(get("type")); if (t === "new" || t === "renewal") p.type = t; else bad(n, `New or Renewal is "${get("type")}". Enter New or Renewal.`); }
    if (get("status")) { const t = norm(get("status")); if (t === "open" || t === "renewed" || t === "lost") p.status = t; else bad(n, `the renewal status is "${get("status")}". Enter Open, Renewed or Lost.`); }
    if (get("chance")) {
      const c = cell("chance")!, s = get("chance"), v = Number(s.replace("%", "")) * (typeof raw(c.value) === "number" && /%/.test(c.numFmt ?? "") ? 100 : 1);
      if (!Number.isFinite(v) || v < 0 || v > 100 || (v > 0 && v < 1)) bad(n, `the chance of renewal is "${s}". Enter a number from 0 to 100, such as 60.`); else p.chance = Math.round(v * 100) / 100;
    }
    // One client in one vertical has one industry, state and branch.
    if (p.client && p.unit) for (const [k, what] of [["industry", "industry"], ["state", "state"], ["branch", "branch"]] as const) {
      const v = p[k]; if (!v) continue;
      const key = `${p.unit}|${p.client.toLowerCase()}|${k}`, f = facts.get(key);
      if (!f) facts.set(key, { v, n }); else if (f.v.toLowerCase() !== v.toLowerCase()) bad(n, `${p.client} has a different ${what} on row ${f.n}.`);
    }
    rows.push(p);
    if (rows.length > MAX_ROWS) return { errors: ["A file can hold up to 10,000 policies. Split it into parts and import each one."] };
  }
  if (more) errors.push(`${more} more ${more === 1 ? "row needs" : "points need"} attention.`);
  return errors.length ? { errors } : rows.length ? { rows } : { errors: ["The file does not contain any policies."] };
}
