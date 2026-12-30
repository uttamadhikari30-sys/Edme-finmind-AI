import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";
import { fyFor } from "@/lib/dept-costs/model";
import { enteredRevenue, type LeEntry } from "@/lib/estimate";
import { loadMonths } from "@/lib/periods";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITS: { key: keyof LeEntry; most: number }[] = [{ key: "premium", most: 1e12 }, { key: "pipeline", most: 1e12 }, { key: "brokerage_pct", most: 100 }, { key: "conversion_pct", most: 100 }];

/**
 * POST /api/aop/save-le
 * Body: { lines: [{ period_label, premium, brokerage_pct, conversion_pct, pipeline }] }
 *
 * A Business Head's Latest Estimate for the months of this year that are not posted yet. A month with
 * nil premium is an estimate of nil; a month left out goes back to the achievement so far. What was estimated for a month since
 * posted is kept, so it can be compared with the actual.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("Your session has ended. Please sign in again.", 401);

  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return fail("Your account is not linked to an organisation.", 403);
  const orgId = member.org_id as string, role = String(member.role).toLowerCase();

  const body = (await req.json().catch(() => ({}))) as { business_unit_id?: string; fiscal_year?: string; lines?: any[] };
  const fy = fyFor(0);
  if (body.fiscal_year && body.fiscal_year !== fy) return fail(`The Latest Estimate is open for ${fy} only. Refresh the page.`, 409);

  let buId = body.business_unit_id ?? null;
  if (role === "bh") {
    buId = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!buId) return fail("No vertical has been assigned to you.", 403);
  } else if (!["owner", "cfo", "ceo"].includes(role)) return fail("You do not have permission to perform this action.", 403);
  if (!buId) return fail("Select a vertical.", 400);

  const { year, endedIds } = await loadMonths(supabase, orgId), open = year.filter((p) => !endedIds.has(p.id)).map((p) => p.period_label);

  const rows = [];
  for (const l of (body.lines ?? []).filter((l) => l?.period_label && (l.premium != null || l.pipeline != null))) {
    const label = String(l.period_label);
    if (!open.includes(label)) return fail(`${label} has been posted, so it can no longer be estimated. Refresh the page.`, 409);
    const e = Object.fromEntries(LIMITS.map(({ key }) => [key, Number(l[key] ?? 0)])) as LeEntry;
    if (LIMITS.some(({ key, most }) => !(e[key] >= 0 && e[key] <= most))) return fail(`Check the figures for ${label}.`, 400);
    rows.push({ org_id: orgId, fiscal_year: fy, business_unit_id: buId, period_label: label, ...e, entered_by: role === "bh" ? "bh" : "finance" });
  }

  // One row per month: write the months given, then clear the open ones left empty.
  if (rows.length) {
    const { data, error } = await supabase.from("le_forecast_lines").upsert(rows, { onConflict: "org_id,business_unit_id,fiscal_year,period_label" }).select("period_label");
    if (error || data?.length !== rows.length) return fail("The estimate could not be saved. Please try again.", error ? 500 : 403);
  }
  const left = open.filter((label) => !rows.some((r) => r.period_label === label));
  if (left.length) {
    const { error } = await supabase.from("le_forecast_lines").delete().eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy).in("period_label", left);
    if (error) return fail("The months left empty could not be cleared. Please save again.", 500);
  }

  const revenue = rows.reduce((t, r) => t + enteredRevenue(r), 0);
  await logAudit(supabase, {
    orgId, user, role, action: "aop.save_le", entity: "le_forecast_lines",
    summary: `Saved Latest Estimate (${rows.length} of ${open.length} open months) for ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, lines: rows.length, le_future_revenue: revenue },
  });
  return NextResponse.json({ ok: true, lines: rows.length, le_future_revenue: revenue });
}
