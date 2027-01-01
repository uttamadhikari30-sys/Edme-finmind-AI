"use client";

import { Card, CardHeader } from "@/components/ui/card";
import { percent } from "@/components/dashboard/measure";
import { ebitda, planEbitda, share, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

/** EBITDA margin month by month against the AOP. Months to come show their Latest Estimate. */
export default function MarginTrend({ months, base, done, on }: { months: YearMonth[]; /** With the Latest Estimate in the open months, where there is one. */ base: Totals[]; done: number; /** Part of the period on the page. */ on: (i: number) => boolean }) {
  const now = base.map((t, i) => (t.rev > 0 && (i < done || t.exp > 0) ? share(ebitda(t), t.rev) : null)), aop = base.map((t) => (t.planRev > 0 ? share(planEbitda(t), t.planRev) : null));
  const all = [...now, ...aop].filter((v): v is number => v !== null), n = months.length;
  if (!all.length) return <Card className="h-full"><CardHeader title="EBITDA margin trend" /><p className="px-5 py-4 text-[13.5px] text-ink-muted">No margin can be calculated yet.</p></Card>;
  const top = Math.max(...all), low = Math.min(...all), room = Math.max(1, (top - low) * 0.25), hi = top + room, lo = low - room, x = (i: number) => ((i + 0.5) / n) * 100, y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const path = (list: (number | null)[], from = 0, to = n) => list.slice(from, to).map((v, k) => (v === null ? "" : `${k && list[from + k - 1] !== null ? "L" : "M"}${x(from + k)} ${y(v)}`)).join("");
  const line = { fill: "none", vectorEffect: "non-scaling-stroke" as const, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="EBITDA margin trend" right={<span className="flex items-center gap-4 text-[12.5px] text-ink-subtle"><Key fill="var(--amber)">Actual</Key>{now.some((v, i) => i >= done && v !== null) && <Key fill="color-mix(in srgb, var(--amber) 45%, transparent)">Estimate</Key>}<Key fill="var(--aop)" dashed>AOP</Key></span>} />
      <div className="flex min-h-[230px] flex-1 flex-col px-3 pb-3 pt-4 sm:px-5" role="img" aria-label={`EBITDA margin: ${now.map((v, i) => (v === null ? "" : `${months[i].label} ${percent(v)}${aop[i] === null ? "" : `, AOP ${percent(aop[i]!)}`}`)).filter(Boolean).join("; ")}`}>
        <div className="relative flex-1" aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            <path d={path(aop)} {...line} stroke="var(--aop)" strokeWidth={1.75} strokeDasharray="5 5" />
            {done < n && <path d={path(now, Math.max(0, done - 1))} {...line} stroke="var(--amber)" strokeWidth={2.5} opacity={0.45} />}
            <path d={path(now, 0, done)} {...line} stroke="var(--amber)" strokeWidth={2.5} />
          </svg>
          {now.map((v, i) => v !== null && (
            <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(i)}%`, top: `${y(v)}%` }}>
              <i className="block h-2.5 w-2.5 rounded-full border-2 border-[var(--amber)]" style={{ background: i < done ? "var(--amber)" : "rgb(var(--surface-rgb))", opacity: i < done ? 1 : 0.6 }} />
              <span className={cn("absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[12.5px] leading-none max-sm:hidden", aop[i] !== null && v < aop[i]! ? "top-[17px]" : "bottom-[17px]", i < done && on(i) ? "font-semibold text-ink" : "text-ink-subtle")}>{v.toFixed(1)}</span>
            </span>
          ))}
        </div>
        <div className="mt-3 flex border-t border-[var(--border-2)] pt-2" aria-hidden>{months.map((m, i) => <span key={m.label} className={cn("flex-1 text-center text-[13px]", on(i) ? "text-ink" : "text-ink-subtle")}>{m.label.split(" ")[0]}</span>)}</div>
      </div>
    </Card>
  );
}

const Key = ({ fill, dashed, children }: { fill: string; dashed?: boolean; children: React.ReactNode }) => <span className="flex items-center gap-1.5"><i aria-hidden className="block w-4" style={{ borderTop: `2.5px ${dashed ? "dashed" : "solid"} ${fill}` }} />{children}</span>;
