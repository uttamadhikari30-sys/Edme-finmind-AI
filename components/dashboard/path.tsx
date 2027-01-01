"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, ebitda, planEbitda, spanLabel, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { quiet, withSign } from "@/components/dashboard/measure";
import type { Trial } from "@/components/dashboard/months";
import { cn } from "@/lib/utils";

const SOFT = "color-mix(in srgb, var(--actual) 28%, rgb(var(--surface-rgb)))";

/** The full-year AOP as a distance: what is earned, what the Latest Estimate adds, and what the coming months would have to
 *  bring. In the what-if the coming months are listed as they are drawn in the chart. */
export default function Path({ fy, months, totals, base, tried, end, trial, on, open }: {
  fy: string; months: YearMonth[]; totals: Totals[]; /** With the Latest Estimate in the open months. */ base: Totals[]; /** With the what-if in them. */ tried: Totals[]; end: Totals | null; trial: Trial;
  /** The what-if is open. */ on: boolean; open: (v: boolean) => void;
}) {
  const cur = useCurrency(), done = months.filter((m) => m.state === "done").length, left = months.length - done, now = addUp(totals.slice(0, done)), aop = addUp(totals).planRev;
  const whole = Math.max(aop, now.rev, end ? addUp(tried).rev : 0), at = (v: number) => (whole > 0 ? Math.max(0, Math.min(100, (v / whole) * 100)) : 0), rest = left ? spanLabel(months, [done, months.length - 1]) : "";
  const lines: [string, React.ReactNode][] = [
    ...(done ? [["Average a month so far", <Money key="a" v={now.rev / done} bare />] as [string, React.ReactNode]] : []),
    ...(left && aop > 0 ? [[`Needed a month, ${rest}`, aop > now.rev ? <Money key="n" v={(aop - now.rev) / left} bare /> : "AOP achieved"] as [string, React.ReactNode]] : []),
    ...(left && end ? [[`Estimated a month, ${rest}`, <Money key="e" v={(end.rev - now.rev) / left} bare />] as [string, React.ReactNode]] : []),
    ...(!left && aop > 0 ? [["Variance to AOP", <Money key="v" v={now.rev - aop} plus bare />] as [string, React.ReactNode]] : []),
  ];
  return (
    <Card className="h-full">
      <CardHeader title={on ? "Year-end what-if" : "Path to the full-year AOP"} right={<><span className="text-[12.5px] text-ink-subtle">{unitOf(cur)}</span>{end && left > 0 && <button type="button" onClick={() => open(!on)} className={quiet}>{on ? "Close" : "What-if"}</button>}</>} />
      {aop <= 0 ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">No AOP has been entered for {fy}.</p> : (
        <div className="px-5 pb-3 min-[1700px]:pb-[46px]">
          <div className="relative mt-8 h-3.5 bg-[var(--border-2)]" role="img" aria-label={`${formatCurrencyLakhs(now.rev, cur)} earned of the full-year AOP of ${formatCurrencyLakhs(aop, cur)}${end && left ? `, ${formatCurrencyLakhs(addUp(tried).rev, cur)} ${on ? "in the what-if" : "by the Latest Estimate"}` : ""}`}>
            <i className="absolute inset-y-0 left-0" style={{ width: `${at(now.rev)}%`, background: "var(--actual)" }} />
            {end && left > 0 && <i className="absolute inset-y-0" style={{ left: `${at(now.rev)}%`, width: `${Math.max(0, at(addUp(tried).rev) - at(now.rev))}%`, background: SOFT }} />}
            {done > 0 && left > 0 && <><i className="absolute -inset-y-1.5 w-[2px]" style={{ left: `calc(${at(now.planRev)}% - 1px)`, background: "var(--aop)" }} /><span className="absolute -top-[26px] whitespace-nowrap text-[12.5px] text-ink-muted" style={at(now.planRev) > 75 ? { right: `${Math.max(0, 100 - at(now.planRev) - 12)}%` } : at(now.planRev) < 25 ? { left: 0 } : { left: `${at(now.planRev)}%`, transform: "translateX(-50%)" }}>AOP to date</span></>}
            <i className="absolute -inset-y-1.5 w-[2px]" style={{ left: `calc(${at(aop)}% - 2px)`, background: "var(--aop)" }} />
          </div>
          <p className="mt-2.5 flex justify-between gap-3 text-[13px] text-ink-muted"><span>{done ? `${spanLabel(months, [0, done - 1])}: ` : "Earned: "}<span className="font-mono text-ink"><Money v={now.rev} bare /></span></span><span>AOP <span className="font-mono text-ink"><Money v={aop} bare /></span></span></p>
          {on ? <WhatIf months={months} done={done} base={base} tried={tried} trial={trial} /> : (
            <dl className="mt-2.5 text-[13.5px]">{lines.map(([name, v]) => <div key={name} className="flex items-baseline justify-between gap-3 border-t border-[var(--border-2)] py-1.5"><dt className="text-ink">{name}</dt><dd className="font-mono text-[15px] font-semibold text-ink">{v}</dd></div>)}</dl>
          )}
        </div>
      )}
    </Card>
  );
}

/** The coming months, and the year end that follows. */
function WhatIf({ months, done, base, tried, trial }: { months: YearMonth[]; done: number; base: Totals[]; tried: Totals[]; trial: Trial }) {
  const cur = useCurrency(), a = addUp(tried), b = addUp(base), any = Object.keys(trial.changed).length > 0, more = (v: number) => withSign(v, formatCurrencyLakhs(Math.abs(v), cur)), cell = "whitespace-nowrap py-[5px] pl-4 text-right font-mono";
  return (
    <>
      <table className="mt-3 w-full text-[13.5px] text-ink">
        <thead><tr className="border-t border-[var(--border-2)] text-[12.5px] text-ink-subtle"><th className="py-1 text-left font-medium">Revenue</th><th className="py-1 pl-4 text-right font-medium">{any ? "What-if" : "Estimate"}</th><th className="py-1 pl-4 text-right font-medium">AOP</th></tr></thead>
        <tbody>
          {tried.slice(done).map((t, j) => <tr key={months[done + j].label} className="border-t border-[var(--border-2)]"><td className="py-[5px]">{months[done + j].label}</td><td className={cn(cell, trial.changed[done + j] !== undefined && "font-semibold")}><Money v={t.rev} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={t.planRev} bare /></td></tr>)}
          <tr className="border-t border-[var(--text-3)] font-semibold"><td className="py-[5px]">Full year</td><td className={cell}><Money v={a.rev} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={a.planRev} bare /></td></tr>
          <tr className="border-t border-[var(--border-2)]"><td className="py-[5px]">EBITDA, full year</td><td className={cell}><Money v={ebitda(a)} bare /></td><td className={cn(cell, "text-ink-muted")}><Money v={planEbitda(a)} bare /></td></tr>
        </tbody>
      </table>
      <p className="mt-1.5 text-[13px] text-ink-muted" aria-live="polite">{any ? <>Against the Latest Estimate: revenue <b className="whitespace-nowrap font-semibold text-ink">{more(a.rev - b.rev)}</b>, EBITDA <b className="whitespace-nowrap font-semibold text-ink">{more(ebitda(a) - ebitda(b))}</b>.</> : "Drag a light column of the chart, or start from the revenue the AOP needs."}</p>
      <label className="mt-2 flex cursor-pointer items-start gap-2 text-[13px] text-ink-muted"><input type="checkbox" checked={trial.moves} onChange={(e) => trial.setMoves(e.target.checked)} className="mt-px h-4 w-4 accent-[var(--navy-3)]" />Cost moves with revenue, at the expected cost ratio</label>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={trial.reach} className={quiet}>Revenue needed for the AOP</button>
        {any && <button type="button" onClick={trial.reset} className={quiet}>Reset</button>}
        <span className="text-[12.5px] text-ink-subtle">Nothing is saved.</span>
      </div>
    </>
  );
}
