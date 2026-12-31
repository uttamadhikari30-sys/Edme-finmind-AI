"use client";

import { useEffect, useState } from "react";
import Money from "@/components/ui/money";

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

  const pct = Number(row.rev_attainment_pct);
  const ahead = pct >= 100;
  const gap = Number(row.aop_revenue) - Number(row.actual_revenue);
  const profitGap = Number(row.aop_profit) - Number(row.actual_profit);

  const Stat = ({ label, actual, aop }: { label: string; actual: number | string; aop: number | string }) => {
    const a = Number(actual);
    const b = Number(aop);
    const ok = a >= b;
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
        <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className="font-mono text-[18px] font-bold text-ink mt-0.5">{L(actual)}</div>
        <div className={`text-[11px] font-semibold mt-0.5 ${ok ? "text-edgreen" : "text-edred"}`}>
          {ok ? "Above" : "Below"} AOP of {L(aop)}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-card rounded-2xl shadow-deep border border-[var(--border)] overflow-hidden animate-fade-up"
      >
        <div
          className="px-6 py-5 text-white relative"
          style={{ background: ahead
            ? "rgb(var(--green-rgb))"
            : "var(--hero-grad)" }}
        >
          <button onClick={() => setOpen(false)} className="absolute top-3 right-4 text-[13px] font-semibold text-white/80 hover:text-white">Close</button>
          <div className="text-[11px] uppercase tracking-[2px] text-white/60 font-bold">Performance summary · {period}</div>
          <div className="font-serif text-[24px] font-bold mt-1">Welcome, {name.split(" ")[0]}</div>
          <div className="text-[13.5px] text-white/85 mt-1.5">
            {ahead ? (
              <>{unit ? `${unit} is` : "You are"} <b>{(pct - 100).toFixed(0)}% above</b> {unit ? "its" : "your"} AOP revenue.</>
            ) : (
              <>{unit ? `${unit} is` : "You are"} <b>{(100 - pct).toFixed(0)}% below</b> AOP, a shortfall of <b>{L(gap)}</b> of revenue.</>
            )}
          </div>
        </div>

        <div className="p-5 grid grid-cols-3 gap-3">
          <Stat label="Revenue" actual={row.actual_revenue} aop={row.aop_revenue} />
          <Stat label="Profit" actual={row.actual_profit} aop={row.aop_profit} />
          <Stat label="Cost" actual={row.actual_expense} aop={row.aop_expense} />
        </div>

        <div className="px-5 pb-5">
          <div className={`rounded-xl px-4 py-3 text-[12.5px] font-semibold ${
            ahead ? "bg-edgreen-50 text-edgreen border border-edgreen/20" : "bg-gold-50 text-gold border border-gold/20"
          }`}>
            {ahead
              ? "Variable pay: on track, at or above 100% of AOP."
              : <>Variable pay: {pct.toFixed(0)}% of AOP. A further {L(gap)} revenue ({L(profitGap)} profit) is required to meet the AOP.</>}
          </div>
          <button
            onClick={() => setOpen(false)}
            className="mt-3 w-full rounded-lg bg-navy text-white font-semibold text-[13px] py-2.5 hover:bg-navy-800"
          >
            View dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
