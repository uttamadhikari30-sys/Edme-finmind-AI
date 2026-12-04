import { createClient } from "@/lib/supabase/server";
import { DEFAULT_OPENING, OPENING_KEYS, type Opening, type AopInputs } from "@/lib/aop-financials";

export const PLAN_FY = "FY 2027-28";
const CONV = 60;
export { DEFAULT_OPENING };

export type AopFinancialsData = {
  role: string;
  isBH: boolean;
  canEdit: boolean;
  planFy: string;
  aop: AopInputs;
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

  const { data: plan } = await supabase
    .from("aop_plan_lines")
    .select("planned_premium, brokerage_pct, conversion_pct, basis")
    .eq("org_id", orgId)
    .eq("fiscal_year", PLAN_FY);
  const revenue = (plan ?? []).reduce((s: number, p: any) => {
    const counts = p.basis === "renewal" || Number(p.conversion_pct) >= CONV;
    return counts ? s + (Number(p.planned_premium) * Number(p.brokerage_pct)) / 100 : s;
  }, 0);

  const { data: costs } = await supabase
    .from("aop_cost_lines").select("category, amount").eq("org_id", orgId).eq("fiscal_year", PLAN_FY);
  let bhCost = 0, overhead = 0;
  (costs ?? []).forEach((c: any) => {
    const amt = Number(c.amount) || 0;
    if (c.category === "mid_office" || c.category === "back_office") overhead += amt;
    else if (c.category === "hiring" || c.category === "direct") bhCost += amt;
  });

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

  return { role, isBH, canEdit, planFy: PLAN_FY, aop: { revenue, bhCost, overhead }, opening, weights };
}
