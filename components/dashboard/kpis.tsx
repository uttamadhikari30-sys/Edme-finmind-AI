"use client";

import { compactLakhs, formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import type { Totals } from "@/lib/dashboard-year";
import { inside, LOOKS, MEASURE, toneOf, type Look, type Mode } from "@/components/dashboard/measure";
import { cn } from "@/lib/utils";

/** The five figures, each against its AOP with its months beside it. Choosing one turns the chart and the list of verticals to it. */
export default function Kpis({ look, choose, now, end, base, at, done, mode, open }: {
  look: Look; choose: (l: Look) => void; /** The chosen months, added up. */ now: Totals; /** The year by the Latest Estimate. */ end: Totals | null; /** Month by month, with the estimate in the open months. */ base: Totals[]; at: number[]; /** Months that have ended. */ done: number; mode: Mode; /** Why only the AOP is shown. */ open: string;
}) {
  const cur = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, cur), long = [now.rev, now.planRev, end?.rev ?? 0].some((v) => compactLakhs(v, cur).length > 9), complete = done === base.length;
  return (
    <section aria-label="Key figures" className="fm-glass grid grid-cols-2 gap-px overflow-hidden rounded-[10px] !bg-[var(--border-2)] md:grid-cols-6 xl:grid-cols-5">
      {LOOKS.map((l) => {
        const m = MEASURE[l], year = l === "year", t = year ? end : now, ahead = !year && mode === "plan", p = t ? m.plan(t) : 0, v = !t ? 0 : ahead ? p : m.now(t), gap = v - p, on = look === l;
        const text = (x: number) => (m.points ? `${x.toFixed(1)}%` : money(x)), apart = m.points ? `${Math.abs(gap).toFixed(1)} points` : money(Math.abs(gap)), compared = !!t && (year || mode === "actual") && t.planRev > 0;
        return (
          <button key={l} type="button" aria-pressed={on} disabled={!t} onClick={() => choose(l)}
            className={cn("relative flex min-w-0 items-stretch justify-between gap-3 bg-card px-4 py-3 text-left focus-visible:![outline-offset:-3px] enabled:hover:bg-card-alt sm:px-5 max-md:last:col-span-2 md:max-xl:col-span-2 md:max-xl:[&:nth-child(n+4)]:col-span-3")}>
            {on && <i aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: "var(--actual)" }} />}
            <span className="flex min-w-0 flex-col">
              <span className="text-[13.5px] font-medium text-ink-muted">{year ? (complete ? "Full-year revenue" : "Estimated full-year revenue") : ahead ? `AOP ${inside(m)}` : l === "rev" ? "Actual revenue" : m.name}</span>
              <span className={cn("mt-1.5 whitespace-nowrap font-mono font-semibold leading-none text-ink", long ? "text-[17px] sm:text-[20px] xl:text-[16px] 2xl:text-[20px] min-[1700px]:text-[25px]" : "text-[23px] sm:text-[28px] xl:text-[25px] 2xl:text-[30px] min-[1700px]:text-[33px]")}>{t ? <Amount text={text(v)} /> : "—"}</span>
              <span className={cn("mt-2 whitespace-nowrap text-[13.5px] font-medium leading-snug", compared ? toneOf(m, gap, apart) : "text-ink-subtle")}>
                {compared ? (/[1-9]/.test(apart) ? <>{apart} {gap >= 0 ? "above" : "below"}<span className={cn(long && "max-sm:hidden xl:max-2xl:hidden")}> AOP</span></> : "In line with AOP") : !t ? (done ? "No AOP to date" : "After the first month closes") : ahead ? open : mode === "running" ? "Month not complete" : "No AOP for this period"}
              </span>
              {compared && <span className="mt-0.5 whitespace-nowrap text-[12.5px] text-ink-subtle min-[1700px]:hidden">AOP {text(p)}</span>}
            </span>
            {compared && (
              <span className={cn("hidden flex-shrink-0 flex-col items-end justify-between", !long && "min-[1700px]:flex")}>
                <Spark gaps={base.slice(0, year ? base.length : done).map((b) => (b.planRev > 0 ? m.now(b) - m.plan(b) : 0))} lower={m.lower} from={done} on={(i) => year || at.includes(i)} />
                <span className="whitespace-nowrap text-[12.5px] leading-snug text-ink-subtle">AOP {text(p)}</span>
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}

/** An amount with its symbol and its unit set small. */
function Amount({ text }: { text: string }) {
  const p = /^(-?)([^\d-]*)([\d,.]+)(.*)$/.exec(text), small = "text-[0.58em] font-medium text-ink-muted";
  return p ? <>{p[1] && "−"}{p[2] && <span className={cn(small, "mr-px")}>{p[2]}</span>}{p[3]}{p[4] && <span className={cn(small, "ml-1")}>{p[4].trim()}</span>}</> : <>{text}</>;
}

/** How far each month was from its AOP, above the line or below it. */
function Spark({ gaps, lower, from, on }: { gaps: number[]; lower?: boolean; /** The first month that is an estimate. */ from: number; on: (i: number) => boolean }) {
  const step = gaps.length > 9 ? 10 : 12, up = Math.max(0, ...gaps), down = Math.max(0, ...gaps.map((g) => -g)), k = 38 / (up + down || 1), zero = up * k;
  return (
    <span aria-hidden className="relative block h-[38px]" style={{ width: gaps.length * step }}>
      {gaps.map((g, i) => <i key={i} className="absolute rounded-[1px]" style={{ width: step - 3, left: i * step + 1.5, top: g > 0 ? zero - g * k : zero, height: Math.max(1, Math.abs(g) * k), background: (lower ? g <= 0 : g >= 0) ? "var(--green)" : "var(--red)", opacity: i >= from ? 0.35 : on(i) ? 0.8 : 0.25 }} />)}
      <i className="absolute inset-x-0 h-px bg-[var(--text-3)]" style={{ top: zero }} />
    </span>
  );
}
