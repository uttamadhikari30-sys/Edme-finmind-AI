import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function MarketToTargetPage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="Market to Target"
      subtitle="Analytics · track each vertical's actual vs AOP target with gap-to-close"
      points={[
        "Per-vertical actual vs AOP target, attainment % and gap to close",
        "Pace / run-rate view: on track, ahead, or behind for the full year",
        "Ties into Market Opportunity to redirect effort to the best segments",
      ]}
    />
  );
}
