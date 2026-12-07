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
        title="Product Lab"
        subtitle="World-first covers built to go viral — each with how it works, how it reaches people, an underwriter's view and a live premium calculator"
      />
      <ProductLabClient />
      <div className="mt-4">
        <AIInsightsCard
          page="product-lab"
          density="wide"
          title="🤖 FINMIND Product Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            focus: "blue-ocean, India-relevant insurance products built to go viral — parametric income protection, UPI scam cover, weather/heat parametric, exam-day, deepfake, event cancellation, pet reunion; viral edge = instant parametric trigger + shareable story",
            regulatory: "each concept needs reinsurer capacity and IRDAI product approval before launch",
            note: "Illustrative pipeline concepts; premiums are indicative only.",
          }}
        />
      </div>
    </>
  );
}
