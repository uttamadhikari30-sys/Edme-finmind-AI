import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function CostBridgePage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="Cost Bridge"
      subtitle="MIS · reconcile reported cost to the ledger, month on month"
      points={[
        "Bridge from planned/allocated cost to actual cost in the P&L",
        "Split by employee, commission, overhead and direct cost",
        "Explain variances: accruals, one-offs, reclassifications",
      ]}
    />
  );
}
