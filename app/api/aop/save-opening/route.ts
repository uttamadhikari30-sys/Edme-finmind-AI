import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { OPENING_KEYS } from "@/lib/aop-financials";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, opening }: Finance saves the opening balance sheet and the assumptions behind the AOP
 *  statements. `opening` holds every key of OPENING_KEYS; one that is missing is refused, never saved as zero.
 *  Closed once the AOP is frozen or approved. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return no("The opening balance sheet is entered by Finance.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; opening?: Record<string, unknown> };
  const fy = body.fiscal_year?.trim(), opening = body.opening;
  if (!fy || !/^FY \d{4}-\d{2}$/.test(fy) || !opening || typeof opening !== "object") return no("The opening balance sheet could not be read. Please refresh the page and try again.");
  const patch: Record<string, number> = {};
  for (const k of OPENING_KEYS as string[]) {
    const v = opening[k];
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 1e12) return no("One of the opening balances or assumptions is not a number. Please check the form and save again.");
    patch[k] = v;
  }

  const { data: ver, error: unread } = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  if (unread) return no("The AOP could not be read. Please try again.", 500);
  if (["frozen", "approved"].includes((ver as any)?.status)) return no(`The ${fy} AOP is locked. Reopen it in Board Review first.`, 409);

  const { data: saved, error } = await supabase.from("aop_opening_balances").upsert({ org_id: orgId, fiscal_year: fy, ...patch, updated_at: new Date().toISOString() }, { onConflict: "org_id,fiscal_year" }).select("id");
  if (error || !saved?.length) { console.error("aop.save_opening", error?.message); return no("The opening balance sheet was not saved. Please try again.", 500); }

  await logAudit(supabase, { orgId, user, role, action: "aop.save_opening", entity: "aop_opening_balances", summary: `Saved the opening balance sheet and assumptions for ${fy}`, metadata: { fiscal_year: fy } });
  return NextResponse.json({ ok: true });
}
