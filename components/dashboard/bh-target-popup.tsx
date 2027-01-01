"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Money from "@/components/ui/money";
import { cn } from "@/lib/utils";

type Row = {
  bu_id: string;
  actual_revenue: number | string;
  aop_revenue: number | string;
  actual_expense: number | string;
  aop_expense: number | string;
  actual_profit: number | string;
  aop_profit: number | string;
  rev_attainment_pct: number | string;
};

const L = (v: number | string) => <Money v={v} />;

export default function BhTargetPopup({
  row,
  name,
  unit,
  period,
}: {
  row: Row | null;
  name: string;
  /** The vertical, named where the dashboard behind shows others too. */
  unit?: string;
  period: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!row) return;
    const key = `fm-bh-popup-${row.bu_id}-${period}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {}
    setOpen(true);
  }, [row, period]);

  if (!row || !open) return null;

  const pct = Number(row.rev_attainment_pct), ahead = pct >= 100, near = Math.abs(pct - 100) < 1 ? 1 : 0;
  const gap = Number(row.aop_revenue) - Number(row.actual_revenue), ebitdaGap = Number(row.aop_profit) - Number(row.actual_profit);

  const Stat = ({ label, actual, aop, lower }: { label: string; actual: number | string; aop: number | string; /** Below the AOP is good. */ lower?: boolean }) => {
    const above = Number(actual) >= Number(aop);
    return (
      <div className="min-w-0 px-5 py-4">
        <p className="text-[13px] font-medium text-ink-muted">{label}</p>
        <p className="mt-1.5 font-mono text-[20px] font-semibold leading-none text-ink">{L(actual)}</p>
        <p className={cn("mt-2 text-[12.5px] font-medium", above !== !!lower ? "text-edgreen" : "text-edred")}>{above ? "Above" : "Below"} AOP of {L(aop)}</p>
      </div>
    );
  };

  // Outside the page: its entry movement would otherwise place the note by the height of the page, and scroll to it.
  return createPortal(
    <div className="fixed inset-0 z-[200] !m-0 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Performance summary" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="w-full max-w-lg overflow-hidden rounded-[10px] border border-[var(--border)] bg-card shadow-deep">
        <div className="relative px-5 pb-4 pt-5">
          <button type="button" onClick={() => setOpen(false)} className="absolute right-5 top-5 text-[13px] font-semibold text-navy hover:underline">Close</button>
          <p className="text-[13px] text-ink-subtle">Performance summary · {period}</p>
          <h2 className="mt-1 font-serif text-[24px] font-semibold leading-snug text-ink">Welcome, {name.split(" ")[0]}</h2>
          <p className="mt-1 text-[14.5px] leading-relaxed text-ink-muted">
            {ahead
              ? <>{unit ? `${unit} is` : "You are"} <b className="font-semibold text-ink">{(pct - 100).toFixed(near)}% above</b> {unit ? "its" : "your"} AOP revenue.</>
              : <>{unit ? `${unit} is` : "You are"} <b className="font-semibold text-ink">{(100 - pct).toFixed(near)}% below</b> AOP, a shortfall of <b className="font-semibold text-ink">{L(gap)}</b> of revenue.</>}
          </p>
        </div>

        <div className="grid divide-y divide-[var(--border-2)] border-y border-[var(--border-2)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Stat label="Revenue" actual={row.actual_revenue} aop={row.aop_revenue} />
          <Stat label="Cost" actual={row.actual_expense} aop={row.aop_expense} lower />
          <Stat label="EBITDA" actual={row.actual_profit} aop={row.aop_profit} />
        </div>

        <div className="px-5 pb-5 pt-4">
          <p className="text-[13.5px] leading-relaxed text-ink-muted">
            {ahead
              ? "Variable pay: on track, at or above 100% of AOP."
              : <>Variable pay: {pct.toFixed(near)}% of AOP. A further {L(gap)} of revenue{ebitdaGap > 0 && <> and {L(ebitdaGap)} of EBITDA</>} is required to meet the AOP.</>}
          </p>
          <button type="button" autoFocus onClick={() => setOpen(false)} className="mt-4 w-full rounded-lg bg-navy py-2.5 text-[13.5px] font-semibold text-white hover:bg-navy-800">View dashboard</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
