import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendReminderEmail, individualReminder } from "@/lib/email/aop-reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/send-reminder
 * Body: { fiscal_year, business_unit_id }
 *
 * Manual "resend reminder" for one vertical, triggered from the Approvals board
 * by Finance / CFO / CEO. Emails the BH (+ reporting manager) and CCs Finance /
 * CFO / FC, and logs it.
 */
const ADMIN_ROLES = ["owner", "cfo", "ceo", "finance"];
const CC_ROLES = ["finance", "cfo", "fc"];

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
    return NextResponse.json({ error: "Only Finance, the CFO or the CEO can send reminders." }, { status: 403 });
  }

  const body = (await req.json()) as { fiscal_year?: string; business_unit_id?: string };
  const fy = body.fiscal_year?.trim();
  const buId = body.business_unit_id;
  if (!fy || !buId) return NextResponse.json({ error: "fiscal_year and business_unit_id required" }, { status: 400 });

  let admin;
  try { admin = createAdminClient(); } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "admin client" }, { status: 500 });
  }

  const [{ data: bu }, { data: cycle }, { data: members }, authList] = await Promise.all([
    admin.from("business_units").select("id, code, name, manager_user_id, reporting_manager_user_id").eq("org_id", orgId).eq("id", buId).maybeSingle(),
    admin.from("aop_cycles").select("opens_on, due_on").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    admin.from("org_members").select("user_id, role, full_name").eq("org_id", orgId),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  if (!bu) return NextResponse.json({ error: "Vertical not found." }, { status: 404 });

  const emailById = new Map<string, string>();
  (authList?.data?.users ?? []).forEach((u: any) => { if (u.email) emailById.set(u.id, u.email); });

  const userMap = new Map<string, { email: string; name: string }>();
  const byRole = new Map<string, string[]>();
  (members ?? []).forEach((m: any) => {
    const email = emailById.get(m.user_id);
    if (!email) return;
    userMap.set(m.user_id, { email, name: m.full_name || email });
    const r = (m.role || "").toLowerCase();
    byRole.set(r, [...(byRole.get(r) ?? []), email]);
  });
  const ccEmails = [...new Set(CC_ROLES.flatMap((r) => byRole.get(r) ?? []))].filter((e) => e);

  const now = new Date();
  const dayMs = 86400000;
  const opens = (cycle as any)?.opens_on ? new Date((cycle as any).opens_on + "T00:00:00Z") : now;
  const due = (cycle as any)?.due_on ? new Date((cycle as any).due_on + "T00:00:00Z") : new Date(now.getTime() + 10 * dayMs);
  const daysPending = Math.max(0, Math.floor((now.getTime() - opens.getTime()) / dayMs));
  const daysLeft = Math.ceil((due.getTime() - now.getTime()) / dayMs);

  const b = bu as any;
  const bh = b.manager_user_id ? userMap.get(b.manager_user_id) : null;
  const mgr = b.reporting_manager_user_id ? userMap.get(b.reporting_manager_user_id) : null;
  const to = [bh?.email, mgr?.email].filter(Boolean) as string[];

  const { subject, html, text } = individualReminder({
    bhName: bh?.name ?? "Business Head",
    verticalName: `${b.code} · ${b.name}`,
    fiscalYear: fy,
    daysLeft,
    daysPending,
    overdue: daysLeft < 0,
  });
  const r = await sendReminderEmail({ to, cc: ccEmails, subject, html, text });

  await admin.from("aop_reminder_log").insert({
    org_id: orgId, fiscal_year: fy, business_unit_id: buId, kind: "manual",
    day_index: daysPending, escalation: "manager", recipients: to, cc: ccEmails,
    provider: r.provider, sent: r.sent, detail: r.reason ?? r.message_id ?? null,
  });

  return NextResponse.json({
    ok: true,
    sent: r.sent,
    to,
    provider: r.provider,
    note: r.sent ? "Reminder sent." : `Recorded, but not emailed: ${r.reason ?? "email not configured"}`,
  });
}
