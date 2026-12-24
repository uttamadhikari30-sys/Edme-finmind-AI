/** Department costs: shared names, years and arithmetic. No I/O here. */

export const DEPARTMENTS = [
  { id: "admin", label: "Admin", icon: "🏢" },
  { id: "marketing", label: "Marketing", icon: "📣" },
  { id: "hr", label: "HR", icon: "🧑‍🤝‍🧑" },
  { id: "legal", label: "Legal & Compliance", icon: "⚖️" },
  { id: "it", label: "IT", icon: "💻" },
  { id: "strategy", label: "Research & Strategy", icon: "🔭" },
  { id: "finance", label: "Finance", icon: "💼" },
] as const;
export type DeptId = (typeof DEPARTMENTS)[number]["id"];
export const isDept = (v: unknown): v is DeptId => DEPARTMENTS.some((d) => d.id === v);
export const deptLabel = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.label ?? id;

/** The head who approves a department's cost before it reaches Finance and the
 *  CFO. Finance has none. Kept in step with private.dept_approver (017). */
export const APPROVERS = [
  { id: "chro", label: "CHRO", departments: ["admin", "marketing", "hr"] },
  { id: "compliance", label: "Compliance Officer", departments: ["legal"] },
  { id: "cto", label: "CTO", departments: ["it"] },
  { id: "strategy_head", label: "Strategy Head", departments: ["strategy"] },
] as const;
export const isApprover = (v: unknown) => APPROVERS.some((a) => a.id === v);
export const approverLabel = (id: string) => APPROVERS.find((a) => a.id === id)?.label ?? id;
/** "CHRO" for HR; null for Finance. */
export const headOf = (d: string): string | null => APPROVERS.find((a) => (a.departments as readonly string[]).includes(d))?.label ?? null;

/** submitted = with the department's head; hod_approved = with Finance and the CFO. */
export type Status = "draft" | "submitted" | "hod_approved" | "returned" | "approved";
export type Sheet = {
  department: DeptId; fiscal_year: string; status: Status; version: number;
  submitted_by_name: string | null; submitted_at: string | null;
  hod_by_name: string | null; hod_at: string | null;
  reviewed_by_name: string | null; reviewed_at: string | null; note: string | null;
};
/** Direct = one vertical. Allocated = Mid Office or Support ("common"), shared by the allocation drivers. */
export type Allocation = "common" | "mid" | "vertical";
export const ALLOCATED_LABEL: Record<Exclude<Allocation, "vertical">, string> = { mid: "Common Cost: Mid Office", common: "Common Cost: Support" };
export type Line = {
  vendor_name: string; expense_head: string; amount_inr: number;
  allocation: Allocation; business_unit_id: string | null; remarks: string | null;
};
export type StoredLine = Line & { department: DeptId; fiscal_year: string };
export type Vertical = { id: string; name: string };
/** dept (enters), hod (approves first), finance (reviews), cfo = Owner / CFO
 *  (approves and freezes), ceo (reads). `departments` is what a dept or hod covers. */
export type Actor = { kind: "cfo" | "finance" | "ceo" | "dept" | "hod"; department: DeptId | null; departments: DeptId[] };
/** Each department enters its own cost; Finance staff enter Finance's. */
export const canEnter = (a: Actor, d: DeptId) => (a.kind === "dept" && a.department === d) || (a.kind === "finance" && d === "finance");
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

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const lineKey = (l: Pick<Line, "vendor_name" | "expense_head">) => `${key(l.vendor_name)}|${key(l.expense_head)}`;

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
