"use client";

import { useRouter } from "next/navigation";
import Pick from "@/components/ui/pick";
import { okToLeave } from "@/lib/ui/unsaved";

/* Finance / leadership vertical picker for the AOP builder. Navigates to
   ?bu=<id> so the server re-renders that vertical's plan. BHs never see this
   (they are locked to their own vertical). */
export default function VerticalSwitcher({
  verticals,
  current,
  canEdit,
}: {
  verticals: { id: string; code: string; name: string }[];
  current: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  if (!verticals.length) return null;

  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <Pick label="Vertical" value={current} onChange={async (to) => { if (await okToLeave()) router.push(`/aop-builder?bu=${to}`); }} className="max-w-[300px]">
        {verticals.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>)}
      </Pick>
      <span className="text-[13px] text-ink-muted">
        {canEdit
          ? "You can edit the plan of any vertical."
          : "View only. Each Business Head enters and submits their own plan."}
      </span>
    </div>
  );
}
