"use client";

import { useRouter } from "next/navigation";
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
    <div className="flex flex-wrap items-center gap-2 mb-4 rounded-xl border border-[var(--border)] bg-card px-3 py-2">
      <span className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Vertical</span>
      <select
        aria-label="Vertical"
        value={current}
        onChange={async (e) => { const to = e.target.value; if (await okToLeave()) router.push(`/aop-builder?bu=${to}`); }}
        className="max-w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-1.5 text-[12.5px] font-semibold text-navy focus:border-navy outline-none"
      >
        {verticals.map((v) => (
          <option key={v.id} value={v.id}>
            {v.code} · {v.name}
          </option>
        ))}
      </select>
      <span className="text-[12px] text-ink-muted">
        {canEdit
          ? "You can edit the plan of any vertical."
          : "View only. Each Business Head enters and submits their own plan."}
      </span>
      <span className="ml-auto text-[12px] font-semibold text-ink-subtle">{verticals.length} verticals</span>
    </div>
  );
}
