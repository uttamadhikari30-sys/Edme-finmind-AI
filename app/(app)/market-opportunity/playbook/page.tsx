import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AiDistributorsClient from "@/components/market/ai-distributors-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

export default async function DistributionPlaybookPage() {
  await requireUser();
  return (
    <>
      <PageHeader
        title="Go-to-Market Playbook"
        subtitle="Which markets to hit, what each costs to get in, and the P&L — opportunities, distribution value, business model, financials & specialty lines"
      />
      <AiDistributorsClient />
      <div className="mt-4">
        <AIInsightsCard
          page="distribution-playbook"
          density="wide"
          title="🤖 FINMIND Distribution Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "AI-led dealer distribution + specialty lines — value to a dealership, pricing model (share of premium / per policy / subscription), three-year financials and specialty pipeline",
            regulatory: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution",
            note: "Planning figures from the dealer business plan; illustrative, not a forecast.",
          }}
        />
      </div>
    </>
  );
}
