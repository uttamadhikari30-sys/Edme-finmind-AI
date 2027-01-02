/** Department costs: shared names, years and arithmetic. No I/O here. */

/** What the page is called: in the menu, on the page, in Excel, in email and in the audit trail. */
export const DEPT_COST_TITLE = "Department wise (Non Payroll Cost)";

export const DEPARTMENTS = [
  { id: "admin", label: "Admin" },
  { id: "marketing", label: "Marketing" },
  { id: "hr", label: "HR" },
  { id: "legal", label: "Legal & Compliance" },
  { id: "it", label: "IT" },
  { id: "strategy", label: "Research & Strategy" },
  { id: "sales", label: "Sales Team" },
  { id: "finance", label: "Finance" },
] as const;
export type DeptId = (typeof DEPARTMENTS)[number]["id"];
export const isDept = (v: unknown): v is DeptId => DEPARTMENTS.some((d) => d.id === v);

/** A sheet: a department's, or "sales:<vertical>", the Sales Team cost of one vertical, which its Business Head enters.
 *  "sales" alone is the Sales Team cost of no vertical, which Finance enters. Kept in step with migration 032. */
export type SheetId = DeptId | `sales:${string}`;
/** The vertical of a Sales Team sheet; null for every other. */
export const unitOf = (id: string): string | null => /^sales:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(id)?.[1] ?? null;
export const isSheet = (v: unknown): v is SheetId => isDept(v) || (typeof v === "string" && !!unitOf(v));
export const baseDept = (id: string) => (unitOf(id) ? "sales" : id) as DeptId;
export const deptLabel = (id: string) => DEPARTMENTS.find((d) => d.id === baseDept(id))?.label ?? id;
/** A sheet among those of its department: the vertical, or what the Sales Team sheet of no vertical holds. */
export const partLabel = (id: string, verticals: Vertical[]) => { const u = unitOf(id); return u ? verticals.find((v) => v.id === u)?.name ?? "Closed vertical" : id === "sales" ? "Mid Office and Support" : deptLabel(id); };
/** One sheet by its full name: "HR", "Sales Team, Retail". */
export const sheetLabel = (id: string, verticals: Vertical[]) => (baseDept(id) === "sales" ? `${deptLabel(id)}, ${partLabel(id, verticals)}` : deptLabel(id));
/** Whose sheet it is: who enters next year's AOP on it first of all. */
export const enteredBy = (id: string) => (unitOf(id) ? "the Business Head" : id === "sales" || id === "finance" ? "Finance" : "the department");

/** The head who approves a department's cost before it reaches Finance and the
 *  CFO. Sales Team and Finance have none. Kept in step with private.dept_approver (017). */
export const APPROVERS = [
  { id: "chro", label: "CHRO", departments: ["admin", "marketing", "hr"] },
  { id: "compliance", label: "Compliance Officer", departments: ["legal"] },
  { id: "cto", label: "CTO", departments: ["it"] },
  { id: "strategy_head", label: "Strategy Head", departments: ["strategy"] },
] as const;
export const isApprover = (v: unknown) => APPROVERS.some((a) => a.id === v);
export const approverLabel = (id: string) => APPROVERS.find((a) => a.id === id)?.label ?? id;
const headFor = (d: string) => APPROVERS.find((a) => (a.departments as readonly string[]).includes(d));
/** "CHRO" for HR; null for Sales Team and Finance. */
export const headOf = (d: string): string | null => headFor(d)?.label ?? null;
/** To whom a sheet goes when this person submits it: the department's head, or the CFO. What Finance, the CFO or the Owner
 *  submits goes to the CFO as well while that head has no login. `heads` are those who have one. Kept in step with
 *  fn_dept_cost_submit (035). */
export const submitsTo = (a: Pick<Actor, "kind">, d: string, heads: string[]) => { const h = headFor(d); return h && (a.kind === "dept" || heads.includes(h.id)) ? h.label : "CFO"; };

/** submitted = with the department's head; hod_approved = with Finance and the CFO. */
export type Status = "draft" | "submitted" | "hod_approved" | "returned" | "approved";
export type Sheet = {
  /** fiscal_year holds the sheet key, see sheetKey(). */
  department: SheetId; fiscal_year: string; status: Status; version: number;
  submitted_by_name: string | null; submitted_at: string | null;
  hod_by_name: string | null; hod_at: string | null;
  reviewed_by_name: string | null; reviewed_at: string | null; note: string | null;
  /** True while it is as Finance loaded it from Excel. */
  loaded?: boolean;
  /** What the department submitted, and who in Finance or the CFO changed it since. */
  submitted_inr: number | null; edited_by_name: string | null; edited_at: string | null;
};
/** Direct = one vertical. Allocated = Mid Office or Support ("common"), shared by the allocation drivers. */
export type Allocation = "common" | "mid" | "vertical";
export const ALLOCATED_LABEL: Record<Exclude<Allocation, "vertical">, string> = { mid: "Common Cost: Mid Office", common: "Common Cost: Support" };
export type Line = {
  vendor_name: string; expense_head: string; amount_inr: number;
  allocation: Allocation; business_unit_id: string | null; remarks: string | null;
  /** On next year's AOP: the current-year line it was carried forward from. */
  source_key?: string | null;
};
export type StoredLine = Line & { department: SheetId; fiscal_year: string; /** Known to Finance only, who edits a month line by line. */ id?: string };
export type Vertical = { id: string; /** As it is shown, with its code. */ name: string; code?: string | null };
/** dept (enters: a department, or a Business Head for the own vertical), hod (approves first), finance (reviews), cfo = Owner /
 *  CFO (approves and freezes), ceo (reads). `departments` is what a dept or hod covers; `department` when it is one. */
export type Actor = { kind: "cfo" | "finance" | "ceo" | "dept" | "hod"; department: SheetId | null; departments: SheetId[] };
/** Departments whose AOP of a year was entered in this system, by the department or for the Sales Team by the Business
 *  Heads: an import leaves it as it is. One that came from a file is not among them. In step with fn_dept_cost_load (032). */
export function enteredHere(sheets: Pick<Sheet, "department" | "fiscal_year" | "status" | "loaded">[], lines: Pick<StoredLine, "department" | "fiscal_year">[], fy: string): DeptId[] {
  const filled = new Set<string>(lines.filter((l) => l.fiscal_year === fy).map((l) => l.department));
  return DEPARTMENTS.map((d) => d.id).filter((id) => {
    const own = sheets.filter((s) => s.fiscal_year === fy && baseDept(s.department) === id);
    // Only the department's own row says so: the rows of the verticals are marked as loaded after an import of the actual too.
    return !own.some((s) => s.department === id && s.loaded) && own.some((s) => s.status !== "draft" || filled.has(s.department));
  });
}
/** Each department enters its own cost, and a Business Head that of the own Sales Team. Finance, the CFO and the Owner enter
 *  any of them: next year's AOP until it is approved, and in the current year a party name or an added expense at any time.
 *  Kept in step with fn_dept_cost_save (035) and fn_dept_year_save (032). */
export const canEnter = (a: Actor, d: SheetId) => (a.kind === "dept" && a.departments.includes(d)) || a.kind === "finance" || a.kind === "cfo";
/** From its submission until the CFO approves it, Finance and the CFO can change, add or remove lines. Kept in step with
 *  fn_dept_cost_save (035). */
export const canRevise = (a: Actor, s: Status) => (a.kind === "finance" || a.kind === "cfo") && (s === "submitted" || s === "hod_approved");
/** The expenses month by month are for Finance, the CFO and the Owner. */
export const seesMonths = (a: Pick<Actor, "kind">) => a.kind === "finance" || a.kind === "cfo";
/** The CEO sees the detail once the department's head approves, or where there is none once it is submitted. */
export const isHidden = (a: Actor, s: Status) => a.kind === "ceo" && s !== "hod_approved" && s !== "approved";
/** What has to happen first: "the CHRO approves", "the department submits". */
export const opensWhen = (d: SheetId) => (headOf(d) ? `the ${headOf(d)} approves` : `${enteredBy(d)} submits`);

/** Suggestions only; a department can type its own head. */
export const EXPENSE_HEADS = [
  "Rent & Maintenance", "Electricity & Utilities", "Office Supplies", "Security & Housekeeping", "Communication & Internet",
  "Software & Licences", "IT Hardware", "Cloud & Hosting", "Cyber Security", "Market Research", "Data Subscriptions", "Consulting Fees", "Advertising", "Events & Sponsorship", "Digital Marketing", "Printing & Stationery",
  "Recruitment", "Training", "Staff Welfare", "Group Insurance", "Legal & Professional Fees", "Compliance & Filing",
  "Audit Fees", "Bank Charges", "Insurance", "Repairs", "Miscellaneous",
];

/** "FY 2026-27" for offset 0; -1 is last year, 1 is next year. India time. */
export function fyFor(offset = 0, now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3600e3);
  const y = (ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1) + offset;
  return `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** A sheet's key: "FY 2026-27" is that year's AOP, "FY 2026-27 M09" its December
 *  actual. Months count from April = 1. Kept in step with migration 019. */
export const sheetKey = (fy: string, month = 0) => (month ? `${fy} M${String(month).padStart(2, "0")}` : fy);
export function parseSheet(k: string): { fy: string; month: number } {
  const m = /^(FY \d{4}-\d{2})(?: M(\d{2}))?$/.exec(k);
  return { fy: m?.[1] ?? k, month: Number(m?.[2] ?? 0) };
}
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
export const monthName = (m: number) => MONTHS[m - 1];
const yearOf = (fy: string, m: number) => Number(fy.slice(3, 7)) + (m > 9 ? 1 : 0);
export const monthLabel = (fy: string, m: number) => `${monthName(m)} ${yearOf(fy, m)}`;
/** "Apr to Nov 2026", "Dec 2026 to Feb 2027", "Apr 2026, Jun 2026". */
export function monthsLabel(fy: string, list: number[]): string {
  const ms = [...list].sort((a, b) => a - b), a = ms[0], b = ms[ms.length - 1];
  if (ms.length > 2 && b - a === ms.length - 1) return `${yearOf(fy, a) === yearOf(fy, b) ? monthName(a) : monthLabel(fy, a)} to ${monthLabel(fy, b)}`;
  return ms.map((m) => monthLabel(fy, m)).join(", ");
}
export const upToLabel = (fy: string, m: number) => (m === 1 ? monthLabel(fy, 1) : `Apr to ${monthLabel(fy, m)}`);
/** Years whose actuals can be entered: last year too, until its books close on 30 June.
 *  open = months that have started; over = months that have ended and can be submitted. */
export function actualYears(today: string): { fy: string; open: number; over: number }[] {
  const at = new Date(today + "T00:00:00Z"), cur = ((at.getUTCMonth() + 9) % 12) + 1;
  return [{ fy: fyFor(0, at), open: cur, over: cur - 1 }, ...(cur <= 3 ? [{ fy: fyFor(-1, at), open: 12, over: 12 }] : [])];
}
/** What a cost page shows: an AOP, or what was spent. */
export type Book = "aop" | "actual";
const after = (fy: string) => { const y = Number(fy.slice(3, 7)) + 1; return `FY ${y}-${String(y + 1).slice(2)}`; };
/** The year whose figures a book needs: an AOP stands beside the actual of the year before, as long as that one's books are open. The
 *  actual of a year that has not begun takes its rows from this year. */
export function baseYear(today: string, book: Book, fy: string): string {
  const on = actualYears(today).map((y) => y.fy);
  return (book === "aop" && on.find((y) => after(y) === fy)) || (on.includes(fy) ? fy : on[0]);
}
/** The financial years on offer. AOP: the one being prepared (`inHand`, next year's when left out), and this year's. Actual: the years whose months can be entered, and from
 *  January the coming one as well, so that its file can be prepared. Last year stays until its books close. */
export function bookYears(today: string, inHand?: string): Record<Book, string[]> {
  const on = actualYears(today), years = on.map((y) => y.fy), next = after(years[0]), first = inHand ?? next;
  return { aop: [first, ...years.filter((y) => y !== first)], actual: [...(on[0].open > 9 ? [next] : []), ...years] };
}
/** The day from which a month can be uploaded, the first after its end: "1 May 2027" for April. */
export const uploadFrom = (fy: string, m: number) => `1 ${m < 12 ? monthLabel(fy, m + 1) : monthLabel(after(fy), 1)}`;

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const lineKey = (l: Pick<Line, "vendor_name" | "expense_head">) => `${key(l.vendor_name)}|${key(l.expense_head)}`;

type Named = Pick<Line, "vendor_name" | "expense_head" | "allocation" | "business_unit_id">;
/** Each line with a key of its own; a vendor listed twice gets #1 and #2. */
export function keyed<T extends Named>(lines: T[]): (T & { key: string })[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const k = `${lineKey(l)}|${l.allocation}|${l.business_unit_id ?? ""}`.slice(0, 590), n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return { ...l, key: `${k}#${n}` };
  });
}

export function totals(lines: Pick<Line, "amount_inr" | "allocation" | "business_unit_id">[]) {
  /** `common` is all that is shared by the Allocation Rules; `mid` is the Mid Office part of it. */
  const t = { total: 0, common: 0, mid: 0, vertical: 0, byVertical: {} as Record<string, number> };
  for (const l of lines) {
    const v = Number(l.amount_inr) || 0;
    t.total += v;
    if (l.allocation === "vertical" && l.business_unit_id) {
      t.vertical += v;
      t.byVertical[l.business_unit_id] = (t.byVertical[l.business_unit_id] ?? 0) + v;
    } else { t.common += v; if (l.allocation === "mid") t.mid += v; }
  }
  return t;
}

/** What still has to be fixed on a line, in words, or null when it is complete. */
export function lineProblem(l: Omit<Line, "amount_inr"> & { amount_inr: number | string }): string | null {
  if (!l.vendor_name.trim()) return "Enter the vendor name";
  if (!l.expense_head.trim()) return "Enter the expense head";
  const n = Number(l.amount_inr);
  if (String(l.amount_inr).trim() === "" || !Number.isFinite(n) || n < 0) return "Enter the cost";
  if (l.allocation === "vertical" && !l.business_unit_id) return "Choose the vertical";
  return null;
}
