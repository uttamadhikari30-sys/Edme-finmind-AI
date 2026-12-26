import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/approve
 * Body: { fiscal_year, business_unit_id, action: "approve" | "request_changes", note? }
 *
 * CEO / CFO sign-off on a vertical's submitted plan.
 *   approve         → status "approved"          (locked, final)
 *   request_changes → status "changes_requested" (unlocks the BH to edit)
 * Approval requires Finance to have posted mid & support first.
 */
const BOARD_ROLES = ["owner", "cfo", "ceo"];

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
  if (!BOARD_ROLES.includes(role)) {
    return NextResponse.json({ error: "Only the CEO or CFO can approve an AOP." }, { status: 403 });
  }

  const body = (await req.json()) as {
    fiscal_year?: string;
    business_unit_id?: string;
    action?: string;
    note?: string;
  };
  const fy = body.fiscal_year?.trim();
  const buId = body.business_unit_id;
  const action = body.action;
  if (!fy || !buId) return NextResponse.json({ error: "fiscal_year and business_unit_id required" }, { status: 400 });
  if (!["approve", "request_changes"].includes(action ?? "")) {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const { data: sub } = await supabase
    .from("aop_submissions")
    .select("id, status")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  if (!sub) return NextResponse.json({ error: "This vertical has not submitted its AOP yet." }, { status: 409 });
  const status = (sub as any).status as string;

  if (status === "md_review") return NextResponse.json({ error: "The Managing Director must approve this AOP first." }, { status: 409 });
  if (action === "approve" && status !== "finance_updated") {
    return NextResponse.json(
      { error: "Finance must post Mid Office and Support cost before approval." },
      { status: 409 }
    );
  }
  if (action === "request_changes" && !["submitted", "finance_updated"].includes(status)) {
    return NextResponse.json({ error: `Plan is ${status}, so it cannot be returned.` }, { status: 409 });
  }

  const newStatus = action === "approve" ? "approved" : "changes_requested";
  const now = new Date().toISOString();
  const { data: saved, error } = await supabase
    .from("aop_submissions")
    .update({
      status: newStatus,
      decided_by: user.id,
      decided_at: now,
      decision_note: body.note?.trim() || null,
      updated_at: now,
    })
    .eq("id", (sub as any).id)
    .eq("status", status)
    .select("id");
  if (!error && !saved?.length) return NextResponse.json({ error: "This AOP has been updated. Please refresh the page and try again." }, { status: 409 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: action === "approve" ? "aop.approve_vertical" : "aop.request_changes",
    entity: "aop_submissions",
    summary: `${action === "approve" ? "Approved" : "Requested changes on"} a vertical's AOP — ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, status: newStatus },
  });

  return NextResponse.json({ ok: true, status: newStatus });
}
