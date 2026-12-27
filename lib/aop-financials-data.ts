import { createClient } from "@/lib/supabase/server";
import { DEFAULT_OPENING, OPENING_KEYS, type Opening, type AopInputs } from "@/lib/aop-financials";
import { fyFor } from "@/lib/dept-costs/model";
import { committedBrokerage, isCommitted, paperImpact } from "@/lib/aop/economics";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { isOverhead, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";

export const PLAN_FY = fyFor(1);
const CONV = 60;
export { DEFAULT_OPENING };

export type AopFinancialsData = {
  role: string;
  isBH: boolean;
  canEdit: boolean;
  planFy: string;
  aop: AopInputs;
  /** Part of revenue that comes from the consultation paper. */
  paper: number;
  opening: Opening;
  weights: number[];
};

// Shared loader for the AOP P&L / Balance Sheet / Cash Flow pages (and the
// combined view): frozen-AOP aggregates + opening balances + monthly weights.
export async function loadAopFinancials(): Promise<AopFinancialsData | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string; role: string } | null };
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  const orgId = member.org_id;
  const isBH = role === "bh";
  const canEdit = ["owner", "cfo", "ceo", "finance"].includes(role);

  const plan = await loadPlanLines(supabase, orgId, PLAN_FY);
  const revenue = plan.reduce((s, p) => s + committedBrokerage(p), 0);

  const paper = plan.reduce((s, p) => s + (isCommitted(p) ? paperImpact(p) : 0), 0);

  const costs = await loadPlanCosts(supabase, orgId, PLAN_FY);
  const overhead = sumCost(costs, isOverhead), dept = sumCost(costs, (c) => !!c.dept), bhCost = sumCost(costs) - overhead - dept;

  const { data: ob } = await supabase
    .from("aop_opening_balances").select("*").eq("org_id", orgId).eq("fiscal_year", PLAN_FY).maybeSingle();
  const opening: Opening = { ...DEFAULT_OPENING };
  if (ob) {
    OPENING_KEYS.forEach((k) => {
      const v = (ob as any)[k];
      if (v != null) (opening as any)[k] = Number(v);
    });
  }

  const { data: monthly } = await supabase.rpc("fn_monthly_pl", { p_org_id: orgId });
  const rev = (monthly ?? []).map((m: any) => Number(m.revenue) || 0);
  const positive = rev.filter((x: number) => x > 0);
  const avg = positive.length ? positive.reduce((s: number, x: number) => s + x, 0) / positive.length : 1;
  const weights = rev.length === 12 ? rev.map((x: number) => (x > 0 ? x : avg)) : new Array(12).fill(1 / 12);

  return { role, isBH, canEdit, planFy: PLAN_FY, aop: { revenue, bhCost, overhead, dept }, paper, opening, weights };
}
