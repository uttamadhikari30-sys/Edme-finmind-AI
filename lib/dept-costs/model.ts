/** Department costs: shared names, years and arithmetic. No I/O here. */

export const DEPARTMENTS = [
  { id: "admin", label: "Admin", icon: "🏢" },
  { id: "marketing", label: "Marketing", icon: "📣" },
  { id: "hr", label: "HR", icon: "🧑‍🤝‍🧑" },
  { id: "legal", label: "Legal & Compliance", icon: "⚖️" },
  { id: "it", label: "IT", icon: "💻" },
  { id: "strategy", label: "Research & Strategy", icon: "🔭" },
  { id: "sales", label: "Sales Team", icon: "🤝" },
  { id: "finance", label: "Finance", icon: "💼" },
] as const;
export type DeptId = (typeof DEPARTMENTS)[number]["id"];
export const isDept = (v: unknown): v is DeptId => DEPARTMENTS.some((d) => d.id === v);
export const deptLabel = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.label ?? id;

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
/** "CHRO" for HR; null for Sales Team and Finance. */
export const headOf = (d: string): string | null => APPROVERS.find((a) => (a.departments as readonly string[]).includes(d))?.label ?? null;

/** submitted = with the department's head; hod_approved = with Finance and the CFO. */
export type Status = "draft" | "submitted" | "hod_approved" | "returned" | "approved";
export type Sheet = {
  /** fiscal_year holds the sheet key, see sheetKey(). */
  department: DeptId; fiscal_year: string; status: Status; version: number;
  submitted_by_name: string | null; submitted_at: string | null;
  hod_by_name: string | null; hod_at: string | null;
  reviewed_by_name: string | null; reviewed_at: string | null; note: string | null;
  /** What the department submitted, and who in Finance or the CFO changed it since. */
  /** True while it is as Finance loaded it from Excel. */
  loaded?: boolean;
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
export type StoredLine = Line & { department: DeptId; fiscal_year: string };
export type Vertical = { id: string; name: string };
/** dept (enters), hod (approves first), finance (reviews), cfo = Owner / CFO
 *  (approves and freezes), ceo (reads). `departments` is what a dept or hod covers. */
export type Actor = { kind: "cfo" | "finance" | "ceo" | "dept" | "hod"; department: DeptId | null; departments: DeptId[] };
/** Each department enters its own cost; Finance staff enter Finance's. */
export const canEnter = (a: Actor, d: DeptId) => (a.kind === "dept" && a.department === d) || (a.kind === "finance" && d === "finance");
/** Once a cost reaches them, Finance and the CFO can change, add or remove lines. */
export const canRevise = (a: Actor, s: Status) => (a.kind === "finance" || a.kind === "cfo") && s === "hod_approved";
/** Finance, CFO and CEO see the detail only once the department's head approves. */
export const isHidden = (a: Actor, d: DeptId, s: Status) =>
  ["cfo", "finance", "ceo"].includes(a.kind) && !canEnter(a, d) && !["hod_approved", "approved"].includes(s);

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

/** Next year's AOP, line by line on this year's. `carried` marks a line nobody has
 *  filled in yet: it is shown to be filled, and never stored or counted. */
export type Carried = Omit<Line, "amount_inr"> & { amount_inr: number | null; was: number | null; carried: boolean };
export function carryForward(previous: Line[], saved: Line[], fill: boolean): Carried[] {
  const prev = keyed(previous), byKey = new Map(prev.map((l) => [l.key, l])), taken = new Map<string, Carried[]>(), added: Carried[] = [], all: Carried[] = [];
  for (const { key: own, ...l } of keyed(saved)) {
    // Lines saved before the source was recorded are matched by name.
    const src = l.source_key && byKey.has(l.source_key) ? l.source_key : !l.source_key && byKey.has(own) ? own : null;
    // Only the first line from a source is compared with it, so nothing is counted twice.
    const row: Carried = { ...l, source_key: src ?? l.source_key ?? null, was: src && !taken.has(src) ? byKey.get(src)!.amount_inr : null, carried: false };
    all.push(row);
    if (src) taken.set(src, [...(taken.get(src) ?? []), row]); else added.push(row);
  }
  if (!fill) return all;
  return [...prev.flatMap(({ key: k, amount_inr, source_key: _s, ...l }) => taken.get(k) ?? [{ ...l, source_key: k, amount_inr: null, was: amount_inr, carried: true }]), ...added];
}

/** Lines of several sheets as one row per vendor, with an amount for each of `months`
 *  (null = nothing entered). A vendor listed twice in a month stays as two rows. */
export type GridRow = Omit<Line, "amount_inr"> & { department: DeptId; amounts: (number | null)[] };
export function toGrid(lines: StoredLine[], months: number[]): GridRow[] {
  const rows = new Map<string, GridRow>(), seen = new Map<string, number>();
  for (const l of lines) {
    const at = months.indexOf(parseSheet(l.fiscal_year).month);
    if (at < 0) continue;
    const id = [l.department, lineKey(l), l.allocation, l.business_unit_id, l.remarks ?? ""].join("|");
    const n = (seen.get(`${at}|${id}`) ?? 0) + 1;
    seen.set(`${at}|${id}`, n);
    const row = rows.get(`${n}|${id}`) ?? { department: l.department, vendor_name: l.vendor_name, expense_head: l.expense_head, allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: l.remarks, amounts: months.map(() => null) };
    row.amounts[at] = l.amount_inr;
    rows.set(`${n}|${id}`, row);
  }
  return [...rows.values()];
}

export function totals(lines: Pick<Line, "amount_inr" | "allocation" | "business_unit_id">[]) {
  const t = { total: 0, common: 0, vertical: 0, byVertical: {} as Record<string, number> };
  for (const l of lines) {
    const v = Number(l.amount_inr) || 0;
    t.total += v;
    if (l.allocation === "vertical" && l.business_unit_id) {
      t.vertical += v;
      t.byVertical[l.business_unit_id] = (t.byVertical[l.business_unit_id] ?? 0) + v;
    } else t.common += v;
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
