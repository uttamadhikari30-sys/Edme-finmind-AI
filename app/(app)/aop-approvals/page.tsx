import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopApprovalsClient, { type ApprovalRow } from "@/components/aop/aop-approvals-client";
import { loadAopSummary } from "@/lib/aop/summary";
import { planYear, yearBeside } from "@/lib/aop/plan-year";
import { isOverhead } from "@/lib/aop/plan-costs";
import { istDate } from "@/lib/dept-costs/timeline";
import { OVERHEAD_LINE } from "@/lib/aop/economics";

export const dynamic = "force-dynamic";

export default async function AopApprovalsPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();
  if (role === "bh") redirect("/dashboard");
  const { fy: planFy, basis, begun } = await planYear(supabase, orgId);

  const [summary, notes, cycle] = await Promise.all([
    loadAopSummary(supabase, orgId, planFy),
    supabase.from("aop_submissions").select("business_unit_id, decision_note").eq("org_id", orgId).eq("fiscal_year", planFy).eq("status", "changes_requested"),
    supabase.from("aop_cycles").select("opens_on, due_on").eq("org_id", orgId).eq("fiscal_year", planFy).eq("active", true).maybeSingle(),
  ]);
  if (notes.error) throw notes.error;
  if (cycle.error) throw cycle.error;
  const note = new Map(((notes.data as any[]) ?? []).map((s) => [s.business_unit_id, s.decision_note as string | null]));
  const rows = summary.rows.map((r): ApprovalRow => {
    const cost = (summary.details[r.id]?.costs ?? []).filter(isOverhead), add = (shared: boolean) => cost.reduce((t, c) => t + (!!c.shared === shared ? c.amount : 0), 0);
    // Mid office and support cost with lines of its own in the Cost Planner is changed there, not here.
    return { ...r, note: note.get(r.id) ?? null, entered: add(false), shared: add(true), planner: cost.some((c) => !c.shared && c.label !== OVERHEAD_LINE) };
  });
  // The next year is planned once this AOP is approved, and at the latest from October.
  const month = istDate().slice(5, 7), nextYear = begun && (summary.version === "approved" || month >= "10" || month < "04") ? yearBeside(planFy, 1) : null;
  const board = ["owner", "cfo", "ceo"].includes(role), open = cycle.data as { opens_on: string; due_on: string } | null;

  return (
    <>
      <PageHeader title="AOP Approvals" subtitle={`${planFy}. Submission, Managing Director review, Finance cost and CEO / CFO approval of each vertical`} />
      <AopApprovalsClient
        fiscalYear={planFy} basisYear={basis} nextYear={nextYear} rows={rows} details={summary.details} isFinance={board || role === "finance"} isBoard={board}
        locked={summary.version !== "draft"} cycle={open && { opensOn: open.opens_on, dueOn: open.due_on }}
      />
    </>
  );
}
