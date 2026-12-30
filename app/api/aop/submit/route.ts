import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { IN_REVIEW } from "@/lib/aop/status";
import { logAudit } from "@/lib/audit";
import { computeVerticalEconomics } from "@/lib/aop/economics";
import { loadTargets, shortOf } from "@/lib/aop/targets";
import { ownVertical } from "@/lib/own-vertical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/submit
 * Body: { fiscal_year, business_unit_id?, gap_note? }
 *
 * A Business Head submits their vertical's AOP for review. Economics are
 * recomputed server-side from the saved plan + cost lines (never trusted from
 * the client), the stance is locked in, and the plan becomes read-only until
 * the board requests changes. A plan below its issued target needs a reason.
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

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; gap_note?: string };
  const fy = body.fiscal_year?.trim();
  if (!fy) return NextResponse.json({ error: "The request could not be read. Please refresh the page and try again." }, { status: 400 });

  // Resolve the vertical: BHs submit their own; the owner may pass one.
  let buId = body.business_unit_id ?? null;
  if (role === "bh") {
    buId = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!buId) return NextResponse.json({ error: "No vertical has been assigned to you." }, { status: 403 });
  } else if (role !== "owner") {
    return NextResponse.json({ error: "Only the vertical's Business Head can submit its plan." }, { status: 403 });
  }
  if (!buId) return NextResponse.json({ error: "Choose a vertical." }, { status: 400 });

  // Don't re-submit something already in review / approved.
  const { data: existing } = await supabase
    .from("aop_submissions")
    .select("id, status")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  const curStatus = (existing as any)?.status as string | undefined;
  if (curStatus && IN_REVIEW.includes(curStatus)) {
    return NextResponse.json(
      { error: curStatus === "approved" ? "This plan is already approved." : "This plan is already submitted." },
      { status: 409 }
    );
  }

  const { data: ver } = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  if (["frozen", "approved"].includes((ver as any)?.status)) {
    return NextResponse.json({ error: `AOP ${fy} is locked.` }, { status: 409 });
  }

  const [econ, targets] = await Promise.all([computeVerticalEconomics(supabase, orgId, buId, fy), loadTargets(supabase, orgId, fy)]);
  if (econ.planLines === 0) {
    return NextResponse.json({ error: "Save at least one client line before submission." }, { status: 400 });
  }

  const short = shortOf(targets.of(buId), econ.committedBrokerage), reason = String(body.gap_note ?? "").trim().slice(0, 1000);
  if (short && !reason) return NextResponse.json({ error: "The plan is below its revenue target. Submit it again with the reason." }, { status: 422 });

  const now = new Date().toISOString();
  const row = {
    org_id: orgId,
    business_unit_id: buId,
    fiscal_year: fy,
    status: "submitted",
    stance: econ.stance,
    committed_brokerage: econ.committedBrokerage,
    own_cost: econ.ownCost,
    operating_profit: econ.operatingProfit,
    overhead_cost: 0,
    estimated_profit: econ.operatingProfit,
    growth_pct: econ.growthPct,
    submitted_by: user.id,
    submitted_at: now,
    finance_by: null,
    finance_at: null,
    decided_by: null,
    decided_at: null,
    decision_note: null,
    updated_at: now,
    ...(targets.ready && { gap_note: short ? reason : null }),
  };

  // The database sends it to the vertical's Managing Director first, if it has one.
  const { data: saved, error } = await supabase
    .from("aop_submissions")
    .upsert(row, { onConflict: "org_id,business_unit_id,fiscal_year" })
    .select("status")
    .single();
  if (error) { console.error("aop.submit", error.message); return NextResponse.json({ error: "The AOP was not submitted. Please try again." }, { status: 500 }); }
  const status = (saved as any).status as string;

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.submit",
    entity: "aop_submissions",
    summary: `Submitted AOP plan (${econ.stance}) to ${status === "md_review" ? "the Managing Director" : "Finance"}, ${fy}`,
    metadata: {
      fiscal_year: fy,
      business_unit_id: buId,
      stance: econ.stance,
      operating_profit: econ.operatingProfit,
      ...(short && { below_target: Math.round(short), reason }),
    },
  });

  return NextResponse.json({ ok: true, status, stance: econ.stance });
}
