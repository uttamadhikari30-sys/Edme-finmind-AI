import CostListing from "@/components/cost/cost-listing";

export const dynamic = "force-dynamic";

export default function AdminExpensesPage() {
  return (
    <CostListing
      title="Administrative Expenses"
      subtitle="Mid office and support cost accounts from the ledger, distributed across verticals through the Allocation Rules"
      covers="Office rent, marketing, travel, professional fees, other overheads"
      categories={["admin_overhead", "other"]}
      advisor={{
        page: "admin-expenses",
        key: "admin",
        note: "Administrative cost posted in the ledger for the year to date, with the way it is shared between the verticals.",
      }}
    />
  );
}
