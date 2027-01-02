/** What is waiting for this person. The bell, the menu badges and the dashboard
 *  all read this one list. Row security decides what each role can count. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { teamOf } from "@/lib/aop/managing-directors";
import { loadTargets } from "@/lib/aop/targets";
import { APPROVERS, headOf } from "@/lib/dept-costs/model";
import { countLate } from "@/lib/dept-costs/server";
import { aopLocked, planYear } from "@/lib/aop/plan-year";
import { dayLabel, istDate, leftLabel } from "@/lib/dept-costs/timeline";
import { loadCloseStatus, nextToClose, spanOf } from "@/lib/month-close";
import { gapOf, loadVariance, pendingFor, type VarianceUnit } from "@/lib/variance";
import { unitLabel } from "@/lib/scope";

export type Task = { id: string; menu: string; title: string; detail?: string; href: string; count: number; urgent: boolean; /** In rupees, and what it is. */ amount?: number; what?: string; /** Who must act, when it is not this person. */ owner?: string };

const gaps = (list: VarianceUnit[]) => ({ amount: list.reduce((t, u) => t + Math.max(0, gapOf(u)), 0), what: "below AOP" });
const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/** The department heads who cannot sign in yet while a submitted cost waits for their approval. */
async function waitsForHead(supabase: SupabaseClient, orgId: string): Promise<{ id: string; label: string; sheets: number }[]> {
  const { data } = await supabase.from("dept_cost_sheets").select("department").eq("org_id", orgId).eq("status", "submitted");
  if (!data?.length) return [];
  const { data: heads, error } = await supabase.rpc("fn_dept_heads");
  return error ? [] : APPROVERS.filter((a) => !((heads as any[]) ?? []).includes(a.id)).map((a) => ({ id: a.id, label: a.label, sheets: data.filter((s) => headOf(s.department) === a.label).length })).filter((a) => a.sheets);
}

export async function loadTasks(supabase: SupabaseClient, who: { orgId: string; role: string; userId: string }): Promise<Task[]> {
  const { orgId, role, userId } = who;
  const today = istDate();
  const out: Task[] = [];
  const dueText = (due?: string) => {
    if (!due) return { text: undefined, late: false };
    const left = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
    return { text: `Due ${dayLabel(due)}, ${leftLabel(left)}`, late: left < 0 };
  };

  const [team, variance, { fy: planFy }] = await Promise.all([teamOf(supabase, orgId, userId), loadVariance(supabase), planYear(supabase, orgId)]);
  // Once the whole AOP is frozen or approved, nobody is asked to submit or approve a plan of it.
  const lockedQ = aopLocked(supabase, orgId, planFy).catch(() => false);
  const cycleQ = supabase.from("aop_cycles").select("due_on").eq("org_id", orgId).eq("fiscal_year", planFy).eq("active", true).maybeSingle();
  if (team?.length && !(await lockedQ)) {
    const { count } = await supabase.from("aop_submissions").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("fiscal_year", planFy).eq("status", "md_review").in("business_unit_id", team);
    if (count) out.push({ id: "aop-md", menu: "aop-approve", title: `${n(count, "director's AOP needs", "directors' AOPs need")} your approval`, href: "/md-review", count, urgent: false });
  }

  if (variance?.month) {
    const { explain, asMd, asCfo, open } = pendingFor(variance), due = dueText(variance.month.due), href = "/market-to-target#shortfalls", menu = "targets";
    // A Managing Director who also heads a vertical is told which one it is.
    const others = team?.some((id) => !explain.some((u) => u.id === id));
    for (const u of explain) {
      const back = u.state === "returned" ? variance.responses.find((r) => r.id === u.response_id)?.note : null;
      out.push({ id: `var-${u.id}`, menu, title: u.state === "returned" ? `Your ${variance.month.label} shortfall explanation${others ? ` for ${u.name}` : ""} was returned` : `Explain the ${variance.month.label} shortfall${others ? ` of ${u.name}` : ""} against AOP`, detail: back || due.text, href, count: 1, urgent: u.state === "returned" || due.late, ...gaps([u]) });
    }
    if (asMd.length) out.push({ id: "var-md", menu, title: `${n(asMd.length, "shortfall explanation needs", "shortfall explanations need")} your review`, href, count: asMd.length, urgent: false, ...gaps(asMd) });
    if (asCfo.length) out.push({ id: "var-cfo", menu, title: `${n(asCfo.length, "shortfall explanation needs", "shortfall explanations need")} your approval`, href, count: asCfo.length, urgent: false, ...gaps(asCfo) });
    if (open.length && role !== "viewer") out.push({ id: "var-open", menu, title: `${n(open.length, "vertical must", "verticals must")} explain a shortfall against AOP`, detail: due.text, href, count: open.length, urgent: due.late, owner: open.length === 1 ? `Head of ${open[0].name}` : "Vertical heads", ...gaps(open) });
  }

  if (role === "bh") {
    const { data: bus } = await supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("manager_user_id", userId).eq("is_active", true);
    if (!bus?.length) return out;
    const [{ data: subs, error }, { data: cycle }, targets, sales, dates, locked] = await Promise.all([
      supabase.from("aop_submissions").select("business_unit_id, status, decision_note").eq("org_id", orgId).eq("fiscal_year", planFy).in("business_unit_id", bus.map((b: any) => b.id)),
      cycleQ,
      loadTargets(supabase, orgId, planFy),
      supabase.from("dept_cost_sheets").select("department, fiscal_year, status, note").eq("org_id", orgId).in("department", bus.map((b: any) => `sales:${b.id}`)),
      supabase.from("dept_cost_deadlines").select("submit_by").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
      lockedQ,
    ]);
    if (error) return out;
    const due = dueText((cycle as any)?.due_on), costDue = dueText((dates.data as any)?.submit_by);
    for (const b of bus as any[]) {
      // The Sales Team cost of the vertical: asked for when it had one this year.
      const own = ((sales.data as any[]) ?? []).filter((x) => x.department === `sales:${b.id}`), cost = own.find((x) => x.fiscal_year === planFy), menu = "department-costs", href = "/department-costs", id = `sales-${b.id}`, of = bus.length > 1 ? ` of ${unitLabel(b)}` : "";
      if (own.length) {
        if (cost?.status === "returned") out.push({ id, menu, title: `Your ${planFy} Sales Team cost${of} was returned for revision`, detail: cost.note || costDue.text, href, count: 1, urgent: true });
        else if (!cost || cost.status === "draft") out.push({ id, menu, title: `Submit your ${planFy} Sales Team cost${of}`, detail: costDue.text, href, count: 1, urgent: costDue.late });
      }
      if (locked) continue;
      const s = (subs as any[])?.find((x) => x.business_unit_id === b.id);
      if (s?.status === "changes_requested") out.push({ id: `aop-${b.id}`, menu: "aop-build", title: `Your ${planFy} AOP was returned for revision`, detail: s.decision_note || due.text, href: "/aop-builder", count: 1, urgent: true });
      else if (!s || s.status === "draft") out.push({ id: `aop-${b.id}`, menu: "aop-build", title: `Submit your ${planFy} AOP`, detail: due.text, href: "/aop-builder", count: 1, urgent: due.late, amount: targets.of(b.id) ?? undefined, what: "revenue target" });
    }
    return out;
  }

  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return out;
  const approver = role === "owner" || role === "cfo", board = role !== "finance";
  const [costs, headless, late, subs, targets, locked, close] = await Promise.all([
    supabase.from("dept_cost_sheets").select("submitted_inr", { count: "exact" }).eq("org_id", orgId).eq("status", "hod_approved"),
    role === "owner" ? waitsForHead(supabase, orgId) : [],
    countLate(supabase, orgId),
    supabase.from("aop_submissions").select("status, committed_brokerage").eq("org_id", orgId).eq("fiscal_year", planFy).in("status", ["md_review", "submitted", "finance_updated"]),
    board ? loadTargets(supabase, orgId, planFy) : null,
    lockedQ,
    // This list is on every page, so if the books cannot be added up only this line is missing.
    role !== "ceo" ? loadCloseStatus(supabase).catch((e) => { console.error("month close", e); return null; }) : null,
  ]);
  if (close) {
    // Finance has three days after a month ends before it is asked for.
    const ready = close.months.filter((m) => m.state === "ready" && !m.mine && !m.moved), next = nextToClose(close.months.filter((m) => m.state === "open" || m.moved));
    if (close.can_sign && ready.length) out.push({ id: "month-sign", menu: "month-close", title: `Sign off ${spanOf(ready)}`, href: "/month-close", count: ready.length, urgent: false, amount: ready.reduce((t, m) => t + m.revenue, 0), what: "revenue" });
    if (next && Date.parse(today) - Date.parse(next.end) > 3 * 864e5) out.push({ id: "month-close", menu: "month-close", title: `Close the books of ${next.label}`, detail: next.moved ? "Its figures changed after it was marked ready" : next.blocks[0] ?? "Ready to be marked for sign-off", href: "/month-close", count: 1, urgent: false, owner: role === "finance" ? undefined : "Finance" });
  }
  // Targets come before the verticals plan, so they are asked for from October.
  const season = today.slice(5, 7) >= "10" || today.slice(5, 7) <= "03", open = !locked;
  if (targets && !targets.header?.issuedAt && season && open) out.push({ id: "aop-targets", menu: "aop-build", title: targets.header ? `Issue the ${planFy} targets to the Business Heads` : `Set the ${planFy} company target`, href: "/aop-targets", count: 1, urgent: false });
  if (costs.count && role !== "ceo") {
    out.push({ id: "dept-review", menu: "department-costs", title: approver ? `${n(costs.count, "department cost needs", "department costs need")} your approval` : `${n(costs.count, "department cost is", "department costs are")} with the CFO`, detail: approver ? undefined : "You may still edit it or send it back", href: "/department-costs", count: costs.count, urgent: false, amount: ((costs.data as any[]) ?? []).reduce((t, s) => t + (Number(s.submitted_inr) || 0), 0) || undefined, what: "submitted cost", owner: approver ? undefined : "CFO" });
  }
  for (const h of headless) out.push({ id: `head-${h.id}`, menu: "users", title: `Create a login for the ${h.label}`, detail: `${n(h.sheets, "department cost waits", "department costs wait")} for their approval`, href: "/users", count: 1, urgent: false });
  if (late) out.push({ id: "dept-late", menu: "department-costs", title: `${n(late, "department cost is", "department costs are")} past the due date`, href: "/department-costs", count: late, urgent: true, owner: "Department heads" });
  const planned = (s: string) => ({ amount: ((subs.data as any[]) ?? []).reduce((t, x) => (x.status === s ? t + (Number(x.committed_brokerage) || 0) : t), 0) || undefined, what: "planned revenue" });
  const st = open ? ((subs.data as any[]) ?? []).map((s) => s.status) : [], forFinance = st.filter((s) => s === "submitted").length, forBoard = st.filter((s) => s === "finance_updated").length, forMd = st.filter((s) => s === "md_review").length;
  if (forMd && role === "owner" && !team?.length) out.push({ id: "aop-md-wait", menu: "aop-approve", title: `${n(forMd, "AOP plan is", "AOP plans are")} with a Managing Director`, href: "/md-review", count: forMd, urgent: false, owner: "Managing Director", ...planned("md_review") });
  if (forFinance && role !== "ceo") out.push({ id: "aop-finance", menu: "aop-approve", title: `${n(forFinance, "AOP plan needs", "AOP plans need")} mid office and support cost`, href: "/aop-approvals", count: forFinance, urgent: false, ...planned("submitted") });
  if (forBoard && board) out.push({ id: "aop-board", menu: "aop-approve", title: `${n(forBoard, "AOP plan is", "AOP plans are")} ready for approval`, href: "/aop-approvals", count: forBoard, urgent: false, ...planned("finance_updated") });
  return out;
}
