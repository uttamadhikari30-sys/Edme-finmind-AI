import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import CashFlowClient from "@/components/cash-flow/cash-flow-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import NoMonthYet from "@/components/ui/no-month-yet";
import { loadPerformance } from "@/lib/performance";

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

  const month = (await loadPerformance(supabase, orgId)).monthly.at(-1);
  if (!month) return <NoMonthYet title="Cash Flow" subtitle="Estimate from EBITDA" body="The estimate starts from the EBITDA of the latest month with its revenue and cost posted." />;
  const { revenue, expense } = month, ebitda = revenue - expense;

  return (
    <>
      <PageHeader
        title="Cash Flow"
        subtitle={`Estimate from the EBITDA of ${month.label}, the latest posted month`}
      />
      <CashFlowClient periodLabel={month.label} ebitda={ebitda} />
      <div className="mt-4">
        <AIInsightsCard
          page="cash-flow"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: month.label,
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
