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
        subtitle="Which markets to hit, what each costs to get in, and the P&L — opportunities, why these markets, target market, business model, financials & specialty lines"
      />
      <AiDistributorsClient />
      <div className="mt-4">
        <AIInsightsCard
          page="distribution-playbook"
          density="wide"
          title="🤖 FINMIND Distribution Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "entering 19 new insurance markets (creator economy, gig, EV & solar, SME-embedded, cyber, parametric agri, specialty & white-space lines) via three go-to-market motions — embedded, aggregator-led and reinsurer-backed programmes",
            regulatory: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution",
            note: "Planning figures modeled at a ~7% capture of each market's pool; illustrative, not a forecast.",
          }}
        />
      </div>
    </>
  );
}
