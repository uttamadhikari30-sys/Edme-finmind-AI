import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import FinancialsClient from "@/components/aop/financials-client";
import { loadAopFinancials } from "@/lib/aop-financials-data";

export const dynamic = "force-dynamic";

export default async function AOPBSPage() {
  await requireUser();
  const d = await loadAopFinancials();
  if (!d) return null;
  if (d.isBH) redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="AOP Balance Sheet"
        subtitle={`${d.planFy} · Derived from the opening balances and the AOP, phased by month`}
      />
      <FinancialsClient
        fiscalYear={d.planFy}
        monthNote={d.note}
        aop={d.aop}
        initialOpening={d.opening}
        weights={d.weights}
        joiners={d.joiners}
        uncosted={d.uncosted}
        canEdit={d.canEdit}
        version={d.version}
        view="bs"
      />
    </>
  );
}
