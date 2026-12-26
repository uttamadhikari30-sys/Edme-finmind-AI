import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopPlaybookClient, { type PlaybookRow } from "@/components/aop/aop-playbook-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { AOP_CONV_THRESHOLD } from "@/lib/aop/economics";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

const PLAN_FY = fyFor(1);
const BASIS_FY = fyFor(0);

// The scenario playbook is a Finance / CFO tool only.
const PLAYBOOK_ROLES = ["owner", "cfo", "finance"];

export default async function AopPlaybookPage() {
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
  if (!PLAYBOOK_ROLES.includes(role)) redirect("/dashboard");
  const orgId = member.org_id;

  const [{ data: bus }, { data: plan }, { data: costs }, { data: subs }, { data: basisPol }] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase
      .from("aop_plan_lines")
      .select("business_unit_id, planned_premium, brokerage_pct, irdai_pct, conversion_pct, basis")
      .eq("org_id", orgId)
      .eq("fiscal_year", PLAN_FY),
    supabase
      .from("aop_cost_lines")
      .select("business_unit_id, category, amount")
      .eq("org_id", orgId)
      .eq("fiscal_year", PLAN_FY),
    supabase
      .from("aop_submissions")
      .select("business_unit_id, overhead_cost")
      .eq("org_id", orgId)
      .eq("fiscal_year", PLAN_FY),
    supabase
      .from("policies")
      .select("business_unit_id, brokerage_amt")
      .eq("org_id", orgId)
      .eq("fiscal_year", BASIS_FY),
  ]);

  // Prior-year (basis) actual brokerage per vertical — anchors the growth / stance read.
  const priorBrok = new Map<string, number>();
  (basisPol ?? []).forEach((p: any) => {
    priorBrok.set(p.business_unit_id, (priorBrok.get(p.business_unit_id) ?? 0) + (Number(p.brokerage_amt) || 0));
  });

  const committed = new Map<string, number>();
  (plan ?? []).forEach((p: any) => {
    const counts = p.basis === "renewal" || Number(p.conversion_pct) >= AOP_CONV_THRESHOLD;
    if (!counts) return;
    const eff = Number(p.brokerage_pct) * (1 + (Number(p.irdai_pct) || 0) / 100);
    committed.set(p.business_unit_id, (committed.get(p.business_unit_id) ?? 0) + (Number(p.planned_premium) * eff) / 100);
  });

  const own = new Map<string, number>();
  const overheadLines = new Map<string, number>();
  (costs ?? []).forEach((c: any) => {
    const isOverhead = c.category === "mid_office" || c.category === "back_office";
    const m = isOverhead ? overheadLines : own;
    if (c.category === "hiring" || c.category === "direct" || isOverhead) {
      m.set(c.business_unit_id, (m.get(c.business_unit_id) ?? 0) + (Number(c.amount) || 0));
    }
  });
  const subOverhead = new Map<string, number>();
  (subs ?? []).forEach((s: any) => subOverhead.set(s.business_unit_id, Number(s.overhead_cost) || 0));

  const rows: PlaybookRow[] = (bus ?? [])
    .map((b: any) => ({
      code: b.code,
      name: b.name,
      committed: committed.get(b.id) ?? 0,
      ownCost: own.get(b.id) ?? 0,
      // prefer Finance-posted overhead from the submission, else mid/back cost lines
      overhead: subOverhead.get(b.id) || overheadLines.get(b.id) || 0,
      priorBrokerage: priorBrok.get(b.id) ?? 0,
    }))
    .filter((r) => r.committed > 0 || r.ownCost > 0 || r.overhead > 0);

  return (
    <>
      <PageHeader
        title="Scenario Analysis"
        subtitle={`${PLAN_FY} · Scenario analysis for the AOP review: the effect of each driver on company profit (Finance and CFO)`}
      />
      <AopPlaybookClient rows={rows} planFy={PLAN_FY} basisFy={BASIS_FY} />

      {/* AI read of the plan — stance, margin and concentration risk for the AOP meeting */}
      <div className="mt-4">
        <AIInsightsCard
          page="aop-playbook"
          density="wide"
          title="FINMIND AOP Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            plan_fy: PLAN_FY,
            basis_fy: BASIS_FY,
            committed_brokerage_lakh: Number((rows.reduce((s, r) => s + r.committed, 0) / 1e5).toFixed(1)),
            prior_year_brokerage_lakh: Number((rows.reduce((s, r) => s + r.priorBrokerage, 0) / 1e5).toFixed(1)),
            own_cost_lakh: Number((rows.reduce((s, r) => s + r.ownCost, 0) / 1e5).toFixed(1)),
            overhead_lakh: Number((rows.reduce((s, r) => s + r.overhead, 0) / 1e5).toFixed(1)),
            verticals: rows.length,
          }}
        />
      </div>
    </>
  );
}
