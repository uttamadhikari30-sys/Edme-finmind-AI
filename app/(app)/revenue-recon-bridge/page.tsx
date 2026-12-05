import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function RevenueReconBridgePage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="Revenue Recon Bridge"
      subtitle="MIS · reconcile reported revenue to the ledger, month on month"
      points={[
        "Bridge from brokerage booked (policies) to revenue in the P&L",
        "Explain the gap: timing, accruals, reversals, cancellations",
        "Tie the MIS revenue to the financial statements line",
      ]}
    />
  );
}
