import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { IN_REVIEW } from "@/lib/aop/status";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";
import { replaceRows } from "@/lib/replace-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/save-costs
 * Body: { fiscal_year, lines: [{ category, label, headcount, ctc_annual, amount }] }
 *
 * A Business Head saves their vertical's own cost plan: new hiring and
 * direct costs (rent, travel, etc.). Mid-office and back-office are entered
 * by Finance and are NOT visible to the Business Head.
 * Replaces the BH's existing cost lines for that vertical + FY.
 * For hiring lines, amount = headcount × ctc_annual.
 */
const BH_CATEGORIES = ["hiring", "direct"];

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

  const body = (await req.json()) as { fiscal_year?: string; business_unit_id?: string; lines?: any[] };
  const fy = body.fiscal_year?.trim();
  if (!fy) return NextResponse.json({ error: "fiscal_year required" }, { status: 400 });

  let buId = body.business_unit_id ?? null;
  if (role === "bh") {
    buId = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!buId) return NextResponse.json({ error: "No vertical has been assigned to you." }, { status: 403 });
  } else if (role !== "owner") {
    return NextResponse.json({ error: "You have view-only access to this vertical's plan." }, { status: 403 });
  }
  if (!buId) return NextResponse.json({ error: "business_unit_id required" }, { status: 400 });

  // Block edits while this vertical's plan is in review or approved.
  const { data: subRow } = await supabase
    .from("aop_submissions")
    .select("status")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  const subStatus = (subRow as any)?.status as string | undefined;
  if (subStatus && IN_REVIEW.includes(subStatus)) {
    return NextResponse.json(
      { error: `Plan is ${subStatus.replace("_", " ")} and locked. The approver must request changes before it can be edited.` },
      { status: 409 }
    );
  }

  // Guard against a frozen AOP
  const { data: ver } = await supabase
    .from("aop_versions")
    .select("status")
    .eq("org_id", orgId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  if (ver && ["frozen", "approved"].includes((ver as any).status)) {
    return NextResponse.json({ error: `AOP ${fy} is locked.` }, { status: 409 });
  }

  const rows = (body.lines ?? [])
    .filter((l) => l && BH_CATEGORIES.includes(l.category) && (l.label || l.amount || l.headcount))
    .map((l) => {
      const headcount = Number(l.headcount) || 0;
      // New hires carry Fixed + Variable CTC; total CTC = fixed + variable.
      // Fall back to a legacy single ctc_annual if fixed/variable are absent.
      const fixed = Number(l.ctc_fixed) || 0;
      const variable = Number(l.ctc_variable) || 0;
      const ctc = fixed + variable || Number(l.ctc_annual) || 0;
      const amount = l.category === "hiring" ? headcount * ctc : Number(l.amount) || 0;
      return {
        org_id: orgId,
        fiscal_year: fy,
        business_unit_id: buId,
        category: l.category,
        label: l.label ?? null,
        headcount,
        ctc_fixed: l.category === "hiring" ? (fixed || ctc) : 0,
        ctc_variable: l.category === "hiring" ? variable : 0,
        ctc_annual: ctc,
        amount,
        entered_by: "bh",
      };
    });

  const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy).in("category", BH_CATEGORIES), rows);
  if (failed) return NextResponse.json({ error: `The changes were not saved. The earlier cost lines are unchanged. ${failed}` }, { status: 500 });

  const total = rows.reduce((s, r) => s + r.amount, 0);
  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.save_costs",
    entity: "aop_cost_lines",
    summary: `Saved vertical cost plan (${rows.length} lines) for ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, lines: rows.length, total_cost: total },
  });
  return NextResponse.json({ ok: true, lines: rows.length, total_cost: total });
}
