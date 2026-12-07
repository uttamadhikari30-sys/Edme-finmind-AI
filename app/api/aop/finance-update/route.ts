import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { computeVerticalEconomics, priorFiscalYear } from "@/lib/aop/economics";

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
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { data: member } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "No membership" }, { status: 403 });
  const orgId = (member as any).org_id as string;
  const role = ((member as any).role as string)?.toLowerCase();
  if (role === "bh") {
    return NextResponse.json({ error: "Only Finance can post mid & support cost." }, { status: 403 });
  }

  const body = (await req.json()) as {
    fiscal_year?: string;
    business_unit_id?: string;
    overhead_cost?: number;
  };
  const fy = body.fiscal_year?.trim();
  const buId = body.business_unit_id;
  const overhead = Math.max(0, Number(body.overhead_cost) || 0);
  if (!fy || !buId) return NextResponse.json({ error: "fiscal_year and business_unit_id required" }, { status: 400 });

  const { data: sub } = await supabase
    .from("aop_submissions")
    .select("id, status, operating_profit")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  if (!sub) return NextResponse.json({ error: "This vertical hasn't submitted yet." }, { status: 409 });
  if (!["submitted", "finance_updated"].includes((sub as any).status)) {
    return NextResponse.json({ error: `Plan is ${(sub as any).status} — can't update cost now.` }, { status: 409 });
  }

  // Recompute from the (locked) saved plan so operating profit stays authoritative.
  const econ = await computeVerticalEconomics(supabase, orgId, buId, fy, priorFiscalYear(fy));
  const now = new Date().toISOString();

  const { error } = await supabase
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
    .eq("id", (sub as any).id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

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
