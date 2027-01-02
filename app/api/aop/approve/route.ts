import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { computeVerticalEconomics } from "@/lib/aop/economics";
import { isOverhead, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { unitLabel } from "@/lib/scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, business_unit_id, action: "approve" | "request_changes", note?, profit? }: the CEO's or
 *  CFO's decision on a vertical's AOP. Approval needs Finance's cost. The figures are worked out again from the
 *  saved plan, and `profit` is the EBITDA the approver was looking at: nobody approves a figure they have not seen.
 *  Returning needs a note, also takes back an approval, and opens the plan for the Business Head. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo"].includes(role)) return no("Only the CEO or CFO can approve an AOP.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; action?: string; note?: string; profit?: number };
  const fy = body.fiscal_year?.trim(), unit = body.business_unit_id, approve = body.action === "approve", note = body.note?.trim().slice(0, 1000);
  if (!fy || !unit || (!approve && body.action !== "request_changes")) return no("The request could not be read. Please refresh the page and try again.");
  if (!approve && !note) return no("Write what has to change.");

  const [sub, ver, bu] = await Promise.all([
    supabase.from("aop_submissions").select("id, status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("business_units").select("code, name").eq("org_id", orgId).eq("id", unit).maybeSingle(),
  ]);
  if (sub.error || ver.error) return no("The plan could not be read. Please try again.", 500);
  const was = (sub.data as any)?.status as string | undefined, name = bu.data ? unitLabel(bu.data as any) : "This vertical";
  if (["frozen", "approved"].includes((ver.data as any)?.status)) return no(`The ${fy} AOP is locked. Reopen it in Board Review first.`, 409);
  if (!was || was === "draft" || was === "changes_requested") return no(`${name} has not submitted its AOP.`, 409);
  if (was === "md_review") return no("The Managing Director must approve this AOP first.", 409);
  if (approve && was === "approved") return no(`The AOP of ${name} is already approved.`, 409);
  if (approve && was !== "finance_updated") return no("Finance must add mid office and support cost before approval.", 409);

  const now = new Date().toISOString(), change: Record<string, unknown> = { status: approve ? "approved" : "changes_requested", decided_by: user.id, decided_at: now, decision_note: note || null, updated_at: now };
  if (approve) {
    const [econ, costs] = await Promise.all([computeVerticalEconomics(supabase, orgId, unit, fy), loadPlanCosts(supabase, orgId, fy, unit)]);
    const overhead = sumCost(costs, isOverhead), profit = econ.operatingProfit - overhead;
    if (!Number.isFinite(body.profit) || Math.abs(profit - Number(body.profit)) > 1) return no(`The figures of ${name} have changed since you opened this page. They are updated now. Please check them and approve again.`, 409);
    Object.assign(change, { committed_brokerage: econ.committedBrokerage, own_cost: econ.ownCost, operating_profit: econ.operatingProfit, overhead_cost: overhead, estimated_profit: profit, growth_pct: econ.growthPct, stance: econ.stance });
  }
  // Only from the step it was read at: two people cannot decide at once.
  const { data: saved, error } = await supabase.from("aop_submissions").update(change).eq("id", (sub.data as any).id).eq("status", was).select("id");
  if (error) { console.error("aop.approve", error.message); return no("The decision was not saved. Please try again.", 500); }
  if (!saved?.length) return no("Someone else has just updated this AOP. Please check it and try again.", 409);

  await logAudit(supabase, {
    orgId, user, role, action: approve ? "aop.approve_vertical" : "aop.request_changes", entity: "aop_submissions",
    summary: `${approve ? "Approved" : was === "approved" ? "Took back the approval of" : "Returned"} the ${fy} AOP of ${name}`,
    metadata: { fiscal_year: fy, business_unit_id: unit, from: was, status: change.status, note: note || null, ...(approve && { committed_brokerage: change.committed_brokerage, estimated_profit: change.estimated_profit }) },
  });
  return NextResponse.json({ ok: true, status: change.status });
}
