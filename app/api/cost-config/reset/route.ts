import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { defaultCostPct } from "@/lib/pl/head-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROPAGATE = ["/cost-control", "/pl", "/aop-management-pl", "/management-pl-mom"];

/**
 * POST /api/cost-config/reset
 * Re-seeds both profiles from the calibrated default PCT, restoring the baseline
 * (₹1,400 Cr revenue / ₹150 Cr PBT). Used to recover from a bad edit/upload.
 */
export async function POST(_req: NextRequest) {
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
  const role = ((member as any).role as string).toLowerCase();
  if (!["owner", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance or the Owner can reset expense heads." }, { status: 403 });
  }

  const base = defaultCostPct();
  const rows = (["actual", "plan"] as const).flatMap((profile) =>
    Object.entries(base).map(([leaf_code, pct_of_rev]) => ({
      org_id: orgId,
      profile,
      leaf_code,
      pct_of_rev,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }))
  );

  const { error } = await supabase.from("cost_config").upsert(rows, { onConflict: "org_id,profile,leaf_code" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "cost_config.reset",
    entity: "cost_config",
    summary: "Reset all cost heads to the calibrated default",
    metadata: { heads: rows.length },
  });

  for (const p of PROPAGATE) revalidatePath(p);
  return NextResponse.json({ ok: true });
}
