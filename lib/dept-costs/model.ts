/** Department costs: shared names, years and arithmetic. No I/O here. */

export const DEPARTMENTS = [
  { id: "admin", label: "Admin", icon: "🏢" },
  { id: "marketing", label: "Marketing", icon: "📣" },
  { id: "hr", label: "HR", icon: "🧑‍🤝‍🧑" },
  { id: "legal", label: "Legal", icon: "⚖️" },
  { id: "finance", label: "Finance", icon: "💼" },
] as const;
export type DeptId = (typeof DEPARTMENTS)[number]["id"];
export const isDept = (v: unknown): v is DeptId => DEPARTMENTS.some((d) => d.id === v);
export const deptLabel = (id: string) => DEPARTMENTS.find((d) => d.id === id)?.label ?? id;

export type Status = "draft" | "submitted" | "returned" | "approved";
export type Sheet = {
  department: DeptId; fiscal_year: string; status: Status; version: number;
  submitted_by_name: string | null; submitted_at: string | null;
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
/** cfo = Owner / CFO (approves), finance (reviews), ceo (reads), dept (enters). */
export type Actor = { kind: "cfo" | "finance" | "ceo" | "dept"; department: DeptId | null };

/** Suggestions only; a department can type its own head. */
export const EXPENSE_HEADS = [
  "Rent & Maintenance", "Electricity & Utilities", "Office Supplies", "Security & Housekeeping", "Communication & Internet",
  "Software & Licences", "IT Hardware", "Advertising", "Events & Sponsorship", "Digital Marketing", "Printing & Stationery",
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
