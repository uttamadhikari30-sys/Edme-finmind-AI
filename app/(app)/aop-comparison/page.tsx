import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function AOPComparisonPage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="AOP Comparison"
      subtitle="Planning · compare PY AOP, PY Actual and CY AOP side by side"
      points={[
        "Three-way comparison: prior-year AOP, prior-year actual, current-year AOP",
        "Growth and variance columns across revenue, cost and profit by vertical",
        "Shows how realistic the new AOP is against what was planned and delivered",
      ]}
    />
  );
}
