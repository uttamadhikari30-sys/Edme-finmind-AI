import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopPlaybookClient from "@/components/aop/aop-playbook-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { planYear } from "@/lib/aop/plan-year";
import { loadAopSummary } from "@/lib/aop/summary";
import { PLATFORM } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function AopPlaybookPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");

  const { fy: planFy, basis: basisFy } = await planYear(supabase, member.org_id);
  const { rows: all, total } = await loadAopSummary(supabase, member.org_id, planFy);
  const rows = all.filter((r) => r.revenue > 0 || r.ownCost > 0 || r.overhead > 0), lakh = (v: number) => +(v / 1e5).toFixed(1);

  return (
    <>
      <PageHeader title="Scenario Analysis" subtitle={`${planFy} · The effect of each driver on company EBITDA, for the AOP review`} />
      <AopPlaybookClient rows={rows} planFy={planFy} basisFy={basisFy} />
      <div className="mt-4">
        <AIInsightsCard
          page="aop-playbook"
          density="wide"
          context={{
            org: PLATFORM,
            plan_fy: planFy,
            basis_fy: basisFy,
            committed_brokerage_lakh: lakh(total.revenue),
            latest_estimate_this_year_lakh: lakh(total.base),
            ...(total.fees > 0 && { distribution_fees_lakh: lakh(total.fees) }),
            own_cost_lakh: lakh(total.ownCost),
            mid_office_and_support_lakh: lakh(total.overhead),
            ebitda_lakh: lakh(total.profit),
            verticals: rows.length,
          }}
        />
      </div>
    </>
  );
}
