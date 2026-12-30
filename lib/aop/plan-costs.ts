import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { deptLabel, headOf, type Status } from "@/lib/dept-costs/model";

/** A cost in a vertical's AOP. `dept` is set when a department entered it and marked it
 *  direct to this vertical; the vertical sees it but cannot change it. */
export type PlanCost = {
  business_unit_id: string; category: string; label: string; headcount: number;
  ctc_fixed: number; ctc_variable: number; ctc_annual: number; amount: number;
  dept?: { id: string; vendor: string | null; head: string | null; status: Status };
};

export const isOverhead = (c: Pick<PlanCost, "category">) => c.category === "mid_office" || c.category === "back_office";
/** The vertical's own cost: its hiring, its direct cost, and what departments charged to it. */
export const isOwn = (c: Pick<PlanCost, "category">) => c.category === "hiring" || c.category === "direct";
export const sumCost = (list: PlanCost[], keep: (c: PlanCost) => boolean = () => true) => list.reduce((t, c) => t + (keep(c) ? c.amount : 0), 0);

/** Where a department's cost stands. */
export const deptStatus = (dept: string, s: Status) =>
  ({ draft: `With ${deptLabel(dept)}`, returned: `With ${deptLabel(dept)}`, submitted: `With ${headOf(dept) ?? "Finance"}`, hod_approved: "With CFO", approved: "Approved" })[s];

/** What departments charge to verticals. The function comes with migration 026; until then there is none. */
const loadDept = (supabase: SupabaseClient, fy: string) =>
  fetchAll<any>((a, b) => supabase.rpc("fn_aop_dept_direct", { p_fy: fy }).order("business_unit_id").order("department").order("vendor_name").order("expense_head").order("status").range(a, b))
    .catch((e) => { if (e?.code === "PGRST202") return []; throw e; });

/** Every cost in the verticals' AOP for a year. All AOP pages read cost here, so a cost
 *  that a department marks direct is in every one of them. */
export async function loadPlanCosts(supabase: SupabaseClient, orgId: string, fy: string, buId?: string): Promise<PlanCost[]> {
  const [typed, dept] = await Promise.all([
    fetchAll<any>((a, b) => {
      const q = supabase.from("aop_cost_lines").select("id, business_unit_id, category, label, headcount, ctc_fixed, ctc_variable, ctc_annual, amount").eq("org_id", orgId).eq("fiscal_year", fy);
      return (buId ? q.eq("business_unit_id", buId) : q).order("id").range(a, b);
    }),
    loadDept(supabase, fy),
  ]);
  const n = (v: unknown) => Number(v) || 0;
  return [
    ...typed.map((c): PlanCost => ({
      business_unit_id: c.business_unit_id, category: c.category, label: c.label ?? "", headcount: n(c.headcount),
      ctc_fixed: n(c.ctc_fixed), ctc_variable: n(c.ctc_variable), ctc_annual: n(c.ctc_annual), amount: n(c.amount),
    })),
    ...dept.filter((d) => !buId || d.business_unit_id === buId).map((d): PlanCost => ({
      business_unit_id: d.business_unit_id, category: "direct", label: [d.vendor_name, d.expense_head].filter(Boolean).join(" · ") || `${deptLabel(d.department)} cost`,
      headcount: 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: n(d.amount),
      dept: { id: d.department, vendor: d.vendor_name, head: d.expense_head, status: d.status },
    })),
  ];
}
