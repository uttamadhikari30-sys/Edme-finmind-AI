import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopApprovalsClient, { type ApprovalRow } from "@/components/aop/aop-approvals-client";
import { fetchAopDetails } from "@/lib/aop-details";
import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { OVERHEAD_LINE } from "@/lib/aop/economics";

export const dynamic = "force-dynamic";

const PLAN_FY = fyFor(1);

export default async function AopApprovalsPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard");
  const orgId = member.org_id;
  const isBoard = ["owner", "cfo", "ceo"].includes(role);
  const isFinance = isBoard || role === "finance";

  const { data: bus } = await supabase
    .from("business_units")
    .select("id, code, name")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("code");

  const { data: subs } = await supabase
    .from("aop_submissions")
    .select(
      "business_unit_id, status, stance, committed_brokerage, own_cost, operating_profit, overhead_cost, estimated_profit, growth_pct, submitted_at"
    )
    .eq("org_id", orgId)
    .eq("fiscal_year", PLAN_FY);

  const { data: cyc } = await supabase
    .from("aop_cycles")
    .select("opens_on, due_on, active")
    .eq("org_id", orgId)
    .eq("fiscal_year", PLAN_FY)
    .maybeSingle();
  let cycle: { opensOn: string; dueOn: string; daysLeft: number; daysPending: number } | null = null;
  if (cyc && (cyc as any).active) {
    const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
    const today = istDate();
    cycle = {
      opensOn: (cyc as any).opens_on,
      dueOn: (cyc as any).due_on,
      daysLeft: days(today, (cyc as any).due_on),
      daysPending: Math.max(0, days((cyc as any).opens_on, today)),
    };
  }

  const details = await fetchAopDetails(supabase, orgId, PLAN_FY);

  const byBu = new Map<string, any>();
  (subs ?? []).forEach((s: any) => byBu.set(s.business_unit_id, s));

  const rows: ApprovalRow[] = (bus ?? []).map((b: any) => {
    const s = byBu.get(b.id);
    const held = (details[b.id]?.costs ?? []).filter((c) => c.category === "mid_office" || c.category === "back_office");
    return {
      bu_id: b.id,
      code: b.code,
      name: b.name,
      status: (s?.status ?? "not_submitted") as ApprovalRow["status"],
      stance: (s?.stance as string) ?? null,
      committed_brokerage: Number(s?.committed_brokerage) || 0,
      own_cost: Number(s?.own_cost) || 0,
      operating_profit: Number(s?.operating_profit) || 0,
      overhead_cost: Number(s?.overhead_cost) || 0,
      estimated_profit: Number(s?.estimated_profit) || 0,
      growth_pct: Number(s?.growth_pct) || 0,
      planned_overhead: held.reduce((t, c) => t + c.amount, 0),
      overhead_from_planner: held.some((c) => c.label !== OVERHEAD_LINE),
      submitted_at: (s?.submitted_at as string) ?? null,
    };
  });

  return (
    <>
      <PageHeader
        title="AOP Approvals"
        subtitle={`${PLAN_FY} · Submission, Managing Director review, Finance allocation and CEO / CFO sign-off for each vertical`}
      />
      <AopApprovalsClient
        fiscalYear={PLAN_FY}
        rows={rows}
        details={details}
        isFinance={isFinance}
        isBoard={isBoard}
        cycle={cycle}
      />
    </>
  );
}
