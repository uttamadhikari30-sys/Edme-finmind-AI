import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import FinancialsClient from "@/components/aop/financials-client";
import { loadAopFinancials } from "@/lib/aop-financials-data";

export const dynamic = "force-dynamic";

/** The AOP as profit and loss, balance sheet and cash flow: one page for the three. */
export default async function AopStatutoryPage({ searchParams }: { searchParams: { statement?: string } }) {
  await requireUser();
  const d = await loadAopFinancials(), asked = searchParams.statement;
  if (!d) return null;
  if (d.isBH) redirect("/dashboard");
  return (
    <>
      <PageHeader title="Financials as per Companies Act" subtitle={`${d.planFy}. From the AOP and the opening balances, phased by month`} />
      <FinancialsClient
        fiscalYear={d.planFy} monthNote={d.note} aop={d.aop} paper={d.paper} paperFees={d.paperFees} initialOpening={d.opening} weights={d.weights} joiners={d.joiners} feeMonths={d.feeMonths}
        uncosted={d.uncosted} canEdit={d.canEdit} version={d.version} first={asked === "bs" || asked === "cfs" ? asked : "pl"}
      />
    </>
  );
}
