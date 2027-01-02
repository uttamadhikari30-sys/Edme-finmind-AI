/** Reads a department's own Excel for one sheet: the file from Download Excel, or any
 *  list with the headings Vendor Name, Expense Head and Cost. Nothing is stored. */
import ExcelJS from "exceljs";
import { baseDept, monthLabel, monthName, sheetLabel, unitOf, type Line, type SheetId, type Vertical } from "@/lib/dept-costs/model";
import { REST_HEAD } from "@/lib/dept-costs/one-sheet";
import { fixedCharge } from "@/lib/dept-costs/sheet-edit";
import { chargeOf, DEPT, paise, plain, text } from "@/lib/dept-costs/import-file";
import { labelParts } from "@/lib/scope";

/** One row of the file, with an amount per month asked for (one for an AOP). null = left blank. */
export type FileRow = Omit<Line, "amount_inr"> & { amounts: (number | null)[]; /** This year: the actual to date, and the months left. */ ytd: number | null; left: number | null };

export async function readDeptSheet(buf: ArrayBuffer, o: { department: SheetId; fy: string; months: number[]; verticals: Vertical[] }): Promise<{ rows: FileRow[]; ignored: number; /** Headings of these two columns, such as "ytd nov 2026 actual" and "jfm". */ ytdHead: string | null; leftHead: string | null } | { error: string }> {
  const { department, fy, months, verticals } = o, actual = months[0] > 0, own = fixedCharge(department), unit = verticals.find((v) => v.id === unitOf(department))?.name ?? "this vertical";
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { return { error: "This file could not be read as Excel (.xlsx)." }; }

  // Every sheet of the file with a row of headings. Our own file says in the title whose cost a sheet is, and of which year.
  const found: { ws: ExcelJS.Worksheet; at: number; heads: string[]; of?: { name: string; fy: string } }[] = [], label = sheetLabel(department, verticals);
  for (const s of wb.worksheets) for (let r = 1; r <= Math.min(20, s.rowCount); r++) {
    // A month heading can be a real date in Excel.
    const h = Array.from({ length: Math.min(60, s.columnCount) }, (_, i) => { const v = plain(s.getCell(r, i + 1).value); return (v instanceof Date ? monthLabel(`FY ${v.getUTCFullYear() - (v.getUTCMonth() < 3 ? 1 : 0)}-00`, ((v.getUTCMonth() + 9) % 12) + 1) : text(v)).toLowerCase(); });
    if (!h.some((x) => /^vendor( name)?$/.test(x))) continue;
    let of: { name: string; fy: string } | undefined;
    for (let t = 1; t < r; t++) for (let c = 1; c <= 3; c++) {
      const said = text(s.getCell(t, c).value), spent = / · Actual (FY \d{4}-\d{2})$/.exec(said), m = /^(.+) · Non Payroll Cost · (FY \d{4}-\d{2}) AOP$/.exec(said);
      if (spent && !actual) return { error: `This file is the Actual of ${spent[1]}, but you have the ${fy} AOP open.` };
      if (m) of = { name: m[1], fy: m[2] };
    }
    found.push({ ws: s, at: r, heads: h, of });
    break;
  }
  if (!found.length) return { error: "No row with the heading Vendor Name was found. Use Download Excel for the template." };
  // A file can name the code of a vertical where this login sees the name only.
  const ours = found.filter((x) => x.of), plainly = (x: string) => labelParts(x).name.toLowerCase(), mine = ours.find((x) => x.of!.name === label) ?? ours.find((x) => plainly(x.of!.name) === plainly(label));
  if (ours.length && !mine) return { error: `This file holds the cost of ${ours.length === 1 ? ours[0].of!.name : "other departments"}, but you have ${label} open. Use Download Excel on this sheet for its template.` };
  if (mine && mine.of!.fy !== fy) return { error: `This file is the ${mine.of!.fy} AOP, but you have the ${fy} AOP open.` };
  const { ws, at, heads } = mine ?? found[0];
  const find = (...res: RegExp[]) => { for (const re of res) { const i = heads.findIndex((h) => re.test(h)); if (i >= 0) return i + 1; } return 0; };
  const dep = find(/^department$/), vendor = find(/^vendor( name)?$/), nature = find(/^nature of expenses?$/, /^remarks?$/);
  const head = find(/^expenses? head$/, /^category of expenses?$/) || nature, charge = find(/^charge(d)? to$/, /^vertical$/, /^cost cent(re|er)$/), ref = find(/^line ref$/), left = actual ? 0 : find(REST_HEAD), ytd = actual ? 0 : find(/^ytd( [a-z]{3} \d{4})? actual$/);
  const f = fy.toLowerCase();
  const money = months.map((m) => (m
    ? find(new RegExp(`^${monthLabel(fy, m).toLowerCase()}$`), new RegExp(`^${monthName(m).toLowerCase()}$`))
    : find(new RegExp(`^${f} aop( total)?( \\(₹\\))?$`), new RegExp(`^aop ${f}$`), /^(cost|amount)( \((₹|inr|rs\.?)\))?$/)));
  const missing = [!head && "Expenses Head", !money.some(Boolean) && (actual ? `a month, such as ${monthLabel(fy, 1)}` : `AOP ${fy}`)].filter(Boolean);
  if (missing.length) return { error: `The file needs a column for ${missing.join(" and ")}.` };

  const rows: FileRow[] = [];
  let ignored = 0;
  for (let n = at + 1; n <= ws.rowCount; n++) {
    const cell = (c: number) => (c ? text(ws.getCell(n, c).value) : "");
    const v = cell(vendor), h = cell(head);
    if ([v, cell(1), cell(dep)].some((x) => /^(grand )?total$/i.test(x))) continue;
    if (!v && !h) {
      if (money.some((c) => cell(c) && Number(cell(c)) !== 0)) return { error: `Row ${n}: enter the vendor name.` };
      continue;
    }
    const d = cell(dep);
    if (d && (DEPT[d.toLowerCase()] ?? "") !== baseDept(department)) {
      if (!DEPT[d.toLowerCase()]) return { error: `Row ${n}: "${d}" is not a department in the system.` };
      ignored++; continue;
    }
    const amounts: (number | null)[] = [];
    for (const c of [...money, ytd, left]) {
      const raw = cell(c).replace(/[,₹\s]/g, "");
      const a = raw === "" || raw === "-" ? null : Number(raw);
      if (a !== null && (!Number.isFinite(a) || a < 0 || a > 1e12)) return { error: `Row ${n}: "${cell(c)}" is not a valid cost.` };
      amounts.push(a === null ? null : paise(a));
    }
    // A vertical's Sales Team sheet holds its own cost only, and the Sales Team sheet of Finance what is charged to no vertical.
    const named = cell(charge), to = own && !named ? own : chargeOf(named, verticals);
    if (own && to?.business_unit_id !== own.business_unit_id) return { error: `Row ${n}: "${named}" cannot be used here. This sheet is for the cost of ${unit} only.` };
    if (!to) return { error: `Row ${n}: "${named}" is not a vertical or a common cost in the system.` };
    if (department === "sales" && to.allocation === "vertical") return { error: `Row ${n}: the Sales Team cost of ${named} belongs on the sheet of ${named}.` };
    rows.push({ vendor_name: v.slice(0, 200), expense_head: h.slice(0, 200), ...to, remarks: (nature && nature !== head ? cell(nature).slice(0, 500) : "") || null, source_key: cell(ref) || null, left: amounts.pop() ?? null, ytd: amounts.pop() ?? null, amounts });
  }
  if (rows.length > 2000) return { error: "A sheet can hold up to 2,000 lines." };
  if (!rows.length) return { error: ignored ? `The file has no lines for ${sheetLabel(department, verticals)}.` : "No cost lines were found under the headings." };
  return { rows, ignored, ytdHead: ytd ? heads[ytd - 1] : null, leftHead: left ? heads[left - 1] : null };
}
