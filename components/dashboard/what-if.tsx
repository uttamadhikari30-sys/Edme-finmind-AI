"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, ebitda, planEbitda, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { quiet, withSign } from "@/components/dashboard/measure";
import type { Trial } from "@/components/dashboard/months";
import { cn } from "@/lib/utils";

const SOFT = "color-mix(in srgb, var(--purple) 34%, rgb(var(--surface-rgb)))";

/** The coming months as they are drawn in the chart beside it, and the year end that follows. */
export default function WhatIf({ months, done, earned, base, tried, trial, close }: {
  months: YearMonth[]; /** Months that have ended. */ done: number; /** Revenue in them. */ earned: number; /** With the Latest Estimate in the open months. */ base: Totals[]; /** With the what-if in them. */ tried: Totals[]; trial: Trial; close: () => void;
}) {
  const cur = useCurrency(), a = addUp(tried), b = addUp(base), any = Object.keys(trial.changed).length > 0, more = (v: number) => withSign(v, formatCurrencyLakhs(Math.abs(v), cur)), cell = "whitespace-nowrap py-[5px] pl-4 text-right font-mono";
  const whole = Math.max(a.planRev, a.rev, 1e-9), at = (v: number) => Math.max(0, Math.min(100, (v / whole) * 100));
  return (
    <Card className="h-full">
      <CardHeader title="Year-end what-if" right={<><span className="text-[12.5px] text-ink-subtle">{unitOf(cur)}</span><button type="button" onClick={close} className={quiet}>Close</button></>} />
      <div className="px-5 pb-4">
        <div className="relative mt-5 h-3 rounded-full bg-[var(--border-2)]" role="img" aria-label={`${formatCurrencyLakhs(earned, cur)} earned of the full-year AOP of ${formatCurrencyLakhs(a.planRev, cur)}, ${formatCurrencyLakhs(a.rev, cur)} in the what-if`}>
          <i className="absolute inset-y-0 left-0 rounded-l-full bg-[var(--purple)]" style={{ width: `${at(earned)}%` }} />
          <i className="absolute inset-y-0" style={{ left: `${at(earned)}%`, width: `${Math.max(0, at(a.rev) - at(earned))}%`, background: SOFT }} />
          <i className="absolute -inset-y-1.5 w-0.5" style={{ left: `calc(${at(a.planRev)}% - 2px)`, background: "var(--aop)" }} />
        </div>
        <table className="mt-4 w-full text-[13.5px] text-ink">
          <thead><tr className="text-[12.5px] text-ink-subtle"><th className="py-1 text-left font-medium">Revenue</th><th className="py-1 pl-4 text-right font-medium">{any ? "What-if" : "Estimate"}</th><th className="py-1 pl-4 text-right font-medium">AOP</th></tr></thead>
          <tbody>
            {tried.slice(done).map((t, j) => <tr key={months[done + j].label} className="border-t border-[var(--border-2)]"><td className="py-[5px]">{months[done + j].label}</td><td className={cn(cell, trial.changed[done + j] !== undefined && "font-semibold")}><Money v={t.rev} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={t.planRev} bare /></td></tr>)}
            <tr className="border-t border-[var(--text-3)] font-semibold"><td className="py-[5px]">Full year</td><td className={cell}><Money v={a.rev} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={a.planRev} bare /></td></tr>
            <tr className="border-t border-[var(--border-2)]"><td className="py-[5px]">EBITDA, full year</td><td className={cell}><Money v={ebitda(a)} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={planEbitda(a)} bare /></td></tr>
          </tbody>
        </table>
        <p className="mt-2 text-[13px] text-ink-muted" aria-live="polite">{any ? <>Against the Latest Estimate: revenue <b className="whitespace-nowrap font-semibold text-ink">{more(a.rev - b.rev)}</b>, EBITDA <b className="whitespace-nowrap font-semibold text-ink">{more(ebitda(a) - ebitda(b))}</b>.</> : "Drag a light column of the chart, or start from the revenue the AOP needs."}</p>
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-[13px] text-ink-muted"><input type="checkbox" checked={trial.moves} onChange={(e) => trial.setMoves(e.target.checked)} className="mt-px h-4 w-4 accent-[var(--navy-3)]" />Cost moves with revenue, at the expected cost ratio</label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={trial.reach} className={quiet}>Revenue needed for the AOP</button>
          {any && <button type="button" onClick={trial.reset} className={quiet}>Reset</button>}
          <span className="text-[12.5px] text-ink-subtle">Nothing is saved.</span>
        </div>
      </div>
    </Card>
  );
}
