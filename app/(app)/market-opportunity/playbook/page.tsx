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
        subtitle="Which markets to hit, what each costs to get in, and the P&L across the Edme Platform — opportunities, why these markets, target market, business model & financials"
      />
      <AiDistributorsClient />
      <div className="mt-4">
        <AIInsightsCard
          page="distribution-playbook"
          density="wide"
          title="🤖 FINMIND Distribution Advisor"
          context={{
            org: "Edme Platform — Edme Insurance Brokers Limited (EIBL), Edme Services Private Limited (ESPL), Edme Global Capital IFSC Private Limited (EGCL)",
            focus: "entering 20 new insurance markets (creator economy, gig, EV & solar, SME-embedded, cyber, parametric agri & white-space lines) via three go-to-market motions mapped to the three entities — embedded (EIBL), aggregator-led (ESPL) and reinsurer-backed programmes (EGCL)",
            regulatory: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution",
            note: "One capture scenario (Conservative 4% / Moderate 7% / Aggressive 10%) drives every view; figures illustrative, not a forecast.",
          }}
        />
      </div>
    </>
  );
}
