import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { loadPhased } from "@/lib/aop/phased";
import { saveFees, saveShared } from "@/lib/aop/plan-costs";
import { dbMessage } from "@/lib/supabase/message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/freeze
 * Body: { fiscal_year, action: "freeze" | "approve" | "reopen" }
 *
 * Only the CFO / CEO / Owner (the board) can lock or reopen an AOP.
 * freeze  → status "frozen"   (BH + Finance entry blocked)
 * approve → status "approved" (final board sign-off, also locked), and the AOP becomes
 *           what MIS compares actuals with, by vertical, account and month
 * reopen  → status "draft"    (entry re-enabled)
 * Locking also saves each vertical's part of the department sheets and the distribution fees of Retail, as they stand.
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
    return NextResponse.json({ error: "Only the CFO or CEO can freeze the AOP." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; action?: string; outstanding?: number };
  const fy = body.fiscal_year?.trim();
  const action = body.action;
  if (!fy || !/^FY \d{4}-\d{2}$/.test(fy) || !["freeze", "approve", "reopen"].includes(action ?? "")) {
    return NextResponse.json({ error: "Please reload the page and try again." }, { status: 400 });
  }

  // The Board approves what it was shown. If plans changed meanwhile, it is asked again.
  const [{ data: units, error: unitErr }, { data: subs, error: subErr }] = await Promise.all([
    supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true),
    supabase.from("aop_submissions").select("business_unit_id, status").eq("org_id", orgId).eq("fiscal_year", fy).eq("status", "approved"),
  ]);
  if (unitErr || subErr) return NextResponse.json({ error: "The vertical plans could not be checked. Please try again." }, { status: 500 });
  const done = new Set((subs ?? []).map((s: any) => s.business_unit_id)), outstanding = (units ?? []).filter((u: any) => !done.has(u.id)).length;
  if (action === "approve" && outstanding > (Number(body.outstanding) || 0)) {
    return NextResponse.json({ error: `${outstanding} vertical plans are not approved. Please reload the page and review them first.` }, { status: 409 });
  }

  if (action !== "reopen") {
    const failed = await saveShared(supabase, orgId, fy);
    if (failed) { console.error("aop.freeze", failed); return NextResponse.json({ error: "The department cost could not be saved with the verticals, so the AOP is unchanged. Please try again." }, { status: 500 }); }
    const unpaid = await saveFees(supabase, orgId, fy);
    if (unpaid) { console.error("aop.freeze", unpaid); return NextResponse.json({ error: "The distribution fees could not be saved with the verticals, so the AOP is unchanged. Please try again." }, { status: 500 }); }
  }

  if (action === "approve") {
    let lines: Awaited<ReturnType<typeof loadPhased>>["lines"];
    try { lines = (await loadPhased(supabase, orgId, fy)).lines; }
    catch (e) { console.error("aop.approve", e); return NextResponse.json({ error: "The plans could not be read. Please try again." }, { status: 500 }); }
    if (!lines.length) return NextResponse.json({ error: `No vertical has saved a plan for ${fy} yet.` }, { status: 409 });
    // Checks the totals against the saved plans once more, then approves and writes MIS in one step.
    const { error } = await supabase.rpc("fn_aop_approve", { p_fy: fy, p_lines: lines });
    if (error) return NextResponse.json({ error: dbMessage(error, "The AOP was not approved. Please try again.") }, { status: 409 });
    return NextResponse.json({ ok: true, status: "approved" });
  }

  const locking = action === "freeze", status = locking ? "frozen" : "draft";

  const { data: existing } = await supabase
    .from("aop_versions")
    .select("id")
    .eq("org_id", orgId)
    .eq("fiscal_year", fy)
    .maybeSingle();

  const patch = {
    status,
    approved_by: locking ? user.id : null,
    approved_at: locking ? new Date().toISOString() : null,
  };

  if (existing) {
    const { data: saved, error } = await supabase.from("aop_versions").update(patch).eq("id", (existing as any).id).select("id");
    if (error || !saved?.length) return NextResponse.json({ error: "The AOP was not changed. Please try again." }, { status: 500 });
  } else {
    const { error } = await supabase
      .from("aop_versions")
      .insert({ org_id: orgId, fiscal_year: fy, ...patch });
    if (error) return NextResponse.json({ error: "The AOP was not changed. Please try again." }, { status: 500 });
  }

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: `aop.${action}`,
    entity: "aop_versions",
    summary: `${locking ? "Froze" : "Reopened"} AOP ${fy}`,
    metadata: { fiscal_year: fy, status, plans_outstanding: outstanding },
  });

  return NextResponse.json({ ok: true, status });
}
