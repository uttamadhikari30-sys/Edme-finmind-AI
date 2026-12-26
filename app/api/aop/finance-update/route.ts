import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { computeVerticalEconomics, priorFiscalYear } from "@/lib/aop/economics";
import { replaceRows } from "@/lib/replace-rows";
import { OVERHEAD_LINE } from "@/lib/aop/economics";

const OVERHEAD = ["mid_office", "back_office"];

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/finance-update
 * Body: { fiscal_year, business_unit_id, overhead_cost }
 *
 * Finance posts the mid-office & support cost for a submitted vertical. The
 * Estimated Profit (operating − overhead) is recomputed and the submission
 * moves to `finance_updated`, ready for CEO / CFO sign-off. BHs can't do this.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });

  const { data: member } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });
  const orgId = (member as any).org_id as string;
  const role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance can post Mid Office and Support cost." }, { status: 403 });
  }

  const body = (await req.json()) as {
    fiscal_year?: string;
    business_unit_id?: string;
    overhead_cost?: number;
  };
  const fy = body.fiscal_year?.trim();
  const buId = body.business_unit_id;
  if (!fy || !buId) return NextResponse.json({ error: "fiscal_year and business_unit_id required" }, { status: 400 });

  const { data: sub } = await supabase
    .from("aop_submissions")
    .select("id, status, operating_profit")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  if (!sub) return NextResponse.json({ error: "This vertical has not submitted its AOP yet." }, { status: 409 });
  if (!["submitted", "finance_updated"].includes((sub as any).status)) {
    return NextResponse.json({ error: `Plan is ${(sub as any).status}, so cost cannot be updated.` }, { status: 409 });
  }

  // Mid & support cost lives in the Cost Planner. A figure typed here is stored
  // there as one line, so the board, the P&L and this page always agree.
  const { data: held, error: heldErr } = await supabase
    .from("aop_cost_lines").select("label, amount").eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy).in("category", OVERHEAD);
  if (heldErr) return NextResponse.json({ error: heldErr.message }, { status: 500 });
  let overhead = (held ?? []).reduce((t: number, l: any) => t + (Number(l.amount) || 0), 0);
  const typed = Math.max(0, Number(body.overhead_cost) || 0);
  if (typed !== overhead && (held ?? []).every((l: any) => l.label === OVERHEAD_LINE)) {
    const { data: oh } = await supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
    if ((oh as any)?.frozen) return NextResponse.json({ error: `Mid & support cost for ${fy} is frozen. Reopen it in the Cost Planner first.` }, { status: 409 });
    const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy).in("category", OVERHEAD),
      typed ? [{ org_id: orgId, fiscal_year: fy, business_unit_id: buId, category: "mid_office", label: OVERHEAD_LINE, headcount: 0, ctc_annual: 0, amount: typed, entered_by: "finance" }] : []);
    if (failed) return NextResponse.json({ error: failed }, { status: 500 });
    overhead = typed;
  }

  // Recompute from the (locked) saved plan so operating profit stays authoritative.
  const econ = await computeVerticalEconomics(supabase, orgId, buId, fy, priorFiscalYear(fy));
  const now = new Date().toISOString();

  const { data: saved, error } = await supabase
    .from("aop_submissions")
    .update({
      committed_brokerage: econ.committedBrokerage,
      own_cost: econ.ownCost,
      operating_profit: econ.operatingProfit,
      overhead_cost: overhead,
      estimated_profit: econ.operatingProfit - overhead,
      status: "finance_updated",
      finance_by: user.id,
      finance_at: now,
      updated_at: now,
    })
    .eq("id", (sub as any).id)
    .select("id");
  if (error || !saved?.length) return NextResponse.json({ error: error?.message ?? "No changes were made. The AOP has moved to the next stage, or your role does not permit this posting." }, { status: 409 });

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.finance_update",
    entity: "aop_submissions",
    summary: `Posted mid & support cost for a vertical — ${fy}`,
    metadata: {
      fiscal_year: fy,
      business_unit_id: buId,
      overhead_cost: overhead,
      estimated_profit: econ.operatingProfit - overhead,
    },
  });

  return NextResponse.json({
    ok: true,
    status: "finance_updated",
    estimated_profit: econ.operatingProfit - overhead,
  });
}
