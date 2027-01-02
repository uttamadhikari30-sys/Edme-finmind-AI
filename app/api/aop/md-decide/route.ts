import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { unitLabel } from "@/lib/scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ fiscal_year: z.string().min(1).max(20), business_unit_id: z.string().uuid(), approve: z.boolean(), note: z.string().max(1000).optional() });

/** The Managing Director approves a director's AOP, or sends it back. Who may do
 *  so is decided in the database (fn_aop_md_decide). */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Something is missing in this request." }, { status: 400 });
  const { fiscal_year, business_unit_id, approve, note } = parsed.data;

  const { data: status, error } = await supabase.rpc("fn_aop_md_decide", { p_bu: business_unit_id, p_fy: fiscal_year, p_approve: approve, p_note: note ?? null });
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 409 });

  const [{ data: m }, { data: bu }] = await Promise.all([
    supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle(),
    supabase.from("business_units").select("code, name").eq("id", business_unit_id).maybeSingle(),
  ]);
  await logAudit(supabase, {
    orgId: (m as any)?.org_id, user, role: (m as any)?.role, action: approve ? "aop.md_approve" : "aop.md_send_back", entity: "aop_submissions",
    summary: `${approve ? "Approved" : "Returned"} the ${fiscal_year} AOP of ${bu ? unitLabel(bu as any) : "a vertical"} as Managing Director`,
    metadata: { fiscal_year, business_unit_id, note: note ?? null },
  });
  return NextResponse.json({ ok: true, status });
}
