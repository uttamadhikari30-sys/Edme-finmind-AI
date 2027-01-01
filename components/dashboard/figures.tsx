"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import Choice from "@/components/ui/choice";
import { compactLakhs, formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import type { Cause } from "@/lib/dashboard-decisions";
import { addUp, aopDays, cumulative, ebitda, planEbitda, share, toReachAop, type Span, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

/** What the panel shows: a figure of the chosen months, or the year end. */
type Look = "rev" | "exp" | "ebitda" | "margin" | "year";
type Measure = { name: string; now: (t: Totals) => number; plan: (t: Totals) => number; /** Below the AOP is good. */ lower?: boolean; /** A per cent, compared in points. */ points?: boolean };
const MEASURE: Record<Look, Measure> = {
  rev: { name: "Revenue", now: (t) => t.rev, plan: (t) => t.planRev },
  exp: { name: "Cost", now: (t) => t.exp, plan: (t) => t.planExp, lower: true },
  ebitda: { name: "EBITDA", now: ebitda, plan: planEbitda },
  margin: { name: "EBITDA margin", now: (t) => share(ebitda(t), t.rev), plan: (t) => share(planEbitda(t), t.planRev), points: true },
  year: { name: "Revenue", now: (t) => t.rev, plan: (t) => t.planRev },
};
const LOOKS = Object.keys(MEASURE) as Look[];
/** The name inside a sentence: "revenue", but "EBITDA". */
const inside = (m: Measure) => (m.name.startsWith("EBITDA") ? m.name : m.name.toLowerCase());

/** What the variance of a figure is broken down by. */
type View = "unit" | "product" | "client" | "account" | "effect";
const VIEW: Record<View, string> = { unit: "Vertical", product: "Product", client: "Client", account: "Cost head", effect: "Revenue and cost" };
const VIEWS: Record<Look, View[]> = { rev: ["unit", "product", "client"], exp: ["unit", "account"], ebitda: ["unit", "effect"], margin: ["account"], year: [] };

export type Part = { id: string; name: string } & Totals;
export type Account = { name: string; now: number; plan: number };
/** The year-end what-if: revenue drawn for the open months. It is never saved. */
export type Trial = { changed: Record<number, number>; set: (i: number, v: number) => void; back: (i: number) => void; reach: () => void; reset: () => void; moves: boolean; setMoves: (v: boolean) => void };
type Money = (v: number) => string;
type Mode = "actual" | "running" | "plan";

/** The key figures, each against its AOP. The one that is chosen is shown month by month, with what makes up its
 *  variance beside it. Choosing a month sets the whole page to it; with Shift the period runs up to that month. */
export default function Figures({ months, totals, base, tried, now, at, mode, period, span, pick, reset, parts, accounts, lost, show, end, entered, trial }: {
  months: YearMonth[]; totals: Totals[]; /** With the Latest Estimate in the open months. */ base: Totals[]; /** With the what-if in them. */ tried: Totals[];
  /** The chosen months, added up. */ now: Totals; at: number[]; mode: Mode; period: string; span: Span | null; pick: (i: number, extend?: boolean) => void; /** Back to the year to date. */ reset?: () => void;
  /** The verticals in view. */ parts: Part[]; accounts: Account[]; /** Renewals that did not come through. */ lost: (by: "client" | "product") => Cause[]; show: (unit: string) => void;
  /** The year by the Latest Estimate. */ end: Totals | null; /** Months the Business Heads estimated themselves. */ entered: number; trial: Trial;
}) {
  const cur = useCurrency(), money: Money = (v) => formatCurrencyLakhs(v, cur);
  const [chosen, setLook] = useState<Look>("rev"), [view, setView] = useState<Partial<Record<Look, View>>>({}), [sum, setSum] = useState<"month" | "sum">("month"), [peek, setPeek] = useState<number | null>(null);
  const look = chosen === "year" && !end ? "rev" : chosen, year = look === "year", m = MEASURE[look], added = sum === "sum" && !year;
  const done = months.filter((x) => x.state === "done").length, complete = done === months.length, compared = mode === "actual" && now.planRev > 0;
  const text = (v: number) => (m.points ? `${v.toFixed(1)}%` : money(v)), signed = (v: number) => withSign(v, m.points ? `${Math.abs(v).toFixed(1)} points` : money(Math.abs(v)));

  const source = year ? tried : added ? cumulative(totals) : totals;
  const columns: Column[] = months.map((x, i) => ({
    label: x.label, now: year || i < done || (!added && x.state !== "ahead" && (totals[i].rev !== 0 || totals[i].exp !== 0)) ? m.now(source[i]) : null,
    plan: m.plan(source[i]), soft: i >= done, compared: (year || i < done) && source[i].planRev > 0, on: year || at.includes(i),
  }));
  const tell = (c: Column, i: number) => `${added && i ? `${months[0].label.split(" ")[0]} to ` : ""}${c.label}: ${[
    c.now !== null && `${year && i >= done ? (trial.changed[i] === undefined ? "Latest Estimate" : "what-if") : inside(m)} ${text(c.now)}`,
    c.plan ? `AOP ${text(c.plan)}` : "no AOP", c.compared && c.now !== null && `variance ${signed(c.now - c.plan)}`].filter(Boolean).join(", ")}`;

  const days = look === "rev" && compared ? aopDays(months, at, now.rev, totals.map((t) => t.planRev)) : null;
  const finding = year ? (!complete ? `${entered ? `${entered} monthly ${entered > 1 ? "estimates" : "estimate"} from Business Heads included. ` : ""}Drag a coming month to see the year end move.` : "All months are complete.")
    : !compared ? "Select a month to view it on its own, or hold Shift to select a period."
    : look === "rev" ? (days ? inDays(days) : `${share(now.rev, now.planRev).toFixed(1)}% of the AOP is achieved.`)
    : look === "exp" ? `Cost is at ${share(now.exp, now.planExp).toFixed(1)}% of its AOP, revenue at ${share(now.rev, now.planRev).toFixed(1)}%.`
    : look === "ebitda" ? `Against the AOP, revenue ${moves("EBITDA", now.rev - now.planRev, money)} and cost ${moves("it", now.planExp - now.exp, money)}.`
    : `₹${m.now(now).toFixed(1)} of every ₹100 of revenue is EBITDA, against ₹${m.plan(now).toFixed(1)} in the AOP.`;

  const views = VIEWS[look].filter((v) => v !== "unit" || parts.length > 1), by = views.find((v) => v === view[look]) ?? views[0];
  const split = compared && by ? makeUp(look, by, { parts, accounts, lost, now, period }) : !year && parts.length > 1 && !m.points
    ? { rows: parts.map((p) => ({ id: p.id, name: p.name, v: mode === "plan" ? m.plan(p) : m.now(p) })).filter((r) => Math.abs(r.v) >= 1).sort((a, b) => b.v - a.v), whole: mode === "plan" ? m.plan(now) : m.now(now) } : null;

  return (
    <section aria-label="Key figures" className="fm-glass overflow-hidden rounded-[10px]">
      <div className="grid grid-cols-2 gap-px border-b border-[var(--border-2)] bg-[var(--border-2)] md:grid-cols-6 xl:grid-cols-5">
        {LOOKS.map((l) => <Tab key={l} look={l} on={look === l} choose={() => setLook(l)} t={l === "year" ? end : now} mode={l === "year" ? "actual" : mode} money={money} long={[now.rev, now.exp, now.planRev, end?.rev ?? 0].some((v) => money(v).length > 13)} complete={complete} none={done ? "No AOP for the year to date" : "Available once a month has closed"} />)}
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_404px]">
        <div className="min-w-0 px-4 pb-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-[15rem] flex-1">
              <h2 className={heading}>{year ? `Full-year revenue${complete ? "" : ", Latest Estimate"}` : added ? `Cumulative ${inside(m)}` : `${m.name} by month`}</h2>
              <p className="mt-1 min-h-[20px] text-[13.5px] leading-snug text-ink-muted">{peek !== null && columns[peek] ? tell(columns[peek], peek) : finding}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reset && !year && <button type="button" onClick={reset} className={quiet}>Year to date</button>}
              {!year && <Choice label="Months" value={sum} onChange={(v) => setSum(v)} options={[{ id: "month", label: "Monthly" }, { id: "sum", label: "Cumulative" }]} />}
            </div>
          </div>
          <YearBars columns={columns} lower={m.lower} brief={(v) => (m.points ? Math.abs(v).toFixed(1) : compactLakhs(Math.abs(v), cur))} tell={tell} peek={setPeek}
            chosen={(i) => !year && !!span && i >= span[0] && i <= span[1]} choose={year ? undefined : pick}
            slide={year && !complete ? { least: (i) => Math.min(totals[i].rev, base[i].rev), top: Math.max(1.2 * Math.max(...base.map((t) => Math.max(t.rev, t.planRev))), 1.05 * Math.max(...Object.values(toReachAop(base, done)))), set: trial.set, back: trial.back } : undefined} />
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-muted">
            <Key swatch={<i className="h-2.5 w-2.5 rounded-[2px]" style={{ background: "var(--actual)" }} />}>{m.name === "Revenue" ? "Actual revenue" : m.name}</Key>
            {year && !complete && <Key swatch={<i className="h-2.5 w-2.5 rounded-[2px] border" style={SOFT} />}>Latest Estimate</Key>}
            <Key swatch={<i className="h-[2px] w-4" style={{ background: "var(--aop)" }} />}>AOP</Key>
          </p>
        </div>
        <div className="min-w-0 border-t border-[var(--border-2)] px-4 pb-4 pt-5 sm:px-6 xl:border-l xl:border-t-0">
          {year ? <YearEnd months={months} done={done} base={base} tried={tried} trial={trial} money={money} /> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={heading}>{compared ? "Variance analysis" : mode === "plan" ? "AOP by vertical" : `${m.name} to date by vertical`}</h2>
                {compared && views.length > 1 && <Choice label="Analyse by" value={by!} onChange={(v) => setView({ ...view, [look]: v })} options={views.map((v) => ({ id: v, label: VIEW[v] }))} />}
              </div>
              {split ? <Split {...split} plain={!compared} good={(v) => (look === "exp" && by !== "effect" ? v < 0 : v > 0)} text={compared ? signed : text} show={show} /> : <p className="mt-3 text-[13.5px] text-ink-muted">No variance can be calculated for this period yet.</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** A variance with its sign. What rounds to zero has none. */
const withSign = (v: number, shown: string) => `${/[1-9]/.test(shown) ? (v > 0 ? "+" : "−") : ""}${shown}`;

const heading = "font-serif text-[18px] font-semibold leading-snug text-ink";
const quiet = "rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12px] font-semibold text-navy hover:border-navy";
const SOFT = { background: "color-mix(in srgb, var(--actual) 20%, transparent)", borderColor: "color-mix(in srgb, var(--actual) 55%, transparent)" };
const Key = ({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) => <span className="inline-flex items-center gap-2">{swatch}{children}</span>;

const inDays = ({ days, date }: { days: number; date: string }) => {
  const n = Math.round(Math.abs(days));
  return n ? `${n} day${n > 1 ? "s" : ""} ${days < 0 ? "behind the AOP, which reached" : "ahead of the AOP, which reaches"} this revenue on ${date}.` : "Within a day of the AOP.";
};
const moves = (what: string, v: number, money: Money) => (Math.abs(v) < 1 ? `leaves ${what} unchanged` : `${v > 0 ? "improves" : "reduces"} ${what} by ${money(Math.abs(v))}`);

type Row = { id?: string; name: string; v: number };
/** What the variance of a figure consists of, the largest first. */
function makeUp(look: Look, by: View, { parts, accounts, lost, now, period }: { parts: Part[]; accounts: Account[]; lost: (by: "client" | "product") => Cause[]; now: Totals; period: string }): { rows: Row[]; /** What the rows add up to. */ whole?: number; note?: string } {
  const m = MEASURE[look], whole = m.now(now) - m.plan(now), least = m.points ? 0.05 : 100;
  const order = (rows: Row[]) => rows.filter((r) => Math.abs(r.v) >= least).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const full = (rows: Row[]) => { const rest = whole - rows.reduce((t, r) => t + r.v, 0); return { whole, rows: Math.abs(rest) >= least ? [...rows, { name: "Other", v: rest }] : rows }; };
  if (by === "product" || by === "client") return { rows: order(lost(by).map((c) => ({ name: c.name, v: -(c.lost + c.late) }))), note: `Renewals due in ${period} that were lost, or expired with no result recorded. The AOP is set by vertical, so these are likely causes and do not add up to the variance.` };
  if (by === "effect") return { whole, rows: [{ name: "Revenue", v: now.rev - now.planRev }, { name: "Cost", v: now.planExp - now.exp }] };
  if (by === "account") return full(order(accounts.map((a) => ({ name: a.name, v: m.points ? share(a.plan, now.planRev) - share(a.now, now.rev) : a.now - a.plan }))));
  return full(order(parts.map((p) => ({ id: p.id, name: p.name, v: m.now(p) - m.plan(p) }))));
}

/** One figure and its AOP. Choosing it turns the panel to it. */
function Tab({ look, on, choose, t, mode, money, long, complete, none }: { look: Look; on: boolean; choose: () => void; t: Totals | null; mode: Mode; money: Money; /** Amounts in full rupees: smaller, so that they fit. */ long: boolean; /** No month of the year is open. */ complete: boolean; /** Said when there is no figure. */ none: string }) {
  const m = MEASURE[look], ahead = mode === "plan", p = t ? m.plan(t) : 0, v = !t ? 0 : ahead ? p : m.now(t), gap = v - p, good = m.lower ? gap <= 0 : gap >= 0;
  const text = (x: number) => (m.points ? `${x.toFixed(1)}%` : money(x)), value = t ? text(v) : "—", compared = !!t && mode === "actual" && t.planRev > 0;
  const apart = m.points ? `${Math.abs(gap).toFixed(1)} points` : money(Math.abs(gap)), level = !/[1-9]/.test(apart);
  const name = look === "year" ? (complete ? "Full-year revenue" : <>Estimated full<span className="xl:max-2xl:hidden">-year revenue</span><span className="hidden xl:max-2xl:inline"> year</span></>) : ahead ? `AOP ${inside(m)}` : look === "rev" ? "Actual revenue" : m.name;
  return (
    <button type="button" aria-pressed={on} disabled={!t} onClick={choose}
      className={cn("relative flex min-w-0 flex-col items-start px-4 pb-4 pt-4 text-left focus-visible:![outline-offset:-3px] sm:px-5 max-md:last:col-span-2 md:max-xl:col-span-2 md:max-xl:[&:nth-child(n+4)]:col-span-3", on ? "bg-card" : "bg-card-alt enabled:hover:bg-card")}>
      {on && <i aria-hidden className="absolute inset-x-0 top-0 h-[2px]" style={{ background: "var(--actual)" }} />}
      {on && <i aria-hidden className="absolute inset-x-0 -bottom-px hidden h-px bg-card xl:block" />}
      <span className="text-[13px] font-medium text-ink-muted">{name}</span>
      <span className={cn("mt-1.5 whitespace-nowrap font-mono font-semibold leading-none text-ink", long ? "text-[17px] sm:text-[22px] xl:text-[16px] 2xl:text-[20px]" : "text-[22px] sm:text-[26px] xl:text-[24px] 2xl:text-[29px]")}>{value}</span>
      <span className={cn("mt-2 flex min-h-[19px] items-center gap-1 whitespace-nowrap text-[13px] font-medium", compared && !level ? (good ? "text-edgreen" : "text-edred") : compared ? "text-ink-muted" : "text-ink-subtle")}>
        {compared && level ? "In line with AOP" : compared ? <>{gap >= 0 ? <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden />}{apart} {gap >= 0 ? "above" : "below"}<span className={cn(long && "max-sm:hidden xl:max-2xl:hidden")}>AOP</span></>
          : !t ? none : ahead ? "Not commenced" : mode === "running" ? "Month not complete" : "No AOP for this period"}
      </span>
      {compared && <>
        <Reached part={p > 0 ? share(v, p) : 0} className="mt-3 w-full" />
        <span className="mt-2 flex w-full justify-between gap-2 whitespace-nowrap text-[12.5px] text-ink-subtle"><span>AOP {text(p)}</span>{p > 0 && v >= 0 && !m.points && <span className="font-mono">{share(v, p).toFixed(1)}%</span>}</span>
      </>}
    </button>
  );
}

/** How much of the AOP is reached. The upright line is the AOP, in the same place on every bar. */
export function Reached({ part, className }: { /** Per cent of the AOP. */ part: number; className?: string }) {
  return (
    <span aria-hidden className={cn("relative block h-1 rounded-full bg-[var(--border-2)]", className)}>
      <i className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(125, part)) / 1.25}%`, background: "var(--actual)" }} />
      <i className="absolute -inset-y-[3px] left-[80%] w-[2px]" style={{ background: "var(--aop)", boxShadow: "0 0 0 1px rgb(var(--surface-rgb))" }} />
    </span>
  );
}

type Column = { label: string; /** null: nothing yet. */ now: number | null; plan: number; /** Not complete, or an estimate. */ soft: boolean; compared: boolean; /** Part of the figures above. */ on: boolean };
const UPPER = 66, LOWER = "clamp(130px, calc(100vh - 590px), 190px)"; // the heights of the two parts; the lower one fits the window

/** The year in twelve columns. Above, how far each month is from its AOP; below, its amount. The line is the AOP in both. */
function YearBars({ columns, lower, brief, tell, peek, chosen, choose, slide }: {
  columns: Column[]; lower?: boolean; /** An amount without its currency, unit or sign. */ brief: (v: number) => string; tell: (c: Column, i: number) => string; peek: (i: number | null) => void;
  chosen: (i: number) => boolean; choose?: (i: number, extend?: boolean) => void; /** Open months can be drawn to another amount. */ slide?: { least: (i: number) => number; top: number; set: (i: number, v: number) => void; back: (i: number) => void };
}) {
  const gaps = columns.map((c) => (c.compared && c.now !== null ? c.now - c.plan : null)), above = Math.max(0, ...gaps.map((g) => g ?? 0)), below = Math.max(0, ...gaps.map((g) => -(g ?? 0)));
  const head = above ? 18 : 4, k = (UPPER - head - (below ? 18 : 4)) / (above + below || 1), line = head + above * k;
  const all = columns.flatMap((c) => [c.now ?? 0, c.plan]), high = Math.max(0, slide?.top ?? 0, ...all), low = Math.max(0, ...all.map((v) => -v)), whole = high + low || 1, size = (v: number) => (Math.abs(v) / whole) * 100, y = (v: number) => size(high - v);
  const narrow = columns.every((c) => brief(c.now ?? c.plan).length <= 8), some = gaps.some((g) => g !== null);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(high || 1)) - 2);
  const grip = useRef<{ y: number; v: number; moved: boolean } | null>(null);
  const number = "absolute inset-x-0 hidden whitespace-nowrap text-center font-mono text-[12px] leading-none sm:block", grow = "transition-[top,height] duration-300 motion-reduce:transition-none";
  return (
    <>
    {some && <p className="mt-2 text-[12.5px] text-ink-subtle">Variance to AOP</p>}
    <div className={cn("flex", !some && "mt-4")} onMouseLeave={() => peek(null)}>
      {columns.map((c, i) => {
        const g = gaps[i], fine = g !== null && (lower ? g <= 0 : g >= 0), v = c.now ?? 0, top = y(Math.max(v, 0)), tip = c.now !== null && top - y(c.plan) > 14 ? top : Math.min(top, y(Math.max(c.plan, 0))), open = !!slide && c.soft, faint = c.on ? 1 : 0.32;
        const tidy = (x: number) => Math.max(slide!.least(i), Math.min(slide!.top, Math.round(x / step) * step));
        // It moves by the distance dragged, so a click alone changes nothing.
        const draw = (e: React.PointerEvent<HTMLElement>) => {
          const from = grip.current, up = from ? from.y - e.clientY : 0;
          if (!from || !e.currentTarget.hasPointerCapture(e.pointerId) || !(from.moved ||= Math.abs(up) > 2)) return;
          slide!.set(i, tidy(from.v + (up / e.currentTarget.querySelector("[data-plot]")!.getBoundingClientRect().height) * whole));
        };
        const body = (
          <>
            {some && <span className="relative block" style={{ height: UPPER }}>
              {g !== null && <i className={cn("absolute left-1/2 w-[46%] max-w-[34px] -translate-x-1/2", grow, g >= 0 ? "rounded-t-[2px]" : "rounded-b-[2px]")} style={{ top: g >= 0 ? line - g * k : line, height: Math.max(1.5, Math.abs(g) * k), background: fine ? "var(--green)" : "var(--red)", opacity: c.soft ? 0.55 : faint }} />}
              <i className={cn("absolute inset-x-0 h-[1.5px]", grow)} style={{ top: line - 0.75, background: "var(--aop)" }} />
              {g !== null && narrow && <span className={cn(number, grow, "text-ink-muted")} style={g >= 0 ? { top: line - g * k - 15 } : { top: line - g * k + 5 }}>{withSign(g, brief(g))}</span>}
            </span>}
            <span className="relative mt-3 block" style={{ height: LOWER }}><span data-plot className={cn("absolute inset-x-0 top-5", low ? "bottom-5" : "bottom-0")}>
              {c.now !== null && <i className={cn("absolute left-1/2 w-[58%] max-w-[46px] -translate-x-1/2", !open && grow, v >= 0 ? "rounded-t-[3px]" : "rounded-b-[3px]", c.soft && "border")} style={{ top: `${top}%`, height: `max(1px, ${size(v)}%)`, ...(c.soft ? SOFT : { background: "var(--actual)", opacity: faint }) }} />}
              {c.now === null && c.plan > 0 && <i className={cn("absolute left-1/2 w-[58%] max-w-[46px] -translate-x-1/2", chosen(i) ? "bg-navy/20" : "bg-navy/[0.07]")} style={{ top: `${y(c.plan)}%`, height: `${size(c.plan)}%` }} />}
              <i className="absolute inset-x-0 h-px bg-[var(--border)]" style={{ top: `${y(0)}%` }} />
              {c.plan !== 0 && <i className={cn("absolute left-1/2 h-[2px] w-[80%] max-w-[62px] -translate-x-1/2", grow)} style={{ top: `calc(${y(c.plan)}% - 1px)`, background: "var(--aop)", boxShadow: "0 0 0 1px rgb(var(--surface-rgb))" }} />}
              {open && <i className="absolute left-1/2 h-[9px] w-7 -translate-x-1/2 rounded-full border-2 bg-card" style={{ top: `calc(${y(v)}% - 4.5px)`, borderColor: "var(--actual)" }} />}
              {narrow && (c.now !== null || c.plan !== 0) && <span className={cn(number, !open && grow, c.on && (c.now !== null || chosen(i)) ? "font-semibold text-ink" : "text-ink-subtle")} style={{ top: v < 0 ? `calc(${y(v)}% + 6px)` : `calc(${tip}% - ${open ? 20 : 16}px)` }}>{v < 0 ? withSign(v, brief(v)) : brief(c.now ?? c.plan)}</span>}
            </span></span>
            <span className={cn("mt-2 block text-center text-[12.5px] leading-none", chosen(i) ? "font-semibold text-ink" : "text-ink-muted")}>{c.label.split(" ")[0]}</span>
            <i className={cn("mx-auto mt-1.5 block h-[2px] w-5 rounded-full", !chosen(i) && "opacity-0")} style={{ background: "var(--actual)" }} />
          </>
        );
        const shell = cn("block min-w-0 flex-1 rounded-md pb-1", choose && "hover:bg-navy/[0.05]");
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
        ) : <div key={c.label} className={shell} onMouseEnter={() => peek(i)}><span className="sr-only">{tell(c, i)}</span><span aria-hidden>{body}</span></div>;
      })}
    </div>
    </>
  );
}

/** The parts of an amount, the largest first, and their sum. A vertical sets the page to it. */
function Split({ rows, whole, note, plain, good, text, show }: { rows: Row[]; whole?: number; note?: string; /** Amounts, not variances. */ plain: boolean; good: (v: number) => boolean; text: (v: number) => string; show: (unit: string) => void }) {
  const shown = rows.slice(0, rows.length > 9 ? 8 : 9), rest = rows.slice(shown.length), list = rest.length ? [...shown, { name: `${rest.length} others`, v: rest.reduce((t, r) => t + r.v, 0) }] : shown;
  const high = Math.max(0, ...list.map((r) => r.v)), low = Math.max(0, ...list.map((r) => -r.v)), all = high + low || 1, zero = (low / all) * 100;
  if (!rows.length) return <p className="mt-3 text-[13.5px] text-ink-muted">{note ? "No renewal of this period was lost or left open." : "In line with the AOP."}</p>;
  return (
    <>
      <table className="mt-2 w-full text-[13.5px]">
        <tbody>
          {list.map((r, i) => {
            const w = (Math.abs(r.v) / all) * 100;
            return (
              <tr key={r.id ?? r.name + i} className={cn(r.id && "hover:bg-navy/[0.05]")}>
                <td className="w-full max-w-0 truncate py-0 pr-3 text-ink">{r.id ? <button type="button" onClick={() => show(r.id!)} title={`Show ${r.name} only`} className="block w-full truncate py-[6px] text-left hover:underline">{r.name}</button> : <span className="block truncate py-[6px]" title={r.name}>{r.name}</span>}</td>
                <td className="p-0" aria-hidden><span className="relative block h-8 w-[104px]">
                  <i className="absolute top-1/2 h-[9px] -translate-y-1/2 rounded-[2px]" style={{ left: `${r.v >= 0 ? zero : zero - w}%`, width: `max(2px, ${w}%)`, background: plain ? "var(--actual)" : good(r.v) ? "var(--green)" : "var(--red)" }} />
                  {!plain && <i className="absolute -inset-y-px w-[1.5px]" style={{ left: `calc(${zero}% - 0.75px)`, background: note ? "var(--border)" : "var(--aop)" }} />}
                </span></td>
                <td className="whitespace-nowrap py-0 pl-3 text-right font-mono text-ink">{text(r.v)}</td>
              </tr>
            );
          })}
        </tbody>
        {whole !== undefined && <tfoot><tr className="border-t border-[var(--border)] font-semibold text-ink"><td className="py-2.5" colSpan={2}>{plain ? "Total" : "Total variance to AOP"}</td><td className="whitespace-nowrap py-2.5 pl-3 text-right font-mono">{text(whole)}</td></tr></tfoot>}
      </table>
      {note && <p className="mt-3 text-[12.5px] leading-relaxed text-ink-subtle">{note}</p>}
    </>
  );
}

/** The coming months, what they would have to bring, and the year end that follows. */
function YearEnd({ months, done, base, tried, trial, money }: { months: YearMonth[]; done: number; base: Totals[]; tried: Totals[]; trial: Trial; money: Money }) {
  const a = addUp(tried), b = addUp(base), any = Object.keys(trial.changed).length > 0, more = (v: number) => withSign(v, money(Math.abs(v)));
  const cell = "whitespace-nowrap py-[7px] pl-4 text-right font-mono", complete = done === months.length;
  return (
    <>
      <h2 className={heading}>{complete ? "Year end" : "Year-end what-if"}</h2>
      <table className="mt-2 w-full text-[13.5px] text-ink">
        <thead><tr className="text-[12.5px] text-ink-subtle"><th className="py-1.5 text-left font-medium">Revenue</th><th className="py-1.5 pl-4 text-right font-medium">{complete ? "Actual" : any ? "What-if" : "Estimate"}</th><th className="py-1.5 pl-4 text-right font-medium">AOP</th></tr></thead>
        <tbody>
          {tried.slice(done).map((t, j) => <tr key={months[done + j].label}><td className="py-[7px]">{months[done + j].label}</td><td className={cn(cell, trial.changed[done + j] !== undefined && "font-semibold")}>{money(t.rev)}</td><td className={cn(cell, "text-ink-muted")}>{money(t.planRev)}</td></tr>)}
          <tr className="border-t border-[var(--border)] font-semibold"><td className="py-[7px]">Full year</td><td className={cell}>{money(a.rev)}</td><td className={cn(cell, "text-ink-muted")}>{money(a.planRev)}</td></tr>
          <tr><td className="py-[7px]">EBITDA, full year</td><td className={cell}>{money(ebitda(a))}</td><td className={cn(cell, "text-ink-muted")}>{money(planEbitda(a))}</td></tr>
        </tbody>
      </table>
      {!complete && <>
        <p className="mt-2 min-h-[20px] text-[13px] text-ink-muted" aria-live="polite">{any && <>Against the Latest Estimate: revenue <b className="whitespace-nowrap font-semibold text-ink">{more(a.rev - b.rev)}</b>, EBITDA <b className="whitespace-nowrap font-semibold text-ink">{more(ebitda(a) - ebitda(b))}</b>.</>}</p>
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-[13px] text-ink-muted"><input type="checkbox" checked={trial.moves} onChange={(e) => trial.setMoves(e.target.checked)} className="mt-px h-4 w-4 accent-[var(--navy-3)]" />Cost moves with revenue, at the expected cost ratio</label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={trial.reach} className={quiet}>Revenue needed for the AOP</button>
          {any && <button type="button" onClick={trial.reset} className={quiet}>Reset</button>}
          <span className="text-[12.5px] text-ink-subtle">Nothing is saved.</span>
        </div>
      </>}
    </>
  );
}
