import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendReminderEmail, individualReminder } from "@/lib/email/aop-reminders";
import { IN_REVIEW } from "@/lib/aop/status";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SENDERS = ["owner", "cfo", "ceo", "finance"], COPIED = ["finance", "cfo", "fc"];
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** POST { fiscal_year, business_unit_id }: a reminder for one vertical, sent from Approvals. It goes to the
 *  Business Head and the reporting manager, with Finance and the CFO copied, and gives the days left in the
 *  open submission cycle. Without an open cycle there is no due date, so nothing is sent. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();
  if (!SENDERS.includes(role)) return no("Only Finance, the CFO or the CEO can send reminders.", 403);

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string };
  const fy = body.fiscal_year?.trim(), unit = body.business_unit_id;
  if (!fy || !unit) return no("The request could not be read. Please refresh the page and try again.");

  const [cycleQ, sub] = await Promise.all([
    supabase.from("aop_cycles").select("opens_on, due_on").eq("org_id", orgId).eq("fiscal_year", fy).eq("active", true).maybeSingle(),
    supabase.from("aop_submissions").select("status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
  ]);
  if (cycleQ.error || sub.error) return no("The submission cycle could not be read. Please try again.", 500);
  const cycle = cycleQ.data as { opens_on: string; due_on: string } | null;
  if (!cycle) return no(`No submission cycle is open for ${fy}, so there is no due date to remind about. Set a due date first.`, 409);
  if (IN_REVIEW.includes((sub.data as any)?.status)) return no("This AOP has been submitted already, so no reminder was sent.", 409);

  let admin;
  try { admin = createAdminClient(); } catch (e) { console.error("aop.send_reminder", e); return no("Reminders are not set up yet. Please contact your administrator.", 500); }
  const [unitQ, members, users] = await Promise.all([
    admin.from("business_units").select("code, name, manager_user_id, reporting_manager_user_id").eq("org_id", orgId).eq("id", unit).maybeSingle(),
    admin.from("org_members").select("user_id, role, full_name").eq("org_id", orgId),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  if (unitQ.error || members.error || users.error) return no("The contact details could not be read, so no reminder was sent. Please try again.", 500);
  const bu = unitQ.data as any;
  if (!bu) return no("This vertical was not found.", 404);

  const mail = new Map((users.data.users as { id: string; email?: string }[]).map((u) => [u.id, u.email]));
  const people = ((members.data as any[]) ?? []).map((m) => ({ id: m.user_id as string, role: String(m.role ?? "").toLowerCase(), email: mail.get(m.user_id) ?? "", name: m.full_name as string | null })).filter((p) => p.email);
  const head = people.find((p) => p.id === bu.manager_user_id), manager = people.find((p) => p.id === bu.reporting_manager_user_id);
  const to = [...new Set([head, manager].flatMap((p) => (p ? [p.email] : [])))], cc = [...new Set(people.filter((p) => COPIED.includes(p.role)).map((p) => p.email))].filter((e) => !to.includes(e));
  if (!to.length) return no(`${bu.name} has no Business Head with an email address. Assign one in Users & Roles first.`, 409);

  const today = istDate(), daysPending = Math.max(0, days(cycle.opens_on, today)), daysLeft = days(today, cycle.due_on);
  const r = await sendReminderEmail({ to, cc, ...individualReminder({ bhName: head?.name || head?.email || "Business Head", verticalName: `${bu.code} · ${bu.name}`, fiscalYear: fy, daysLeft, daysPending, overdue: daysLeft < 0 }) });
  const { error: unlogged } = await admin.from("aop_reminder_log").insert({
    org_id: orgId, fiscal_year: fy, business_unit_id: unit, kind: "manual", day_index: daysPending, escalation: "manager",
    recipients: to, cc, provider: r.provider, sent: r.sent, detail: r.reason ?? r.message_id ?? null,
  });
  if (unlogged) console.error("aop.send_reminder", unlogged.message);
  if (!r.sent) return no(r.provider === "none" ? "The reminder was not sent, as email is not set up yet. Please contact your administrator." : "The email service did not accept the reminder. Please try again later.", 502);
  return NextResponse.json({ ok: true, sent: true });
}
