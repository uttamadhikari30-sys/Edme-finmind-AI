import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { loadCostConfig, rupeesToPct, type CostProfile } from "@/lib/pl/cost-config";
import { COST_LEAVES } from "@/lib/pl/head-structure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROPAGATE = ["/cost-control", "/pl", "/aop-management-pl", "/management-pl-mom"];
const VALID = new Set<string>(COST_LEAVES);

/**
 * POST /api/cost-config/save
 * Body: { profile: 'actual'|'plan', heads: [{ code, amount }] }  (amount in ₹)
 * Upserts the editable cost heads as a % of the profile's revenue. For this year they
 * split the cost booked in the ledger; for next year they set it. A single save flows
 * to MIS, AOP, MoM & the assistant.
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
  const role = ((member as any).role as string).toLowerCase();
  if (!["owner", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance or the Owner can edit expense heads." }, { status: 403 });
  }

  const body = (await req.json()) as { profile?: string; heads?: { code?: string; amount?: number }[] };
  const profile = body.profile === "plan" ? "plan" : body.profile === "actual" ? "actual" : null;
  if (!profile) return NextResponse.json({ error: "Select Actual or AOP." }, { status: 400 });

  const cost = await loadCostConfig(supabase, orgId);
  const rows = (body.heads ?? [])
    .filter((h) => h && typeof h.code === "string" && VALID.has(h.code) && Number.isFinite(Number(h.amount)))
    .map((h) => ({
      org_id: orgId,
      profile,
      leaf_code: h.code as string,
      pct_of_rev: Math.max(0, rupeesToPct(profile as CostProfile, Number(h.amount), cost)),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }));

  if (!rows.length) return NextResponse.json({ error: "There are no valid expense heads to save." }, { status: 400 });

  const { error } = await supabase.from("cost_config").upsert(rows, { onConflict: "org_id,profile,leaf_code" });
  if (error) { console.error("cost_config.save", error.message); return NextResponse.json({ error: "The cost percentages were not saved. Please try again." }, { status: 500 }); }

  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "cost_config.save",
    entity: "cost_config",
    summary: `Updated ${rows.length} ${profile} cost head${rows.length === 1 ? "" : "s"}`,
    metadata: { profile, heads: rows.map((r) => r.leaf_code) },
  });

  for (const p of PROPAGATE) revalidatePath(p);
  return NextResponse.json({ ok: true, saved: rows.length });
}
