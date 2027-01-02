"use client";

import { FixedNote } from "@/components/allocation/demo-note";
import DriverList from "@/components/allocation/driver-list";
import { TINT, type Chosen } from "@/components/allocation/use-sharing";
import { percent } from "@/components/dashboard/measure";
import Money from "@/components/ui/money";
import { sameWay, SHARED_COSTS, sum, type Sharing } from "@/lib/allocation/effect";
import { hasRule, wayName } from "@/lib/allocation/model";

/** The four kinds of shared cost, each with its amount and the drivers it is shared by. */
export default function CostCards({ d, s, heads }: { d: Sharing; s: Chosen; /** What each cost is made of, below its drivers. */ heads?: boolean }) {
  const revenue = sum(d.base.units.map((u) => u.revenue)), alike = s.ways.every((w) => sameWay(w, s.ways[0]));
  return (
    <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {SHARED_COSTS.map((k, i) => {
        const amount = sum(s.rows.map((r) => r.cost[i])), own = d.heads.filter((h) => h.kind === i);
        return (
          <section key={k.label} aria-label={k.label} className="fm-glass relative flex flex-col overflow-hidden rounded-[10px] px-4 pb-3.5 pt-4">
            <i aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: TINT[i] }} />
            <h3 className="text-[14px] font-semibold leading-snug text-ink">{k.label}</h3>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2"><span className="font-mono text-[20px] font-semibold text-ink"><Money v={amount} /></span><span className="text-[12.5px] text-ink-subtle">{percent(revenue > 0 ? (amount / revenue) * 100 : 0)} of {d.purpose === "aop" ? "AOP Revenue" : "revenue"}</span></div>
            {d.frozen ? <p className="mt-2 text-[12.5px] text-ink-subtle">Frozen with the AOP of each vertical.</p> : d.rulesOnly ? <p className="mt-2 text-[13px] leading-snug text-ink-muted">{hasRule(s.now[i]) ? `Shared by ${wayName(s.now[i])}` : "No rule yet, so it goes by Actual Revenue"}</p> : (
              <div className="mt-3">
                <div className="mb-1 text-[12.5px] font-medium text-ink-muted">Shared by</div>
                <DriverList label={k.label} category={k.category} way={s.ways[i]} figures={d.figures} disabled={s.busy} onChange={(w) => s.choose((x, n) => (n === i ? w : x))}>
                  {!alike && <button type="button" onClick={() => s.choose(() => s.ways[i])} className="ml-auto text-[12.5px] font-semibold text-navy hover:underline" title="Share all four costs like this one">Use for all four</button>}
                </DriverList>
                <FixedNote d={d} category={k.category} />
              </div>
            )}
            {heads && own.length > 0 && (
              <dl className="mt-3.5 border-t border-[var(--border-2)] pt-2.5 text-[12.5px]">
                {own.map((h) => <div key={h.name} className="flex justify-between gap-3 py-0.5"><dt className="min-w-0 text-ink-muted">{h.name}</dt><dd className="whitespace-nowrap font-mono text-ink"><Money v={h.amount} /></dd></div>)}
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}
