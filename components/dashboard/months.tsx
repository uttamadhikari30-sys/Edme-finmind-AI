"use client";

import { useRef, useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { compactLakhs, formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { cumulative, share, toReachAop, type Span, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { inside, MEASURE, percent, quiet, toneOf, withSign, type Look, type Mode } from "@/components/dashboard/measure";
import { cn } from "@/lib/utils";

/** The year-end what-if: revenue drawn for the open months. It is never saved. */
export type Trial = { changed: Record<number, number>; set: (i: number, v: number) => void; back: (i: number) => void; reach: () => void; reset: () => void; moves: boolean; setMoves: (v: boolean) => void };

/** The chosen figure month by month; the line is the AOP, and light columns are the Latest Estimate. Choosing a month sets
 *  the whole page to it, and with Shift the period runs up to it. In the year-end what-if the light columns can be drawn. */
export default function Months({ look, months, totals, base, tried, now, at, mode, span, pick, reset, end, entered, trial, estimate }: {
  look: Look; months: YearMonth[]; totals: Totals[]; /** With the Latest Estimate in the open months. */ base: Totals[]; /** With the what-if in them. */ tried: Totals[];
  /** The chosen months, added up. */ now: Totals; at: number[]; mode: Mode; span: Span | null; pick: (i: number, extend?: boolean) => void; /** Back to the year to date. */ reset?: () => void;
  /** The year by the Latest Estimate. */ end: Totals | null; /** Months the Business Heads estimated themselves. */ entered: number; trial: Trial; /** Opens the year-end what-if. */ estimate?: () => void;
}) {
  const cur = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, cur);
  const [sum, setSum] = useState<"month" | "sum">("month"), [peek, setPeek] = useState<number | null>(null);
  const year = look === "year", m = MEASURE[look], added = sum === "sum" && !year, done = months.filter((x) => x.state === "done").length, complete = done === months.length, compared = mode === "actual" && now.planRev > 0;
  const text = (v: number) => (m.points ? percent(v) : money(v)), brief = (v: number) => (m.points ? Math.abs(v).toFixed(1) : compactLakhs(Math.abs(v), cur));

  const live = year ? tried : end ? base : totals, source = added ? cumulative(live) : live;
  const columns: Column[] = months.map((x, i) => ({
    label: x.label, now: i < done || end || (!added && x.state !== "ahead" && (totals[i].rev !== 0 || totals[i].exp !== 0)) ? m.now(source[i]) : null,
    plan: m.plan(source[i]), soft: i >= done, compared: (i < done || !!end) && source[i].planRev > 0, on: year || at.includes(i),
  }));
  const tell = (c: Column, i: number) => `${added && i ? `${months[0].label.split(" ")[0]} to ` : ""}${c.label}: ${[
    c.now !== null && `${i < done ? inside(m) : !end ? `${inside(m)} so far` : year && trial.changed[i] !== undefined ? "what-if" : added ? `${inside(m)} with the Latest Estimate` : "Latest Estimate"} ${text(c.now)}`,
    c.plan ? `AOP ${text(c.plan)}` : "no AOP", c.compared && c.now !== null && `variance ${withSign(c.now - c.plan, m.points ? `${Math.abs(c.now - c.plan).toFixed(1)} points` : money(Math.abs(c.now - c.plan)))}`].filter(Boolean).join(", ")}`;

  const gaps = at.map((i) => ({ label: months[i].label, v: totals[i].rev - totals[i].planRev })), worst = gaps.reduce((a, b) => (b.v < a.v ? b : a), gaps[0]);
  const moves = (what: string, v: number) => (Math.abs(v) < 1 ? `leaves ${what} unchanged` : `${v > 0 ? "improves" : "reduces"} ${what} by ${money(Math.abs(v))}`);
  const finding = year ? (complete ? "All months are complete." : `${entered ? `${entered} monthly ${entered > 1 ? "estimates" : "estimate"} from Business Heads included. ` : ""}Drag a light column to see the year end move.`)
    : !compared ? "Select a month to view it on its own, or hold Shift to select a period."
    : look === "rev" ? (gaps.length < 2 ? `${share(now.rev, now.planRev).toFixed(1)}% of the AOP is achieved.` : worst.v >= 0 ? "Every month achieved its AOP." : `${gaps.filter((g) => g.v >= 0).length} of ${gaps.length} months achieved the AOP. ${worst.label} has the largest shortfall, ${money(-worst.v)}.`)
    : look === "exp" ? `Cost is at ${share(now.exp, now.planExp).toFixed(1)}% of its AOP, revenue at ${share(now.rev, now.planRev).toFixed(1)}%.`
    : look === "ebitda" ? `Against the AOP, revenue ${moves("EBITDA", now.rev - now.planRev)} and cost ${moves("it", now.planExp - now.exp)}.`
    : `₹${m.now(now).toFixed(1)} of every ₹100 of revenue is EBITDA, against ₹${m.plan(now).toFixed(1)} in the AOP.`;

  return (
    <Card className="flex h-full flex-col" style={look === "rev" ? undefined : ({ "--actual": m.fill ?? m.tone } as React.CSSProperties)}>
      <CardHeader title={year ? `Full-year revenue${complete ? "" : ", Latest Estimate"}` : added ? `Cumulative ${inside(m)}` : `${m.name} by month`} right={<>
        <span className="text-[12.5px] text-ink-subtle">{m.points ? "Per cent" : unitOf(cur)} · line: AOP{end && !complete ? " · light: estimate" : ""}</span>
        {estimate && !year && <button type="button" onClick={estimate} className={quiet}>What-if</button>}
        {reset && !year && <button type="button" onClick={reset} className={quiet}>Year to date</button>}
        {!year && <Choice<"month" | "sum"> label="Months" value={sum} onChange={setSum} options={[{ id: "month", label: "Monthly" }, { id: "sum", label: "Cumulative" }]} />}
      </>} />
      <p className="min-h-[30px] px-5 pt-2.5 text-[13.5px] leading-snug text-ink-muted">{peek !== null && columns[peek] ? tell(columns[peek], peek) : finding}</p>
      <Bars columns={columns} brief={brief} tell={tell} peek={setPeek} tone={(g) => toneOf(m, g, brief(g))}
        chosen={(i) => !year && !!span && i >= span[0] && i <= span[1]} choose={year ? undefined : pick}
        slide={year && !complete ? { least: (i) => Math.min(totals[i].rev, base[i].rev), top: Math.max(1.2 * Math.max(...base.map((t) => Math.max(t.rev, t.planRev))), 1.05 * Math.max(...Object.values(toReachAop(base, done)))), set: trial.set, back: trial.back } : undefined} />
    </Card>
  );
}

const SOFT = { background: "color-mix(in srgb, var(--actual) 24%, rgb(var(--surface-rgb)))" };
export type Column = { label: string; /** null: nothing yet. */ now: number | null; plan: number; /** Not complete, or an estimate. */ soft: boolean; compared: boolean; /** Part of the figures above. */ on: boolean };

/** The year in twelve columns, with the amount above each and its variance to the AOP below. */
export function Bars({ columns, brief, tone, tell, peek, chosen, choose, slide }: {
  columns: Column[]; /** An amount without its currency, unit or sign. */ brief: (v: number) => string; tone: (gap: number) => string; tell: (c: Column, i: number) => string; peek: (i: number | null) => void;
  chosen: (i: number) => boolean; choose?: (i: number, extend?: boolean) => void; /** Open months can be drawn to another amount. */ slide?: { least: (i: number) => number; top: number; set: (i: number, v: number) => void; back: (i: number) => void };
}) {
  const all = columns.flatMap((c) => [c.now ?? 0, c.plan]), high = Math.max(0, slide?.top ?? 0, ...all), low = Math.max(0, ...all.map((v) => -v)), whole = high + low || 1, size = (v: number) => (Math.abs(v) / whole) * 100, y = (v: number) => size(high - v);
  const narrow = columns.every((c) => brief(c.now ?? c.plan).length <= 8), step = 10 ** Math.max(0, Math.floor(Math.log10(high || 1)) - 2);
  const grip = useRef<{ y: number; v: number; moved: boolean } | null>(null), grow = "transition-[top,height] duration-300 motion-reduce:transition-none";
  return (
    <div className="flex min-h-[270px] flex-1 px-2 pb-3 pt-1 sm:px-4" onMouseLeave={() => peek(null)}>
      {columns.map((c, i) => {
        const v = c.now ?? 0, top = y(Math.max(v, 0)), tip = c.now !== null && top - y(c.plan) > 12 ? top : Math.min(top, y(Math.max(c.plan, 0))), open = !!slide && c.soft, gap = c.compared && c.now !== null ? c.now - c.plan : null;
        const tidy = (x: number) => Math.max(slide!.least(i), Math.min(slide!.top, Math.round(x / step) * step));
        // It moves by the distance dragged, so a click alone changes nothing.
        const draw = (e: React.PointerEvent<HTMLElement>) => {
          const from = grip.current, up = from ? from.y - e.clientY : 0;
          if (!from || !e.currentTarget.hasPointerCapture(e.pointerId) || !(from.moved ||= Math.abs(up) > 2)) return;
          slide!.set(i, tidy(from.v + (up / e.currentTarget.querySelector("[data-plot]")!.getBoundingClientRect().height) * whole));
        };
        const body = (
          <>
            <span className="relative block flex-1"><span data-plot className={cn("absolute inset-x-0 top-5", low ? "bottom-5" : "bottom-0")}>
              {c.now !== null && <i className={cn("absolute left-1/2 w-[54%] max-w-[38px] -translate-x-1/2", !open && grow, v >= 0 ? "rounded-t-[2px]" : "rounded-b-[2px]")} style={{ top: `${top}%`, height: `max(1px, ${size(v)}%)`, ...(c.soft ? SOFT : { background: "var(--actual)", opacity: c.on ? 1 : 0.32 }) }} />}
              {c.now === null && c.plan > 0 && <i className={cn("absolute left-1/2 w-[54%] max-w-[38px] -translate-x-1/2", chosen(i) ? "bg-navy/20" : "bg-navy/[0.07]")} style={{ top: `${y(c.plan)}%`, height: `${size(c.plan)}%` }} />}
              <i className="absolute inset-x-0 h-px bg-[var(--text-3)] opacity-40" style={{ top: `${y(0)}%` }} />
              {c.plan !== 0 && <i className={cn("absolute left-1/2 h-[2px] w-[78%] max-w-[54px] -translate-x-1/2", grow)} style={{ top: `calc(${y(c.plan)}% - 1px)`, background: "var(--aop)", boxShadow: "0 0 0 1px rgb(var(--surface-rgb))" }} />}
              {open && <i className="absolute left-1/2 h-[9px] w-7 -translate-x-1/2 rounded-full border-2 bg-card" style={{ top: `calc(${y(v)}% - 4.5px)`, borderColor: "var(--actual)" }} />}
              {narrow && (c.now !== null || c.plan !== 0) && <span className={cn("absolute inset-x-0 hidden whitespace-nowrap text-center font-mono text-[13px] leading-none sm:block", !open && grow, c.on && !c.soft ? "font-semibold text-ink" : "text-ink-subtle")} style={{ top: v < 0 ? `calc(${y(v)}% + 6px)` : `calc(${tip}% - ${open ? 20 : 17}px)` }}>{v < 0 ? withSign(v, brief(v)) : brief(c.now ?? c.plan)}</span>}
            </span></span>
            <span className={cn("mt-2 block text-center text-[13px] leading-none", chosen(i) ? "font-semibold text-navy underline decoration-2 underline-offset-4" : "text-ink-muted")}>{c.label.split(" ")[0]}</span>
            <span className={cn("mt-2 hidden h-[13px] whitespace-nowrap text-center font-mono text-[12.5px] leading-none sm:block", gap === null || c.soft ? "text-ink-subtle" : tone(gap), !c.on && !c.soft && "opacity-50")}>{gap !== null && narrow && withSign(gap, brief(gap))}</span>
          </>
        );
        const shell = cn("flex min-w-0 flex-1 flex-col rounded-md pb-0.5", choose && "hover:bg-navy/[0.05]");
        return open ? (
          <div key={c.label} className={cn(shell, "cursor-ns-resize select-none")} style={{ touchAction: "none" }} role="slider" tabIndex={0} aria-label={`Revenue in ${c.label}`} aria-orientation="vertical"
            aria-valuemin={Math.round(slide!.least(i))} aria-valuemax={Math.round(slide!.top)} aria-valuenow={Math.round(v)} aria-valuetext={tell(c, i)} onMouseEnter={() => peek(i)} onFocus={() => peek(i)} onBlur={() => peek(null)}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); grip.current = { y: e.clientY, v, moved: false }; }} onPointerMove={draw}
            onKeyDown={(e) => {
              const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
              if (by) { e.preventDefault(); slide!.set(i, tidy(v + by * step)); } else if (e.key === "Home") { e.preventDefault(); slide!.back(i); }
            }}>{body}</div>
        ) : choose ? (
          <button key={c.label} type="button" className={shell} aria-pressed={chosen(i)} aria-label={tell(c, i)} onClick={(e) => choose(i, e.shiftKey)} onMouseEnter={() => peek(i)} onFocus={() => peek(i)} onBlur={() => peek(null)}>{body}</button>
        ) : <div key={c.label} className={shell} onMouseEnter={() => peek(i)}><span className="sr-only">{tell(c, i)}</span>{body}</div>;
      })}
    </div>
  );
}
