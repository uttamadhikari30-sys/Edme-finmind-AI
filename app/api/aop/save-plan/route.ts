import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { IN_REVIEW } from "@/lib/aop/status";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";
import { replaceRows } from "@/lib/replace-rows";
import { committedBrokerage } from "@/lib/aop/economics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/save-plan
 * Body: { fiscal_year, lines: [{ client_id, product_line_id, basis,
 *          last_year_premium, planned_premium, brokerage_pct, conversion_pct, included }] }
 *
 * Saves a Business Head's AOP plan for their own vertical and a fiscal year.
 * Replaces any existing (non-frozen) lines for that vertical + FY.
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
  const role = (member as any).role as string;

  // Resolve the caller's vertical (BHs plan their own; admins may pass business_unit_id)
  const body = (await req.json()) as {
    fiscal_year?: string;
    business_unit_id?: string;
    lines?: any[];
  };
  const fy = body.fiscal_year?.trim();
  if (!fy) return NextResponse.json({ error: "fiscal_year required" }, { status: 400 });

  let buId = body.business_unit_id ?? null;
  if (role === "bh") {
    buId = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!buId) return NextResponse.json({ error: "No vertical has been assigned to you." }, { status: 403 });
  } else if (role !== "owner") {
    // The Business Head owns the plan; Admin (owner) may correct any vertical.
    // Finance / CEO / CFO can view every vertical but not edit.
    return NextResponse.json({ error: "You have view-only access to this vertical's plan." }, { status: 403 });
  }
  if (!buId) return NextResponse.json({ error: "business_unit_id required" }, { status: 400 });

  // Block edits while this vertical's plan is in review or approved.
  const { data: sub } = await supabase
    .from("aop_submissions")
    .select("status")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  const subStatus = (sub as any)?.status as string | undefined;
  if (subStatus && IN_REVIEW.includes(subStatus)) {
    return NextResponse.json(
      { error: `Plan is ${subStatus.replace("_", " ")} and locked. The approver must request changes before it can be edited.` },
      { status: 409 }
    );
  }

  // Ensure an AOP version exists for this FY (draft) and is not frozen/approved
  const { data: ver } = await supabase
    .from("aop_versions")
    .select("id, status")
    .eq("org_id", orgId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  let versionId = (ver as any)?.id as string | undefined;
  if (ver && ["frozen", "approved"].includes((ver as any).status)) {
    return NextResponse.json({ error: `AOP ${fy} is ${(ver as any).status} and locked.` }, { status: 409 });
  }
  if (!versionId) {
    const { data: created, error: verErr } = await supabase
      .from("aop_versions")
      .insert({ org_id: orgId, fiscal_year: fy, status: "draft" })
      .select("id")
      .single();
    if (verErr) return NextResponse.json({ error: verErr.message }, { status: 500 });
    versionId = (created as any).id;
  }

  const rows = (body.lines ?? [])
    .filter((l) => l && l.included !== false)
    .map((l) => ({
      org_id: orgId,
      aop_version_id: versionId,
      fiscal_year: fy,
      business_unit_id: buId,
      client_id: l.client_id ?? null,
      product_line_id: l.product_line_id ?? null,
      basis: l.basis === "new" ? "new" : "renewal",
      last_year_premium: Number(l.last_year_premium) || 0,
      ytd_actual: Number(l.ytd_actual) || 0,
      est_dec: Number(l.est_dec) || 0,
      est_jan: Number(l.est_jan) || 0,
      est_feb: Number(l.est_feb) || 0,
      est_mar: Number(l.est_mar) || 0,
      estimate_4mo:
        (Number(l.est_dec) || 0) + (Number(l.est_jan) || 0) + (Number(l.est_feb) || 0) + (Number(l.est_mar) || 0) ||
        Number(l.estimate_4mo) || 0,
      planned_premium: Number(l.planned_premium) || 0,
      brokerage_pct: Number(l.brokerage_pct) || 0,
      irdai_pct: Number(l.irdai_pct) || 0,
      conversion_pct: Number.isFinite(Number(l.conversion_pct ?? NaN)) ? Number(l.conversion_pct) : 100,
      included: true,
    }));

  const failed = await replaceRows(supabase, "aop_plan_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy), rows);
  if (failed) return NextResponse.json({ error: `The changes were not saved. Your earlier plan is unchanged. ${failed}` }, { status: 500 });

  const plannedBrokerage = rows.reduce((s, r) => s + committedBrokerage(r), 0);

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.save_plan",
    entity: "aop_plan_lines",
    summary: `Saved AOP revenue plan (${rows.length} lines) for ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, lines: rows.length, planned_brokerage: plannedBrokerage },
  });

  return NextResponse.json({ ok: true, lines: rows.length, planned_brokerage: plannedBrokerage });
}
