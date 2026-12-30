import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/cycle
 * Body: { fiscal_year, action: "open" | "close", days? }
 *
 * Opens (or closes) the AOP submission window for an org + FY. The daily
 * reminder cron reads this to compute days pending / left. Finance / CFO / CEO.
 */
const ADMIN_ROLES = ["owner", "cfo", "ceo", "finance"];

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });

  const { data: member } = await supabase
    .from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });
  const orgId = (member as any).org_id as string;
  const role = ((member as any).role as string)?.toLowerCase();
  if (!ADMIN_ROLES.includes(role)) {
    return NextResponse.json({ error: "Only Finance, the CFO or the CEO can manage the AOP cycle." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; action?: string; due_on?: string };
  const fy = body.fiscal_year?.trim();
  const action = body.action;
  if (!fy || ![fyFor(0), fyFor(1)].includes(fy)) return NextResponse.json({ error: "The request could not be read. Please refresh the page and try again." }, { status: 400 });

  if (action === "close") {
    const { error } = await supabase
      .from("aop_cycles").update({ active: false })
      .eq("org_id", orgId).eq("fiscal_year", fy);
    if (error) return NextResponse.json({ error: "The submission cycle was not changed. Please try again." }, { status: 500 });
    await logAudit(supabase, { orgId, user, role, action: "aop.cycle_close", entity: "aop_cycles", summary: `Closed AOP cycle ${fy}`, metadata: { fiscal_year: fy } });
    return NextResponse.json({ ok: true, active: false });
  }

  // Open it, or move the due date of one that is already open.
  const today = istDate();
  const due = body.due_on ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due)) || due < today) {
    return NextResponse.json({ error: "Select a due date from today onwards." }, { status: 400 });
  }
  const { data: cur } = await supabase.from("aop_cycles").select("opens_on, active").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  const row = {
    org_id: orgId,
    fiscal_year: fy,
    opens_on: (cur as any)?.active ? (cur as any).opens_on : today,
    due_on: due,
    active: true,
    created_by: user.id,
  };
  const { error } = await supabase
    .from("aop_cycles").upsert(row, { onConflict: "org_id,fiscal_year" });
  if (error) return NextResponse.json({ error: "The submission cycle was not changed. Please try again." }, { status: 500 });
  // One AOP is in hand at a time (lib/aop/plan-year.ts): reminders for an earlier year stop.
  const { error: still } = await supabase.from("aop_cycles").update({ active: false }).eq("org_id", orgId).lt("fiscal_year", fy).eq("active", true);
  if (still) console.error("aop.cycle_open", still.message);

  await logAudit(supabase, { orgId, user, role, action: "aop.cycle_open", entity: "aop_cycles", summary: `AOP cycle ${fy}: due ${due}`, metadata: { fiscal_year: fy, due_on: due } });
  return NextResponse.json({ ok: true, active: true, opens_on: row.opens_on, due_on: row.due_on });
}
