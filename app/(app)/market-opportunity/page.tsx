import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MarketOpportunityClient from "@/components/market/market-opportunity-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

export default async function MarketOpportunityPage() {
  await requireUser();
  return (
    <>
      <PageHeader
        title="Market Opportunity"
        subtitle="Future of insurance · target industries · revenue, cost-to-serve & profit if we enter a market"
      />
      <MarketOpportunityClient />
      <div className="mt-4">
        <AIInsightsCard
          page="market-opportunity"
          density="wide"
          title="🤖 FINMIND Market Advisor"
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
