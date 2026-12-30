import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MarketOpportunityClient from "@/components/market/market-opportunity-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { loadPerformance } from "@/lib/performance";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MarketOpportunityPage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const { company, label } = await loadPerformance(supabase, (member as any).org_id);
  return (
    <>
      <PageHeader
        title="Market Opportunity"
        subtitle="Target industries with projected revenue, cost to serve and profit on market entry"
      />
      <MarketOpportunityClient base={{ brokerage: company.revenue / 1e7, profit: (company.revenue - company.expense) / 1e7, label: `actual, ${label}` }} />
      <div className="mt-4">
        <AIInsightsCard
          page="market-opportunity"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "new insurance markets to enter — creator economy, gig workers, EV & solar, SME embedded, specialty/parametric, AI-led distribution",
            regulatory: "IRDAI commission-cap proposals (0% motor TP, 5% motor OD, 2.5% group health)",
          }}
        />
      </div>
    </>
  );
}
