"use client";

import { Card, CardHeader } from "@/components/ui/card";
import { percent } from "@/components/dashboard/measure";
import { ebitda, planEbitda, share, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

/** EBITDA margin month by month against the AOP. Months to come show their Latest Estimate. Choosing a month sets the page to it. */
export default function MarginTrend({ months, base, done, on, pick }: { months: YearMonth[]; /** With the Latest Estimate in the open months, where there is one. */ base: Totals[]; done: number; /** Part of the period on the page. */ on: (i: number) => boolean; pick: (i: number, extend?: boolean) => void }) {
  const now = base.map((t, i) => (t.rev > 0 && (i < done || t.exp > 0) ? share(ebitda(t), t.rev) : null)), aop = base.map((t) => (t.planRev > 0 ? share(planEbitda(t), t.planRev) : null));
  if (![...now, ...aop].some((v) => v !== null)) return <Card className="h-full"><CardHeader title="EBITDA margin trend" /><p className="px-5 py-4 text-[13.5px] text-ink-muted">No margin can be calculated yet.</p></Card>;
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="EBITDA margin trend" right={<span className="flex items-center gap-4 text-[12.5px] text-ink-subtle"><Key fill="var(--amber)">Actual</Key>{now.some((v, i) => i >= done && v !== null) && <Key fill="color-mix(in srgb, var(--amber) 45%, transparent)">Estimate</Key>}<Key fill="var(--aop)" dashed>AOP</Key></span>} />
      <Lines label="EBITDA margin" months={months} now={now} aop={aop} done={done} on={on} tone="var(--amber)" text={percent} brief={(v) => v.toFixed(1)} pick={pick} every />
    </Card>
  );
}

/** One figure month by month as a line, and its AOP as a dashed one. Months to come are lighter. */
export function Lines({ label, months, now, aop, done, on, tone, text, brief, every, zero, pick, peek }: {
  label: string; months: YearMonth[]; /** null: nothing yet. */ now: (number | null)[]; aop: (number | null)[]; done: number; on: (i: number) => boolean; tone: string; text: (v: number) => string;
  /** The number at a point: at every one, or only at the highest, the lowest and the latest. */ brief: (v: number) => string; every?: boolean; /** The scale begins at zero. */ zero?: boolean; pick?: (i: number, extend?: boolean) => void; peek?: (i: number | null) => void;
}) {
  const n = months.length, all = [...now, ...aop].filter((v): v is number => v !== null), had = now.flatMap((v, i) => (v !== null && i < done ? [v] : []));
  const top = Math.max(...all), low = Math.min(...all), room = Math.max(zero ? 1e-9 : 1, (top - low) * 0.25), hi = top + room, lo = zero ? Math.min(0, low - (low < 0 ? room : 0)) : low - room, x = (i: number) => ((i + 0.5) / n) * 100, y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const path = (list: (number | null)[], from = 0, to = n) => list.slice(from, to).map((v, k) => (v === null ? "" : `${k && list[from + k - 1] !== null ? "L" : "M"}${x(from + k)} ${y(v)}`)).join("");
  const line = { fill: "none", vectorEffect: "non-scaling-stroke" as const, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  const tell = (i: number) => `${months[i].label}${now[i] === null ? "" : `: ${text(now[i]!)}`}${aop[i] === null ? "" : `${now[i] === null ? ": " : ", "}AOP ${text(aop[i]!)}`}`, said = (v: number, i: number) => every || i === done - 1 || v === Math.max(...had) || v === Math.min(...had);
  return (
    <div className="flex min-h-[230px] flex-1 flex-col px-3 pb-3 pt-4 sm:px-5">
      {!pick && <p className="sr-only">{label}: {months.map((_, i) => tell(i)).join("; ")}</p>}
      <div className="relative flex-1">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {lo < 0 && hi > 0 && zero && <path d={`M0 ${y(0)}L100 ${y(0)}`} {...line} stroke="var(--text-3)" strokeWidth={1} opacity={0.5} />}
          <path d={path(aop)} {...line} stroke="var(--aop)" strokeWidth={1.75} strokeDasharray="5 5" />
          {done < n && <path d={path(now, Math.max(0, done - 1))} {...line} stroke={tone} strokeWidth={2.5} opacity={0.45} />}
          <path d={path(now, 0, done)} {...line} stroke={tone} strokeWidth={2.5} />
        </svg>
        {now.map((v, i) => v !== null && (
          <span key={i} aria-hidden className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(i)}%`, top: `${y(v)}%` }}>
            <i className="block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: tone, background: i < done ? tone : "rgb(var(--surface-rgb))", opacity: i < done ? 1 : 0.6 }} />
            {said(v, i) && <span className={cn("absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[12.5px] leading-none max-sm:hidden", aop[i] !== null && v < aop[i]! ? "top-[17px]" : "bottom-[17px]", i < done && on(i) ? "font-semibold text-ink" : "text-ink-subtle")}>{brief(v)}</span>}
          </span>
        ))}
        {pick && months.map((m, i) => <button key={m.label} type="button" aria-label={tell(i)} title={tell(i)} onClick={(e) => pick(i, e.shiftKey)} onMouseEnter={() => peek?.(i)} onMouseLeave={() => peek?.(null)} onFocus={() => peek?.(i)} onBlur={() => peek?.(null)} className="absolute inset-y-0 rounded-md hover:bg-navy/[0.05]" style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }} />)}
      </div>
      <div className="mt-3 flex border-t border-[var(--border-2)] pt-2" aria-hidden>{months.map((m, i) => <span key={m.label} className={cn("flex-1 text-center text-[13px]", on(i) ? "text-ink" : "text-ink-subtle")}>{m.label.split(" ")[0]}</span>)}</div>
    </div>
  );
}

const Key = ({ fill, dashed, children }: { fill: string; dashed?: boolean; children: React.ReactNode }) => <span className="flex items-center gap-1.5"><i aria-hidden className="block w-4" style={{ borderTop: `2.5px ${dashed ? "dashed" : "solid"} ${fill}` }} />{children}</span>;
