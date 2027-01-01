import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isOf, ofUnits, type Only } from "@/lib/supabase/rows";
import { deptLabel, headOf, unitOf, type Status } from "@/lib/dept-costs/model";
import { loadSharedCost, loadTeam, type TeamPay } from "@/lib/pl/dept-cost";
import type { PayGroup } from "@/lib/pl/month-cost";
import { replaceRows } from "@/lib/replace-rows";

/** A cost in a vertical's AOP. `dept` is set when a department entered it and marked it
 *  direct to this vertical; the vertical sees it but cannot change it. `pay` is payroll that Finance entered on
 *  Payroll Cost: of its present team, or its part of a shared team. `shared` is its part of the Mid Office or
 *  Support cost that departments and Finance entered, by the Allocation Rules. */
export type PlanCost = {
  business_unit_id: string; category: string; label: string; headcount: number;
  ctc_fixed: number; ctc_variable: number; ctc_annual: number; amount: number;
  /** New hiring: the month they join, April being 1. `amount` is the cost from then to March. */ start_month?: number;
  dept?: { id: string; vendor: string | null; head: string | null; status: Status };
  shared?: boolean; pay?: PayGroup;
};

export const isOverhead = (c: Pick<PlanCost, "category">) => c.category === "mid_office" || c.category === "back_office";
/** The vertical's own cost: the payroll of its team, its hiring, its direct cost, and what departments charged to it. */
export const isOwn = (c: Pick<PlanCost, "category">) => c.category === "hiring" || c.category === "direct";
export const sumCost = (list: PlanCost[], keep: (c: PlanCost) => boolean = () => true) => list.reduce((t, c) => t + (keep(c) ? c.amount : 0), 0);

/** Where a department's cost stands. A vertical's Sales Team cost is with its Business Head until it is submitted. */
export const deptStatus = (dept: string, s: Status) =>
  ({ draft: `With ${unitOf(dept) ? "Business Head" : deptLabel(dept)}`, returned: `With ${unitOf(dept) ? "Business Head" : deptLabel(dept)}`, submitted: `With ${headOf(dept) ?? "Finance"}`, hod_approved: "With CFO", approved: "Approved" })[s];

/** What departments charge to verticals. */
const loadDept = (supabase: SupabaseClient, fy: string) =>
  fetchAll<any>((a, b) => supabase.rpc("fn_aop_dept_direct", { p_fy: fy }).order("business_unit_id").order("department").order("vendor_name").order("expense_head").order("status").range(a, b));

/** Marks the saved lines (entered_by) that are a vertical's part of the shared cost of departments and payroll. */
const SHARED = "departments";
/** What those lines are called. A saved one is known by its label. */
const PAY_LINE: Record<PayGroup, string> = { direct: "Payroll of the present team", mid: "Mid Office payroll, by the Allocation Rules", support: "Support payroll, by the Allocation Rules", mgmt: "Management payroll, by the Allocation Rules" };
const payOf = (label: string) => (Object.keys(PAY_LINE) as PayGroup[]).find((g) => PAY_LINE[g] === label);
/** Those lines, worked out from the approved department sheets and Payroll Cost as they stand. */
async function sharedNow(supabase: SupabaseClient, orgId: string, fy: string, team?: Promise<TeamPay[]>): Promise<PlanCost[]> {
  return (await loadSharedCost(supabase, orgId, fy, team)).map((s) => ({
    business_unit_id: s.unit, category: s.bucket === "mid" ? "mid_office" : "back_office", label: s.pay ? PAY_LINE[s.pay] : "Department cost, by the Allocation Rules",
    headcount: 0, ctc_fixed: s.fixed, ctc_variable: s.variable, ctc_annual: s.fixed + s.variable, amount: s.amount, shared: true, pay: s.pay,
  }));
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
/** Saves the shared cost of departments and payroll with each vertical, just before the cost is frozen or the AOP is
 *  locked. Until then it follows what is entered and the Allocation Rules. Returns an error message, or null. */
export async function saveShared(supabase: SupabaseClient, orgId: string, fy: string): Promise<string | null> {
  try {
    if (await isFixed(supabase, orgId, fy)) return null;
    const rows = (await sharedNow(supabase, orgId, fy)).map(({ shared: _, pay: __, ...line }) => ({ org_id: orgId, fiscal_year: fy, ...line, entered_by: SHARED }));
    return await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("fiscal_year", fy).eq("entered_by", SHARED), rows);
  } catch (e: any) {
    return e?.message ?? "The shared cost could not be read.";
  }
}

/** Every cost in the verticals' AOP for a year. All AOP pages read cost here, so what a department enters is in
 *  every one of them, and so is the payroll Finance enters: direct cost with its vertical, Mid Office and Support
 *  cost by the Allocation Rules. Pass `live` false for a Business Head, who sees the shared part once Finance has frozen it. */
export const loadPlanCosts = async (supabase: SupabaseClient, orgId: string, fy: string, buId?: string, live = true): Promise<PlanCost[]> => (await readPlanCosts(supabase, orgId, fy, buId, live)).costs;

/** The same, whether the shared cost in it is fixed, and the payroll as it was entered. `server`: read by the server's own client. */
export async function readPlanCosts(supabase: SupabaseClient, orgId: string, fy: string, only?: Only, live = true, server = false): Promise<{ costs: PlanCost[]; fixed: boolean; team: TeamPay[] }> {
  const entered = loadTeam(supabase, fy, server ? orgId : undefined);
  const [typed, dept, fixed, now, team] = await Promise.all([
    fetchAll<any>((a, b) => {
      const q = supabase.from("aop_cost_lines").select("id, business_unit_id, category, label, headcount, ctc_fixed, ctc_variable, ctc_annual, start_month, amount, entered_by").eq("org_id", orgId).eq("fiscal_year", fy);
      return ofUnits(q, only).order("id").range(a, b);
    }),
    loadDept(supabase, fy),
    isFixed(supabase, orgId, fy),
    live ? sharedNow(supabase, orgId, fy, entered) : [],
    entered,
  ]);
  const n = (v: unknown) => Number(v) || 0;
  return { fixed, team, costs: [
    ...team.filter((t) => t.group === "direct" && t.unit && isOf(only, t.unit)).map((t): PlanCost => ({
      business_unit_id: t.unit!, category: "direct", label: PAY_LINE.direct, headcount: 0, ctc_fixed: t.fixed, ctc_variable: t.variable, ctc_annual: t.fixed + t.variable, amount: t.fixed + t.variable, pay: "direct",
    })),
    ...typed.filter((c) => fixed || c.entered_by !== SHARED).map((c): PlanCost => ({
      business_unit_id: c.business_unit_id, category: c.category, label: c.label ?? "", headcount: n(c.headcount),
      ctc_fixed: n(c.ctc_fixed), ctc_variable: n(c.ctc_variable), ctc_annual: n(c.ctc_annual), amount: n(c.amount), ...(c.category === "hiring" && { start_month: n(c.start_month) || 1 }), ...(c.entered_by === SHARED && { shared: true, pay: payOf(c.label ?? "") }),
    })),
    ...(fixed ? [] : now.filter((c) => isOf(only, c.business_unit_id))),
    ...dept.filter((d) => isOf(only, d.business_unit_id)).map((d): PlanCost => ({
      business_unit_id: d.business_unit_id, category: "direct", label: [d.vendor_name, d.expense_head].filter(Boolean).join(" · ") || `${deptLabel(d.department)} cost`,
      headcount: 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: n(d.amount),
      dept: { id: d.department, vendor: d.vendor_name, head: d.expense_head, status: d.status },
    })),
  ] };
}
