import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/save-le
 * Body: { fiscal_year, lines: [{ period_label, premium, brokerage_pct, conversion_pct, pipeline }] }
 *
 * A Business Head saves the Latest Estimate for their vertical's FUTURE months.
 * Replaces their existing LE lines for that vertical + FY.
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
  const role = ((member as any).role as string)?.toLowerCase();

  const body = (await req.json()) as { fiscal_year?: string; business_unit_id?: string; lines?: any[] };
  const fy = body.fiscal_year?.trim();
  if (!fy) return NextResponse.json({ error: "fiscal_year required" }, { status: 400 });

  let buId = body.business_unit_id ?? null;
  if (role === "bh") {
    buId = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!buId) return NextResponse.json({ error: "No vertical has been assigned to you." }, { status: 403 });
  } else if (!["owner", "cfo", "ceo"].includes(role)) {
    return NextResponse.json({ error: "You do not have permission to perform this action." }, { status: 403 });
  }
  if (!buId) return NextResponse.json({ error: "business_unit_id required" }, { status: 400 });


  const rows = (body.lines ?? [])
    .filter((l) => l && l.period_label && (l.premium || l.pipeline))
    .map((l) => ({
      org_id: orgId,
      fiscal_year: fy,
      business_unit_id: buId,
      period_label: String(l.period_label),
      premium: Number(l.premium) || 0,
      brokerage_pct: Number(l.brokerage_pct) || 0,
      conversion_pct: Number(l.conversion_pct) || 0,
      pipeline: Number(l.pipeline) || 0,
      entered_by: role === "bh" ? "bh" : "finance",
    }));

  // One row per month: write the months given, then clear the ones left empty.
  if (rows.length) {
    const { error } = await supabase.from("le_forecast_lines").upsert(rows, { onConflict: "org_id,business_unit_id,fiscal_year,period_label" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  let clear = supabase.from("le_forecast_lines").delete().eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy);
  if (rows.length) clear = clear.not("period_label", "in", `(${rows.map((r) => `"${r.period_label.replace(/["\\]/g, "")}"`).join(",")})`);
  const { error: clearErr } = await clear;
  if (clearErr) return NextResponse.json({ error: clearErr.message }, { status: 500 });

  // LE committed revenue from these future months
  const leRevenue = rows.reduce(
    (s, r) => s + ((r.premium + (r.pipeline * r.conversion_pct) / 100) * r.brokerage_pct) / 100,
    0
  );
  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.save_le",
    entity: "le_forecast_lines",
    summary: `Saved Latest Estimate (${rows.length} lines) for ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, lines: rows.length, le_future_revenue: leRevenue },
  });

  return NextResponse.json({ ok: true, lines: rows.length, le_future_revenue: leRevenue });
}
