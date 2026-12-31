import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveShared } from "@/lib/aop/plan-costs";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, action: "freeze" | "reopen" }: Finance freezes mid office and support cost. It can then no
 *  longer change, and each Business Head sees the full P&L of the vertical. Each vertical's part of the department
 *  sheets is saved with it, as it stands. A locked AOP must be reopened first. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return no("Only Finance can freeze mid office and support cost.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; action?: string };
  const fy = body.fiscal_year?.trim(), frozen = body.action === "freeze";
  if (!fy || !/^FY \d{4}-\d{2}$/.test(fy) || (!frozen && body.action !== "reopen")) return no("The request could not be read. Please refresh the page and try again.");

  if (!frozen) {
    const { data: ver, error } = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
    if (error) return no("The AOP could not be read. Please try again.", 500);
    if (["frozen", "approved"].includes((ver as any)?.status)) return no(`The ${fy} AOP is locked. Reopen it in Board Review first.`, 409);
  } else {
    const failed = await saveShared(supabase, orgId, fy);
    if (failed) { console.error("aop.freeze_overhead", failed); return no("The department cost could not be saved with the verticals, so nothing is frozen. Please try again.", 500); }
  }

  const { data: saved, error } = await supabase.from("aop_overhead_status")
    .upsert({ org_id: orgId, fiscal_year: fy, frozen, frozen_by: frozen ? user.id : null, frozen_at: frozen ? new Date().toISOString() : null }, { onConflict: "org_id,fiscal_year" }).select("id");
  if (error || !saved?.length) { console.error("aop.freeze_overhead", error?.message); return no(`The cost was not ${frozen ? "frozen" : "reopened"}. Please try again.`, 500); }

  await logAudit(supabase, { orgId, user, role, action: frozen ? "aop.freeze_overhead" : "aop.reopen_overhead", entity: "aop_overhead_status", summary: `${frozen ? "Froze" : "Reopened"} mid office and support cost for ${fy}`, metadata: { fiscal_year: fy, frozen } });
  return NextResponse.json({ ok: true, frozen });
}
