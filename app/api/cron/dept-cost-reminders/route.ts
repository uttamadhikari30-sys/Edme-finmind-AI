import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cronAllowed } from "@/lib/cron-auth";
import { sendReminderEmail } from "@/lib/email/aop-reminders";
import { APPROVERS, actualYears, fyFor, sheetKey, sheetLabel, unitOf, type Sheet, type SheetId } from "@/lib/dept-costs/model";
import { actualDue, aopDue, istDate, toSubmit, type Deadline, type MonthDays, type Who } from "@/lib/dept-costs/timeline";
import { audience, digestEmail, digests, type Item, type Person } from "@/lib/dept-costs/digest";
import { unitLabel } from "@/lib/scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily, 9:00 am India time: reminds whoever holds each department cost and
 *  escalates the late ones. One email per person, at most once a day. */
export async function GET(req: NextRequest) {
  if (!cronAllowed(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createAdminClient();
  const today = istDate(), years = [fyFor(0), fyFor(1)];
  const keys = [...years, ...actualYears(today).flatMap((y) => Array.from({ length: y.over }, (_, i) => sheetKey(y.fy, i + 1)))];
  const [{ data: deadlines, error: e1 }, { data: monthDays, error: e2 }] = await Promise.all([
    db.from("dept_cost_deadlines").select("*").in("fiscal_year", years),
    db.from("dept_cost_month_days").select("*"),
  ]);
  const error = e1 ?? e2;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const summary: object[] = [];
  for (const orgId of [...new Set([...(deadlines ?? []), ...(monthDays ?? [])].map((d: any) => d.org_id as string))]) {
    const [sheets, logins, members, verticals] = await Promise.all([
      db.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", keys),
      db.from("dept_users").select("department, approver, full_name, email").eq("org_id", orgId).eq("is_active", true),
      db.from("org_members").select("user_id, role, full_name").eq("org_id", orgId).in("role", ["owner", "cfo", "ceo", "finance", "bh"]),
      db.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).eq("is_active", true),
    ]);
    // Without these the job would chase people for work they have already done.
    const bad = sheets.error ?? logins.error ?? members.error ?? verticals.error;
    if (bad) { summary.push({ org: orgId, error: bad.message }); continue; }

    const all = (sheets.data ?? []) as Sheet[], units = ((verticals.data ?? []) as { id: string; code: string; name: string; manager_user_id: string | null }[]).map((u) => ({ ...u, name: unitLabel(u) })), ids = toSubmit(all, units);
    const ours = <T,>(rows: unknown[] | null) => (rows ?? []).filter((r: any) => r.org_id === orgId) as T[];
    const items: Item[] = [...ours<Deadline>(deadlines).flatMap((d) => aopDue(all, d, today, ids)), ...ours<MonthDays>(monthDays).flatMap((r) => actualDue(all, r, today))].filter((x) => x.remind);
    if (!items.length) { summary.push({ org: orgId, due: 0 }); continue; }

    // Claim today's reminders first; anything already claimed was sent earlier today.
    const { data: claimed, error: claimError } = await db.from("dept_cost_reminders")
      .upsert(items.map((x) => ({ org_id: orgId, fiscal_year: x.fiscal_year, department: x.department, step: x.step, run_on: today, days_left: x.daysLeft })), { onConflict: "org_id,fiscal_year,department,step,run_on", ignoreDuplicates: true })
      .select("fiscal_year, department, step");
    if (claimError) { summary.push({ org: orgId, error: claimError.message }); continue; }
    const mine = items.filter((x) => (claimed ?? []).some((c: any) => c.fiscal_year === x.fiscal_year && c.department === x.department && c.step === x.step));

    // The Sales Team cost of a vertical is its Business Head's. Only those with something due are looked up.
    const headOf = (d: SheetId) => units.find((u) => u.id === unitOf(d))?.manager_user_id, heads = new Set(mine.map((x) => headOf(x.department)));
    const staff: (Person & { role: string; id: string })[] = [];
    for (const m of (members.data ?? []) as any[]) {
      if (m.role === "bh" && !heads.has(m.user_id)) continue;
      const { data } = await db.auth.admin.getUserById(m.user_id);
      if (data?.user?.email) staff.push({ id: m.user_id, email: data.user.email, name: m.full_name || data.user.email, role: m.role });
    }
    const role = (...r: string[]) => staff.filter((s) => r.includes(s.role));
    const people = (who: Who, d: SheetId): Person[] => {
      const own = (f: (u: any) => boolean) => ((logins.data ?? []) as any[]).filter(f).map((u) => ({ email: u.email, name: u.full_name || u.email }));
      if (who === "finance") return role("finance");
      if (who === "leaders") return role("ceo", "owner");
      if (who === "cfo") return role("cfo").length ? role("cfo") : role("owner");
      if (who === "head") return own((u) => APPROVERS.some((a) => a.id === u.approver && (a.departments as readonly string[]).includes(d)));
      if (unitOf(d)) return staff.filter((s) => s.id === headOf(d));
      return own((u) => u.department === d).concat(d === "finance" || d === "sales" ? role("finance") : []);
    };

    const result = new Map<string, { sent: boolean; reason?: string }>();
    for (const d of digests(mine, people)) {
      result.set(d.email, await sendReminderEmail({ to: [d.email], ...digestEmail(d, (id) => sheetLabel(id, units)) }));
      await new Promise((r) => setTimeout(r, 550)); // the email service allows two a second
    }
    for (const x of mine) {
      const a = audience(x, people), r = a.act.map((p) => result.get(p.email));
      await db.from("dept_cost_reminders").update({
        sent_to: a.act.map((p) => p.email), escalated_to: a.info.map((p) => p.email),
        sent: r.length > 0 && r.every((y) => y?.sent), detail: r.length ? r.find((y) => !y?.sent)?.reason ?? null : "There are no recipients.",
      }).match({ org_id: orgId, fiscal_year: x.fiscal_year, department: x.department, step: x.step, run_on: today });
    }
    summary.push({ org: orgId, due: mine.length, people: result.size, emailed: [...result.values()].filter((r) => r.sent).length });
  }
  return NextResponse.json({ ok: true, ran: today, summary });
}
