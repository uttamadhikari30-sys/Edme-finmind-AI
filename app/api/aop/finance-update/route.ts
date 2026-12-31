import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { computeVerticalEconomics, OVERHEAD_LINE } from "@/lib/aop/economics";
import { isOverhead, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { replaceRows } from "@/lib/replace-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, business_unit_id, overhead_cost }: Finance adds mid office and support cost to a
 *  submitted plan, which makes it ready for the CEO / CFO. The amount is kept in the Cost Planner, so Board
 *  Review, the P&L and Approvals always agree. It is Finance's own part: what the department sheets hold is
 *  shared by the Allocation Rules and comes on top of it. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return no("Only Finance can add mid office and support cost.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; overhead_cost?: number };
  const fy = body.fiscal_year?.trim(), unit = body.business_unit_id, typed = Number(body.overhead_cost ?? 0);
  if (!fy || !unit) return no("The request could not be read. Please refresh the page and try again.");
  if (!(typed >= 0 && typed <= 1e12)) return no("Enter the cost as an amount in rupees.");

  const [sub, ver, frozen] = await Promise.all([
    supabase.from("aop_submissions").select("id, status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
  ]);
  if (sub.error || ver.error || frozen.error) return no("The plan could not be read. Please try again.", 500);
  const was = (sub.data as any)?.status as string | undefined;
  if (["frozen", "approved"].includes((ver.data as any)?.status)) return no(`The ${fy} AOP is locked. Reopen it in Board Review first.`, 409);
  if (was !== "submitted" && was !== "finance_updated") return no(was === "approved" ? "This AOP is approved. Return it for revision before changing its cost." : "This AOP is not with Finance.", 409);

  const cost = (await loadPlanCosts(supabase, orgId, fy, unit)).filter(isOverhead), held = cost.filter((l) => !l.shared), departments = sumCost(cost, (l) => !!l.shared);
  let overhead = sumCost(cost);
  if (typed !== sumCost(held) && held.every((l) => l.label === OVERHEAD_LINE)) {
    if ((frozen.data as any)?.frozen) return no(`Mid office and support cost for ${fy} is frozen. Reopen it in the Cost Planner first.`, 409);
    const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).in("category", ["mid_office", "back_office"]),
      typed ? [{ org_id: orgId, fiscal_year: fy, business_unit_id: unit, category: "mid_office", label: OVERHEAD_LINE, headcount: 0, ctc_annual: 0, amount: typed, entered_by: "finance" }] : []);
    if (failed) { console.error("aop.finance_update", failed); return no("The cost was not saved. Please try again.", 500); }
    overhead = typed + departments;
  }

  const econ = await computeVerticalEconomics(supabase, orgId, unit, fy), now = new Date().toISOString(), profit = econ.operatingProfit - overhead;
  const { data: saved, error } = await supabase.from("aop_submissions").update({
    committed_brokerage: econ.committedBrokerage, own_cost: econ.ownCost, operating_profit: econ.operatingProfit, overhead_cost: overhead, estimated_profit: profit,
    status: "finance_updated", finance_by: user.id, finance_at: now, updated_at: now,
  }).eq("id", (sub.data as any).id).eq("status", was).select("id");
  if (error || !saved?.length) return no("The cost was not added, as the AOP has moved to another step. Please refresh the page.", 409);

  await logAudit(supabase, { orgId, user, role, action: "aop.finance_update", entity: "aop_submissions", summary: `Added mid office and support cost to a vertical's ${fy} AOP`, metadata: { fiscal_year: fy, business_unit_id: unit, overhead_cost: overhead, estimated_profit: profit } });
  return NextResponse.json({ ok: true, status: "finance_updated", estimated_profit: profit });
}
