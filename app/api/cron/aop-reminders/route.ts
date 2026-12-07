import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendReminderEmail, individualReminder, consolidatedPendency } from "@/lib/email/aop-reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/aop-reminders   (Vercel Cron, daily 09:00 IST)
 *
 * For every org with an ACTIVE aop_cycle, emails each vertical whose plan is
 * not yet submitted, with an escalating CC chain by how many days it has been
 * pending, and a consolidated pendency to leadership. Logs every send.
 *
 * Auth: Vercel sends `Authorization: Bearer <CRON_SECRET>`. For manual testing
 * pass `?secret=<CRON_SECRET>`; `?force=1` bypasses the once-a-day dedupe.
 */

const SUBMITTED = ["submitted", "finance_updated", "approved"];

// Which leadership roles are CC'd at a given day of the window.
function ccRolesForDay(day: number): string[] {
  const roles = new Set<string>(["finance", "cfo", "fc"]); // always copied
  if (day >= 7) { roles.add("ceo"); roles.add("strategy"); }
  if (day >= 10) { roles.add("owner"); } // overdue → full leadership
  return [...roles];
}
const LEADERSHIP_ROLES = ["owner", "finance", "cfo", "ceo", "fc", "strategy"];

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const qs = new URL(req.url).searchParams;
  const provided = auth?.replace(/^Bearer\s+/i, "") || qs.get("secret") || "";
  if (secret && provided !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const force = qs.get("force") === "1";

  let supabase;
  try {
    supabase = createAdminClient();
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "admin client" }, { status: 500 });
  }

  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);

  const { data: cycles } = await supabase.from("aop_cycles").select("*").eq("active", true);
  if (!cycles || !cycles.length) {
    return NextResponse.json({ ok: true, ran: todayStr, orgs: 0, note: "No active AOP cycle." });
  }

  const summary: any[] = [];

  for (const cyc of cycles as any[]) {
    const orgId = cyc.org_id as string;
    const fy = cyc.fiscal_year as string;
    const opens = new Date(cyc.opens_on + "T00:00:00Z");
    const due = new Date(cyc.due_on + "T00:00:00Z");
    const dayMs = 86400000;
    const daysPending = Math.max(0, Math.floor((today.getTime() - opens.getTime()) / dayMs));
    const daysLeft = Math.ceil((due.getTime() - today.getTime()) / dayMs);
    const overdue = daysLeft < 0;

    // Once-a-day dedupe per org.
    if (!force) {
      const { data: already } = await supabase
        .from("aop_reminder_log")
        .select("id")
        .eq("org_id", orgId)
        .eq("fiscal_year", fy)
        .eq("kind", "consolidated")
        .gte("created_at", todayStr + "T00:00:00Z")
        .limit(1);
      if (already && already.length) {
        summary.push({ org_id: orgId, fy, skipped: "already ran today" });
        continue;
      }
    }

    // Verticals + submission status + members (service role bypasses RLS).
    const [{ data: bus }, { data: subs }, { data: members }, authList] = await Promise.all([
      supabase.from("business_units").select("id, code, name, manager_user_id, reporting_manager_user_id").eq("org_id", orgId).eq("is_active", true),
      supabase.from("aop_submissions").select("business_unit_id, status").eq("org_id", orgId).eq("fiscal_year", fy),
      supabase.from("org_members").select("user_id, role, full_name").eq("org_id", orgId),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    // Emails come from the Auth admin API (the RLS email view is user-scoped).
    const emailById = new Map<string, string>();
    (authList?.data?.users ?? []).forEach((u: any) => { if (u.email) emailById.set(u.id, u.email); });

    const submitted = new Set((subs ?? []).filter((s: any) => SUBMITTED.includes(s.status)).map((s: any) => s.business_unit_id));
    const userMap = new Map<string, { email: string; name: string; role: string }>();
    const byRole = new Map<string, string[]>();
    (members ?? []).forEach((m: any) => {
      const email = emailById.get(m.user_id);
      if (!email) return;
      const r = (m.role || "").toLowerCase();
      userMap.set(m.user_id, { email, name: m.full_name || email, role: r });
      byRole.set(r, [...(byRole.get(r) ?? []), email]);
    });
    const emailsForRoles = (roles: string[]) => [...new Set(roles.flatMap((r) => byRole.get(r) ?? []))];

    const pending = (bus ?? []).filter((b: any) => !submitted.has(b.id));
    const ccRoles = ccRolesForDay(daysPending);
    const ccEmails = emailsForRoles(ccRoles);

    let attempted = 0, sent = 0;
    const logRows: any[] = [];

    // Individual reminders (BH + reporting manager, CC leaders)
    for (const b of pending as any[]) {
      const bh = b.manager_user_id ? userMap.get(b.manager_user_id) : null;
      const mgr = b.reporting_manager_user_id ? userMap.get(b.reporting_manager_user_id) : null;
      const to = [bh?.email, mgr?.email].filter(Boolean) as string[];
      const { subject, html, text } = individualReminder({
        bhName: bh?.name ?? "Business Head",
        verticalName: `${b.code} · ${b.name}`,
        fiscalYear: fy,
        daysLeft,
        daysPending,
        overdue,
      });
      const r = await sendReminderEmail({ to, cc: ccEmails, subject, html, text });
      attempted++;
      if (r.sent) sent++;
      logRows.push({
        org_id: orgId, fiscal_year: fy, business_unit_id: b.id, kind: "individual",
        day_index: daysPending, escalation: overdue ? "board" : daysPending >= 7 ? "leaders" : "manager",
        recipients: to, cc: ccEmails, provider: r.provider, sent: r.sent, detail: r.reason ?? r.message_id ?? null,
      });
    }

    // Consolidated pendency to leadership
    const leadEmails = emailsForRoles(LEADERSHIP_ROLES);
    if (pending.length) {
      const { subject, html, text } = consolidatedPendency({
        fiscalYear: fy,
        daysPending,
        total: (bus ?? []).length,
        pending: (pending as any[]).map((b) => ({
          code: b.code,
          name: b.name,
          bhName: (b.manager_user_id ? userMap.get(b.manager_user_id)?.name : null) ?? "Unassigned",
        })),
      });
      const r = await sendReminderEmail({ to: leadEmails, subject, html, text });
      attempted++;
      if (r.sent) sent++;
      logRows.push({
        org_id: orgId, fiscal_year: fy, business_unit_id: null, kind: "consolidated",
        day_index: daysPending, escalation: "leaders",
        recipients: leadEmails, cc: [], provider: r.provider, sent: r.sent, detail: r.reason ?? r.message_id ?? null,
      });
    }

    if (logRows.length) await supabase.from("aop_reminder_log").insert(logRows);

    summary.push({
      org_id: orgId, fy, days_pending: daysPending, days_left: daysLeft, overdue,
      pending: pending.length, total: (bus ?? []).length,
      emails_attempted: attempted, emails_sent: sent,
      cc_roles: ccRoles,
    });
  }

  return NextResponse.json({ ok: true, ran: todayStr, orgs: summary.length, summary });
}
