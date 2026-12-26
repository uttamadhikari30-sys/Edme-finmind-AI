import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { replaceRows } from "@/lib/replace-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/save-direct-costs   (Finance overhead entry)
 * Body: { fiscal_year, business_unit_id, lines: [{ category, label, amount }] }
 *   category ∈ "mid_office" | "back_office"
 *
 * Finance enters a vertical's MID-OFFICE and BACK-OFFICE overhead.
 * Business Heads cannot see or enter these. Replaces the existing
 * mid/back-office lines for that vertical + FY. Blocked once overhead is frozen.
 */
const FINANCE_CATEGORIES = ["mid_office", "back_office"];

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

  if (role === "bh") {
    return NextResponse.json({ error: "Overhead is entered by Finance." }, { status: 403 });
  }

  const body = (await req.json()) as { fiscal_year?: string; business_unit_id?: string; lines?: any[] };
  const fy = body.fiscal_year?.trim();
  const buId = body.business_unit_id;
  if (!fy) return NextResponse.json({ error: "fiscal_year required" }, { status: 400 });
  if (!buId) return NextResponse.json({ error: "business_unit_id required" }, { status: 400 });

  const { data: bu } = await supabase
    .from("business_units")
    .select("id")
    .eq("org_id", orgId)
    .eq("id", buId)
    .maybeSingle();
  if (!bu) return NextResponse.json({ error: "Unknown vertical." }, { status: 400 });

  const { data: ver } = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  if (["frozen", "approved"].includes((ver as any)?.status)) {
    return NextResponse.json({ error: `AOP ${fy} is locked.` }, { status: 409 });
  }

  // Once Finance freezes overhead, it is locked for all verticals.
  const { data: oh } = await supabase
    .from("aop_overhead_status")
    .select("frozen")
    .eq("org_id", orgId)
    .eq("fiscal_year", fy)
    .maybeSingle();
  if ((oh as any)?.frozen) {
    return NextResponse.json({ error: `Overhead for ${fy} is frozen.` }, { status: 409 });
  }

  const rows = (body.lines ?? [])
    .filter((l) => l && FINANCE_CATEGORIES.includes(l.category) && (l.label || l.amount))
    .map((l) => ({
      org_id: orgId,
      fiscal_year: fy,
      business_unit_id: buId,
      category: l.category,
      label: l.label ?? null,
      headcount: 0,
      ctc_annual: 0,
      amount: Number(l.amount) || 0,
      entered_by: "finance",
    }));

  const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", fy).in("category", FINANCE_CATEGORIES), rows);
  if (failed) return NextResponse.json({ error: `The changes were not saved. The earlier cost lines are unchanged. ${failed}` }, { status: 500 });

  const total = rows.reduce((s, r) => s + r.amount, 0);
  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "aop.save_overhead",
    entity: "aop_cost_lines",
    summary: `Saved mid/back-office overhead (${rows.length} lines) for ${fy}`,
    metadata: { fiscal_year: fy, business_unit_id: buId, lines: rows.length, total_cost: total },
  });
  return NextResponse.json({ ok: true, lines: rows.length, total_cost: total });
}
