import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const id = z.string().uuid();
const Body = z.object({
  mds: z.array(z.object({ id, name: z.string().trim().min(1).max(120), user_id: id.nullable() })).max(200),
  units: z.record(id, id.nullable()),
  branches: z.record(id, id.nullable()),
});

/** Saves the Reporting Structure screen, all of it or none of it. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const { data: m } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!["owner", "cfo"].includes((m as any)?.role)) return NextResponse.json({ error: "Only the Owner or CFO can change the reporting structure." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Every Managing Director needs a name." }, { status: 400 });
  const { mds, units, branches } = parsed.data;
  const logins = mds.map((d) => d.user_id).filter(Boolean);
  if (new Set(logins).size < logins.length) return NextResponse.json({ error: "Two Managing Directors have the same login." }, { status: 400 });

  const { error } = await supabase.rpc("fn_save_reporting", { p_org: (m as any).org_id, p_mds: mds, p_units: units, p_branches: branches });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  await logAudit(supabase, {
    orgId: (m as any).org_id, user, role: (m as any).role, action: "org.reporting", entity: "managing_directors",
    summary: `Changed the reporting structure: ${mds.length} Managing Directors, ${Object.values(units).filter(Boolean).length} directors assigned`, metadata: { mds, units, branches },
  });
  return NextResponse.json({ ok: true });
}
