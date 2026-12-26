/** What is waiting for this person. The bell, the menu badges and the dashboard
 *  all read this one list. Row security decides what each role can count. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { teamOf } from "@/lib/aop/managing-directors";
import { countLate } from "@/lib/dept-costs/server";
import { fyFor } from "@/lib/dept-costs/model";
import { dayLabel, istDate, leftLabel } from "@/lib/dept-costs/timeline";
import { loadVariance, pendingFor } from "@/lib/variance";

export type Task = { id: string; menu: string; title: string; detail?: string; href: string; count: number; urgent: boolean };

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export async function loadTasks(supabase: SupabaseClient, who: { orgId: string; role: string; userId: string }): Promise<Task[]> {
  const { orgId, role, userId } = who;
  const planFy = fyFor(1), today = istDate();
  const out: Task[] = [];
  const cycleQ = supabase.from("aop_cycles").select("due_on").eq("org_id", orgId).eq("fiscal_year", planFy).eq("active", true).maybeSingle();
  const dueText = (due?: string) => {
    if (!due) return { text: undefined, late: false };
    const left = Math.round((Date.parse(due) - Date.parse(today)) / 864e5);
    return { text: `Due ${dayLabel(due)}, ${leftLabel(left)}`, late: left < 0 };
  };

  const [team, variance] = await Promise.all([teamOf(supabase, orgId, userId), loadVariance(supabase)]);
  if (team?.length) {
    const { count } = await supabase.from("aop_submissions").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("fiscal_year", planFy).eq("status", "md_review").in("business_unit_id", team);
    if (count) out.push({ id: "aop-md", menu: "aop-approve", title: `${n(count, "director's AOP needs", "directors' AOPs need")} your approval`, href: "/md-review", count, urgent: false });
  }

  if (variance?.month) {
    const { explain, asMd, asCfo, open } = pendingFor(variance), due = dueText(variance.month.due), href = "/market-to-target#shortfalls", menu = "targets";
    for (const u of explain) {
      const back = u.state === "returned" ? variance.responses.find((r) => r.id === u.response_id)?.note : null;
      out.push({ id: `var-${u.id}`, menu, title: u.state === "returned" ? `Your ${variance.month.label} shortfall explanation was returned` : `Explain the ${variance.month.label} shortfall against AOP`, detail: back || due.text, href, count: 1, urgent: u.state === "returned" || due.late });
    }
    if (asMd.length) out.push({ id: "var-md", menu, title: `${n(asMd.length, "shortfall explanation needs", "shortfall explanations need")} your review`, href, count: asMd.length, urgent: false });
    if (asCfo.length) out.push({ id: "var-cfo", menu, title: `${n(asCfo.length, "shortfall explanation needs", "shortfall explanations need")} your approval`, href, count: asCfo.length, urgent: false });
    if (open.length && role !== "viewer") out.push({ id: "var-open", menu, title: `${n(open.length, "vertical must", "verticals must")} explain a shortfall against AOP`, detail: due.text, href, count: open.length, urgent: due.late });
  }

  if (role === "bh") {
    const { data: bus } = await supabase.from("business_units").select("id, name").eq("org_id", orgId).eq("manager_user_id", userId).eq("is_active", true);
    if (!bus?.length) return out;
    const [{ data: subs, error }, { data: cycle }] = await Promise.all([
      supabase.from("aop_submissions").select("business_unit_id, status, decision_note").eq("org_id", orgId).eq("fiscal_year", planFy).in("business_unit_id", bus.map((b: any) => b.id)),
      cycleQ,
    ]);
    if (error) return out;
    const due = dueText((cycle as any)?.due_on);
    for (const b of bus as any[]) {
      const s = (subs as any[])?.find((x) => x.business_unit_id === b.id);
      if (s?.status === "changes_requested") out.push({ id: `aop-${b.id}`, menu: "aop-build", title: `Your ${planFy} AOP was returned for revision`, detail: s.decision_note || due.text, href: "/aop-builder", count: 1, urgent: true });
      else if (!s || s.status === "draft") out.push({ id: `aop-${b.id}`, menu: "aop-build", title: `Submit your ${planFy} AOP`, detail: due.text, href: "/aop-builder", count: 1, urgent: due.late });
    }
    return out;
  }

  if (!["owner", "cfo", "ceo", "finance"].includes(role)) return out;
  const approver = role === "owner" || role === "cfo", board = role !== "finance";
  const [costs, late, subs] = await Promise.all([
    supabase.from("dept_cost_sheets").select("department", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "hod_approved"),
    countLate(supabase, orgId),
    supabase.from("aop_submissions").select("status").eq("org_id", orgId).eq("fiscal_year", planFy).in("status", ["md_review", "submitted", "finance_updated"]),
  ]);
  if (costs.count && role !== "ceo") {
    out.push({ id: "dept-review", menu: "department-costs", title: approver ? `${n(costs.count, "department cost needs", "department costs need")} your approval` : `${n(costs.count, "department cost is", "department costs are")} with the CFO`, detail: approver ? undefined : "You may still edit or return it", href: "/department-costs", count: costs.count, urgent: false });
  }
  if (late) out.push({ id: "dept-late", menu: "department-costs", title: `${n(late, "department cost is", "department costs are")} past the due date`, href: "/department-costs", count: late, urgent: true });
  const st = ((subs.data as any[]) ?? []).map((s) => s.status), forFinance = st.filter((s) => s === "submitted").length, forBoard = st.filter((s) => s === "finance_updated").length, forMd = st.filter((s) => s === "md_review").length;
  if (forMd && role === "owner" && !team?.length) out.push({ id: "aop-md-wait", menu: "aop-approve", title: `${n(forMd, "AOP plan is", "AOP plans are")} with a Managing Director`, href: "/md-review", count: forMd, urgent: false });
  if (forFinance && role !== "ceo") out.push({ id: "aop-finance", menu: "aop-approve", title: `${n(forFinance, "AOP plan needs", "AOP plans need")} mid office and support cost`, href: "/aop-approvals", count: forFinance, urgent: false });
  if (forBoard && board) out.push({ id: "aop-board", menu: "aop-approve", title: `${n(forBoard, "AOP plan is", "AOP plans are")} ready for approval`, href: "/aop-approvals", count: forBoard, urgent: false });
  return out;
}
