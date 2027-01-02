"use client";

import { CalendarRange, IndianRupee, Percent, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import Amount, { Arrow } from "@/components/dashboard/amount";
import { compactLakhs, formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import type { Totals } from "@/lib/dashboard-year";
import { inside, LOOKS, MEASURE, toneOf, type Look, type Mode } from "@/components/dashboard/measure";
import { cn } from "@/lib/utils";

const ICON: Record<Look, LucideIcon> = { rev: IndianRupee, exp: Wallet, ebitda: TrendingUp, margin: Percent, year: CalendarRange };

/** The five figures, each in its own colour and against its AOP. Choosing one turns the chart and the list of verticals to it. */
export default function Kpis({ look, choose, now, end, base, at, done, mode, open }: {
  look: Look; choose: (l: Look) => void; /** The chosen months, added up. */ now: Totals; /** The year by the Latest Estimate. */ end: Totals | null; /** Month by month, with the estimate in the open months. */ base: Totals[]; at: number[]; /** Months that have ended. */ done: number; mode: Mode; /** Why only the AOP is shown. */ open: string;
}) {
  const cur = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, cur), long = [now.rev, now.planRev, end?.rev ?? 0].some((v) => compactLakhs(v, cur).length > 9), complete = done === base.length;
  return (
    <section aria-label="Key figures" className="grid grid-cols-2 gap-3 md:grid-cols-6 md:gap-4 xl:grid-cols-5">
      {LOOKS.map((l) => {
        const m = MEASURE[l], year = l === "year", t = year ? end : now, ahead = !year && mode === "plan", p = t ? m.plan(t) : 0, v = !t ? 0 : ahead ? p : m.now(t), gap = v - p, on = look === l, Icon = ICON[l];
        const text = (x: number) => (m.points ? `${x.toFixed(1)}%` : money(x)), apart = m.points ? `${Math.abs(gap).toFixed(1)} points` : money(Math.abs(gap)), compared = !!t && (year || mode === "actual") && t.planRev > 0;
        return (
          <button key={l} type="button" aria-pressed={on} disabled={!t} onClick={() => choose(l)} style={{ "--c": m.tone, "--f": m.fill ?? m.tone } as React.CSSProperties}
            className="fm-kpi flex min-w-0 flex-col px-4 pb-4 pt-[18px] text-left max-md:pb-2.5 max-md:pt-3.5 max-md:last:col-span-2 sm:px-5 md:max-xl:col-span-2 md:max-xl:[&:nth-child(n+4)]:col-span-3">
            <span className="flex items-center gap-2.5 xl:max-[1849px]:min-h-[35px]">
              <span aria-hidden className="fm-chip grid h-9 w-9 flex-shrink-0 place-items-center rounded-[10px] max-sm:hidden"><Icon className="h-[18px] w-[18px]" strokeWidth={2} /></span>
              <span className="text-[14px] font-medium leading-tight text-ink-muted">{year ? (complete ? "Full-year revenue" : "Estimated full-year revenue") : ahead ? `AOP ${inside(m)}` : l === "rev" ? "Actual revenue" : m.name}</span>
            </span>
            <span className="mt-3.5 flex items-end justify-between gap-3 max-md:mt-2">
              <span className={cn("whitespace-nowrap font-mono font-semibold leading-none text-[color:var(--c)]", long ? "text-[17px] sm:text-[20px] xl:text-[17px] 2xl:text-[21px] min-[1850px]:text-[26px]" : "text-[23px] sm:text-[28px] xl:text-[26px] 2xl:text-[31px] min-[1850px]:text-[36px]")}>{t ? <Amount text={text(v)} /> : "—"}</span>
              {t && !long && <Columns of={base.map((b, i) => (ahead ? m.plan(b) : year || i < done || at.includes(i) ? m.now(b) : 0))} on={(i) => (year ? i < done : at.includes(i))} />}
            </span>
            <span className="mt-3.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t max-md:mt-2.5 max-md:pt-1.5 border-[color:color-mix(in_srgb,var(--c)_16%,transparent)] pt-2.5 text-[13px] leading-snug">
              <span className="whitespace-nowrap text-ink-muted">{compared ? `AOP ${text(p)}` : !t ? (done ? "No AOP to date" : "After the first month closes") : ahead ? open : mode === "running" ? "Month not complete" : "No AOP for this period"}</span>
              {compared && <span className={cn("flex items-baseline gap-1 whitespace-nowrap font-semibold", toneOf(m, gap, apart))}>{/[1-9]/.test(apart) ? <><Arrow up={gap > 0} />{apart}<span className="sr-only">{gap > 0 ? " above" : " below"} AOP</span></> : "In line"}</span>}
            </span>
          </button>
        );
      })}
    </section>
  );
}

/** The months as small columns; those that are part of the figure are darker, and a month with a loss is red. */
function Columns({ of, on }: { of: number[]; on: (i: number) => boolean }) {
  const most = Math.max(...of.map(Math.abs), 1e-9);
  return <span aria-hidden className="mb-0.5 hidden h-[34px] items-end gap-[3px] min-[1850px]:flex">{of.map((v, i) => <i key={i} className={cn("w-[6px] rounded-t-[1.5px]", v < 0 ? "bg-[var(--red)]" : "bg-[var(--f)]")} style={{ height: `${v ? Math.max(6, (Math.abs(v) / most) * 100) : 0}%`, opacity: on(i) ? 0.75 : 0.22 }} />)}</span>;
}

export type Fact = { name: string; value: string; note: string; tone?: string; /** Shows what is behind it. */ open: () => void };
const WIDE = ["", "", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"];
/** Up to four smaller facts under the figures. */
export function Facts({ list }: { list: Fact[] }) {
  if (!list.length) return null;
  return (
    <dl className={cn("fm-swipe grid grid-cols-2 gap-3 md:gap-4", WIDE[list.length])}>
      {list.map((f) => (
        <div key={f.name} className="fm-glass relative flex min-w-0 flex-col px-4 py-3 hover:border-navy sm:px-5">
          <dt className="text-[13px] text-ink-muted"><button type="button" onClick={f.open} className="text-left after:absolute after:inset-0 after:rounded-[10px]">{f.name}</button></dt>
          <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"><span className={cn("whitespace-nowrap font-mono text-[19px] font-semibold sm:text-[21px]", f.tone ?? "text-ink")}><Amount text={f.value} /></span><span className="text-[12.5px] text-ink-subtle">{f.note}</span></dd>
        </div>
      ))}
    </dl>
  );
}
