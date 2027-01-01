import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isOf, ofUnits, type Only } from "@/lib/supabase/rows";
import { deptLabel, headOf, unitOf, type Status } from "@/lib/dept-costs/model";
import { loadSharedCost } from "@/lib/pl/dept-cost";
import { replaceRows } from "@/lib/replace-rows";

/** A cost in a vertical's AOP. `dept` is set when a department entered it and marked it
 *  direct to this vertical; the vertical sees it but cannot change it. `shared` is its part of
 *  the Mid Office or Support cost that departments entered, by the Allocation Rules. */
export type PlanCost = {
  business_unit_id: string; category: string; label: string; headcount: number;
  ctc_fixed: number; ctc_variable: number; ctc_annual: number; amount: number;
  /** New hiring: the month they join, April being 1. `amount` is the cost from then to March. */ start_month?: number;
  dept?: { id: string; vendor: string | null; head: string | null; status: Status };
  shared?: boolean;
};

export const isOverhead = (c: Pick<PlanCost, "category">) => c.category === "mid_office" || c.category === "back_office";
/** The vertical's own cost: its hiring, its direct cost, and what departments charged to it. */
export const isOwn = (c: Pick<PlanCost, "category">) => c.category === "hiring" || c.category === "direct";
export const sumCost = (list: PlanCost[], keep: (c: PlanCost) => boolean = () => true) => list.reduce((t, c) => t + (keep(c) ? c.amount : 0), 0);

/** Where a department's cost stands. A vertical's Sales Team cost is with its Business Head until it is submitted. */
export const deptStatus = (dept: string, s: Status) =>
  ({ draft: `With ${unitOf(dept) ? "Business Head" : deptLabel(dept)}`, returned: `With ${unitOf(dept) ? "Business Head" : deptLabel(dept)}`, submitted: `With ${headOf(dept) ?? "Finance"}`, hod_approved: "With CFO", approved: "Approved" })[s];

/** What departments charge to verticals. */
const loadDept = (supabase: SupabaseClient, fy: string) =>
  fetchAll<any>((a, b) => supabase.rpc("fn_aop_dept_direct", { p_fy: fy }).order("business_unit_id").order("department").order("vendor_name").order("expense_head").order("status").range(a, b));

/** Marks the saved lines (entered_by) that are a vertical's part of the departments' shared cost. */
const SHARED = "departments";
/** Those lines, worked out from the approved department sheets as they stand. */
async function sharedNow(supabase: SupabaseClient, orgId: string, fy: string): Promise<PlanCost[]> {
  const line = (unit: string, category: string, amount: number): PlanCost => ({ business_unit_id: unit, category, label: "Department cost, by the Allocation Rules", headcount: 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount, shared: true });
  return (await loadSharedCost(supabase, orgId, fy)).flatMap((s) => [line(s.unit, "mid_office", s.mid), line(s.unit, "back_office", s.support)]).filter((l) => l.amount);
}
/** Finance has frozen mid office and support cost, or the whole AOP is locked: it no longer changes. */
async function isFixed(supabase: SupabaseClient, orgId: string, fy: string): Promise<boolean> {
  const [cost, plan] = await Promise.all([
    supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
  ]);
  if (cost.error ?? plan.error) throw cost.error ?? plan.error;
  return !!(cost.data as any)?.frozen || ["frozen", "approved"].includes((plan.data as any)?.status);
}
/** Saves the departments' shared cost with each vertical, just before the cost is frozen or the AOP is locked.
 *  Until then it follows the department sheets and the Allocation Rules. Returns an error message, or null. */
export async function saveShared(supabase: SupabaseClient, orgId: string, fy: string): Promise<string | null> {
  try {
    if (await isFixed(supabase, orgId, fy)) return null;
    const rows = (await sharedNow(supabase, orgId, fy)).map(({ business_unit_id, category, label, amount }) => ({ org_id: orgId, fiscal_year: fy, business_unit_id, category, label, headcount: 0, ctc_annual: 0, amount, entered_by: SHARED }));
    return await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("fiscal_year", fy).eq("entered_by", SHARED), rows);
  } catch (e: any) {
    return e?.message ?? "The department cost could not be read.";
  }
}

/** Every cost in the verticals' AOP for a year. All AOP pages read cost here, so what a department enters is in
 *  every one of them: direct cost with its vertical, Mid Office and Support cost by the Allocation Rules. Pass
 *  `live` false for a Business Head, who sees the shared part once Finance has frozen it. */
export const loadPlanCosts = async (supabase: SupabaseClient, orgId: string, fy: string, buId?: string, live = true): Promise<PlanCost[]> => (await readPlanCosts(supabase, orgId, fy, buId, live)).costs;

/** The same, and whether the shared cost in it is fixed. */
export async function readPlanCosts(supabase: SupabaseClient, orgId: string, fy: string, only?: Only, live = true): Promise<{ costs: PlanCost[]; fixed: boolean }> {
  const [typed, dept, fixed, now] = await Promise.all([
    fetchAll<any>((a, b) => {
      const q = supabase.from("aop_cost_lines").select("id, business_unit_id, category, label, headcount, ctc_fixed, ctc_variable, ctc_annual, start_month, amount, entered_by").eq("org_id", orgId).eq("fiscal_year", fy);
      return ofUnits(q, only).order("id").range(a, b);
    }),
    loadDept(supabase, fy),
    isFixed(supabase, orgId, fy),
    live ? sharedNow(supabase, orgId, fy) : [],
  ]);
  const n = (v: unknown) => Number(v) || 0;
  return { fixed, costs: [
    ...typed.filter((c) => fixed || c.entered_by !== SHARED).map((c): PlanCost => ({
      business_unit_id: c.business_unit_id, category: c.category, label: c.label ?? "", headcount: n(c.headcount),
      ctc_fixed: n(c.ctc_fixed), ctc_variable: n(c.ctc_variable), ctc_annual: n(c.ctc_annual), amount: n(c.amount), ...(c.category === "hiring" && { start_month: n(c.start_month) || 1 }), ...(c.entered_by === SHARED && { shared: true }),
    })),
    ...(fixed ? [] : now.filter((c) => isOf(only, c.business_unit_id))),
    ...dept.filter((d) => isOf(only, d.business_unit_id)).map((d): PlanCost => ({
      business_unit_id: d.business_unit_id, category: "direct", label: [d.vendor_name, d.expense_head].filter(Boolean).join(" · ") || `${deptLabel(d.department)} cost`,
      headcount: 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: n(d.amount),
      dept: { id: d.department, vendor: d.vendor_name, head: d.expense_head, status: d.status },
    })),
  ] };
}
