import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ProductLabClient from "@/components/market/product-lab-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

export default async function ProductLabPage() {
  await requireUser();
  return (
    <>
      <PageHeader
        title="Product Innovation"
        subtitle="New product concepts with cover design, distribution approach, underwriting view and an indicative premium calculator"
      />
      <ProductLabClient />
      <div className="mt-4">
        <AIInsightsCard
          page="product-lab"
          density="wide"
          title="FINMIND Product Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "new, India-relevant insurance product concepts: parametric income protection, UPI scam cover, weather/heat parametric, exam-day, deepfake, event cancellation, pet reunion; differentiators = instant parametric trigger and prompt claim payment",
            regulatory: "each concept needs reinsurer capacity and IRDAI product approval before launch",
            note: "Illustrative pipeline concepts; premiums are indicative only.",
          }}
        />
      </div>
    </>
  );
}
