import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { computeVerticalEconomics } from "@/lib/aop/economics";
import { isOverhead, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { logAudit } from "@/lib/audit";
import { replaceRows } from "@/lib/replace-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS: Record<string, string> = { mid_office: "Mid office cost", back_office: "Support expenses" };
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, business_unit_id, lines: [{ category, label, amount }] }: Finance saves the mid office
 *  ("mid_office") and support ("back_office") cost of a vertical, in place of the lines saved before. Closed once
 *  the vertical is approved, or the cost or the whole AOP is frozen. A plan that is with the CEO / CFO gets the
 *  new figures at once, so the approver sees the same cost everywhere. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return no("Mid office and support cost is entered by Finance.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; lines?: any[] };
  const fy = body.fiscal_year?.trim(), unit = body.business_unit_id;
  if (!fy || !unit || !Array.isArray(body.lines) || body.lines.length > 500) return no("The cost could not be read. Please refresh the page and try again.");
  const rows: { category: string; label: string; amount: number }[] = [];
  for (const l of body.lines) {
    if (!l || !KINDS[l.category]) return no("The cost could not be read. Please refresh the page and try again.");
    const label = String(l.label ?? "").trim().slice(0, 200), amount = Math.round(Number(l.amount ?? 0) * 100) / 100;
    if (!(amount >= 0 && amount <= 1e12)) return no(`Check the amount of ${label || KINDS[l.category].toLowerCase()}. It must be between ₹0 and ₹1,00,000 Cr.`);
    if (label || amount) rows.push({ category: l.category, label: label || KINDS[l.category], amount });
  }

  const [bu, sub, ver, held] = await Promise.all([
    supabase.from("business_units").select("name").eq("org_id", orgId).eq("id", unit).maybeSingle(),
    supabase.from("aop_submissions").select("id, status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
  ]);
  if (bu.error || sub.error || ver.error || held.error) return no("The plan could not be read. Please try again.", 500);
  if (!bu.data) return no("This vertical was not found.", 404);
  const name = (bu.data as any).name as string, was = (sub.data as any)?.status as string | undefined;
  if (["frozen", "approved"].includes((ver.data as any)?.status)) return no(`The ${fy} AOP is locked. Reopen it in Board Review first.`, 409);
  if ((held.data as any)?.frozen) return no(`Mid office and support cost for ${fy} is frozen. Reopen it before changing an amount.`, 409);
  if (was === "approved") return no(`The AOP of ${name} is approved. Return it for revision in Approvals before changing its cost.`, 409);

  const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).in("category", Object.keys(KINDS)),
    rows.map((r) => ({ org_id: orgId, fiscal_year: fy, business_unit_id: unit, headcount: 0, ctc_annual: 0, entered_by: "finance", ...r })));
  if (failed) { console.error("aop.save_overhead", failed); return no("The cost was not saved. The lines saved before are unchanged. Please try again.", 500); }

  const total = rows.reduce((t, r) => t + r.amount, 0);
  let warning: string | undefined;
  if (was === "finance_updated") {
    const now = new Date().toISOString(), read = await Promise.all([computeVerticalEconomics(supabase, orgId, unit, fy), loadPlanCosts(supabase, orgId, fy, unit)]).catch((e) => { console.error("aop.save_overhead", e); return null; });
    const econ = read?.[0], overhead = sumCost(read?.[1] ?? [], isOverhead); // with what the department sheets hold
    const up = econ && await supabase.from("aop_submissions").update({
      committed_brokerage: econ.committedBrokerage, own_cost: econ.ownCost, operating_profit: econ.operatingProfit, overhead_cost: overhead, estimated_profit: econ.operatingProfit - overhead,
      finance_by: user.id, finance_at: now, updated_at: now,
    }).eq("id", (sub.data as any).id).eq("status", was).select("id");
    if (!up || up.error || !up.data?.length) warning = `The cost is saved, but the submitted AOP of ${name} was not updated. Please check it in Approvals.`;
  }

  await logAudit(supabase, { orgId, user, role, action: "aop.save_overhead", entity: "aop_cost_lines", summary: `Saved mid office and support cost of ${name} (${rows.length} lines) for ${fy}`, metadata: { fiscal_year: fy, business_unit_id: unit, lines: rows.length, total_cost: total } });
  return NextResponse.json({ ok: true, lines: rows.length, total_cost: total, warning });
}
