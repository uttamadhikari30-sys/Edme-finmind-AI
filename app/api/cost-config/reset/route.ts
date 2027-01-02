import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { RULES_FROM } from "@/lib/allocation/model";
import { logAudit } from "@/lib/audit";
import { defaultCostPct } from "@/lib/pl/head-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/cost-config/reset: the expense heads from FY 2027-28 on go back to the standard split. */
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
  if (!["owner", "cfo", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance, the CFO or the Owner can reset expense heads." }, { status: 403 });
  }

  const base = defaultCostPct();
  const rows = Object.entries(base).map(([leaf_code, pct_of_rev]) => ({
    org_id: orgId,
    profile: "plan",
    leaf_code,
    pct_of_rev,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("cost_config").upsert(rows, { onConflict: "org_id,profile,leaf_code" });
  if (error) { console.error("cost_config.reset", error.message); return NextResponse.json({ error: "The expense heads were not reset. Please try again." }, { status: 500 }); }

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "cost_config.reset",
    entity: "cost_config",
    summary: `Reset the expense heads from ${RULES_FROM} to the standard split`,
    metadata: { heads: rows.length },
  });

  revalidatePath("/", "layout"); // every P&L depends on this
  return NextResponse.json({ ok: true });
}
