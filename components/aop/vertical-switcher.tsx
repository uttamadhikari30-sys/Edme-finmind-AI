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
    <div className="flex items-center gap-2 mb-4 rounded-xl border border-[var(--border)] bg-card px-3 py-2">
      <span className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Vertical</span>
      <select
        value={current}
        onChange={(e) => okToLeave() && router.push(`/aop-builder?bu=${e.target.value}`)}
        className="rounded-md border border-[var(--border)] bg-card px-2.5 py-1.5 text-[12.5px] font-semibold text-navy focus:border-navy outline-none"
      >
        {verticals.map((v) => (
          <option key={v.id} value={v.id}>
            {v.code} · {v.name}
          </option>
        ))}
      </select>
      <span className="text-[11px] text-ink-muted">
        {canEdit
          ? "You can edit any vertical's plan — switch and save."
          : "View-only — each Business Head enters and submits their own plan."}
      </span>
      <span className="ml-auto text-[11px] font-semibold text-ink-subtle">{verticals.length} verticals</span>
    </div>
  );
}
