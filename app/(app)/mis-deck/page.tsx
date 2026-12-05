import { requireUser } from "@/lib/auth";
import ModulePlaceholder from "@/components/ui/module-placeholder";

export const dynamic = "force-dynamic";

export default async function MISDeckPage() {
  await requireUser();
  return (
    <ModulePlaceholder
      title="MIS Deck (PPT)"
      subtitle="MIS · one-click monthly MIS presentation for management"
      points={[
        "Auto-build a monthly MIS deck: P&L, MoM, variance, cash & vertical scorecard",
        "Pulls the live numbers, downloads as an editable PowerPoint",
        "Same engine as the AOP Board Pack, tuned for the monthly review",
      ]}
    />
  );
}
