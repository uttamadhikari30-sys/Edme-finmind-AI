import CostListing from "@/components/cost/cost-listing";

export const dynamic = "force-dynamic";

export default function SalaryCostsPage() {
  return (
    <CostListing
      title="Payroll Cost"
      subtitle="Payroll of Front Office, Mid Office and Support, allocated to verticals through the Allocation Rules"
      covers="Front Office (direct), Mid Office and Support payroll"
      categories={["direct_cost", "salary_mid_office", "salary_support"]}
      advisor={{
        page: "salary-costs",
        key: "salary",
        note: "Payroll cost posted in the ledger for the year to date, with the way it is shared between the verticals.",
      }}
    />
  );
}
