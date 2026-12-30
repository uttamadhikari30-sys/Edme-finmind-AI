import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import CashFlowClient from "@/components/cash-flow/cash-flow-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import NoMonthYet from "@/components/ui/no-month-yet";
import { loadMonths } from "@/lib/periods";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function CashFlowPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error } = (await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const month = (await loadMonths(supabase, orgId)).ended.at(-1);
  if (!month) return <NoMonthYet title="Cash Flow" subtitle="Estimate from EBITDA" body="The estimate starts from the EBITDA of the latest month with its revenue and cost posted." />;
  const [kpi] = rowsOf(await supabase.rpc("fn_dashboard_kpis", { p_org_id: orgId, p_period_id: month.id }));

  const revenue = Number(kpi?.revenue ?? 0);
  const expense = Number(kpi?.expense ?? 0);
  const ebitda = revenue - expense;

  return (
    <>
      <PageHeader
        title="Cash Flow"
        subtitle={`Estimate from the EBITDA of ${month.period_label}, the latest posted month`}
      />
      <CashFlowClient periodLabel={month.period_label} ebitda={ebitda} />
      <div className="mt-4">
        <AIInsightsCard
          page="cash-flow"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: month.period_label,
            revenue_inr: revenue,
            expense_inr: expense,
            ebitda_inr: ebitda,
            note: "Only EBITDA is actual. Every other cash line on this page is an assumed ratio, not a company figure: say so where you use it.",
          }}
        />
      </div>
    </>
  );
}
