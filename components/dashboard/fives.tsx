"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import { reached } from "@/components/dashboard/measure";
import type { Row } from "@/components/dashboard/verticals";
import { share } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

const count = (n: number) => ["", "one", "two", "three", "four", "five"][n] ?? String(n);

/** The best and the weakest verticals by their share of the AOP, in one card. Choosing one sets the page to it. */
export default function Fives({ ranked, still, period, pick, open, fy }: { /** With an AOP, the best first. */ ranked: Row[]; /** What a vertical still has to earn a month to finish on its AOP. */ still: (id: string) => number; period: string; pick: (id: string) => void; /** The year has months to come. */ open: boolean; fy: string }) {
  const five = Math.min(5, Math.ceil(ranked.length / 2)), low = ranked.slice(five).slice(-5).reverse();
  const part = (title: string, note: string, rows: Row[], good: boolean, beside: (r: Row) => React.ReactNode) => (
    <section className="flex flex-1 flex-col">
      <h4 className="flex items-baseline justify-between gap-3 border-b border-[var(--border-2)] bg-card-alt px-5 py-1.5 text-[13px] font-semibold text-ink">{title}<span className="text-[12.5px] font-normal text-ink-subtle">{note}</span></h4>
      <ol className="flex flex-1 flex-col divide-y divide-[var(--border-2)]">
        {rows.map((r, i) => {
          const pace = share(r.rev, r.planRev);
          return (
            <li key={r.id} className="flex flex-1">
              <button type="button" onClick={() => pick(r.id)} title={`Show ${r.name} only`} className="flex w-full items-center gap-3 px-5 py-[5px] text-left hover:bg-navy/[0.04] focus-visible:![outline-offset:-3px]">
                <span aria-hidden className={cn("grid h-[22px] w-[22px] flex-none place-items-center rounded-full font-mono text-[12.5px] font-semibold", good ? "bg-edgreen-50 text-edgreen" : "bg-edred-50 text-edred")}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink"><UnitName name={r.name} /></span>
                <span className="whitespace-nowrap font-mono text-[13px] text-ink-muted">{beside(r)}</span>
                <span className={cn("w-[58px] text-right font-mono text-[14.5px] font-semibold", reached(pace / 100).text)}>{pace.toFixed(1)}%</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="Top and bottom verticals" right={<span className="text-[12.5px] text-ink-subtle">Revenue, share of the AOP · {period}</span>} />
      {part(`Top ${count(five)}`, "Variance to AOP", ranked.slice(0, five), true, (r) => <Money v={r.rev - r.planRev} plus />)}
      {low.length > 0 && part(`Bottom ${count(low.length)}: improvement required`, open ? `Required a month for the ${fy} AOP` : "Variance to AOP", low, false, (r) => (!open ? <Money v={r.rev - r.planRev} plus /> : still(r.id) > 0 ? <Money v={still(r.id)} /> : "AOP met"))}
    </Card>
  );
}
