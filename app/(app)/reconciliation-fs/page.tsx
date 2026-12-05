import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function ReconciliationFSPage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="Reconciliation with FS"
      subtitle="MIS · tie the MIS numbers to the audited financial statements"
      points={[
        "Reconcile MIS revenue, cost and PAT to the FS / Ind-AS statements",
        "Flag mapping differences between MIS buckets and GL accounts",
        "Produce a sign-off-ready reconciliation for Finance & audit",
      ]}
    />
  );
}
