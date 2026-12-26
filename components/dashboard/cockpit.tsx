"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, X } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import YearDial from "@/components/dashboard/year-dial";
import PeriodPicker from "@/components/dashboard/period-picker";
import StatesMap from "@/components/dashboard/states-map";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { addUp, byMonth, inPeriod, ebitda, outlook, mixOf, planEbitda, share, type Book, type Span, type Totals, type Year } from "@/lib/dashboard-year";
import { axisTick, gridStroke, tooltipStyle } from "@/lib/ui/chart-theme";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** The dashboard. The period list and the dial pick the months, the other lists pick the part of the business,
 *  and every figure on the page follows. Nothing is fetched again. */
export default function Cockpit({ year, book, verticals, companies, locked, person, org, tasks, open = "", sampleBook }: {
  year: Year; book: Book; verticals: FilterVertical[]; companies: FilterCompany[]; locked: boolean; person: string; org: string; tasks: Task[]; /** A vertical to start on, from a link. */ open?: string;
  /** The policy list is still the sample one. */ sampleBook?: boolean;
}) {
  const cur = useCurrency();
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const [unit, setUnit] = useState(locked ? verticals[0]?.id ?? "" : verticals.some((v) => v.id === open) ? open : "");
  const [company, setCompany] = useState("");
  const done = year.months.filter((m) => m.state === "done").length;
  // Before the first month has ended there is no year to date: open on the month itself.
  const start: Span | null = done ? null : [0, 0];
  const [span, setSpan] = useState<Span | null>(start);
  // One month; the same month again goes back; with Shift the period runs up to it.
  const pick = (i: number, extend?: boolean) => setSpan(extend && span ? [Math.min(span[0], i), Math.max(span[1], i)] : span && span[0] === i && span[1] === i ? start : [i, i]);
  const [look, setLook] = useState<Look | null>(null);
  const monthTable = useRef<HTMLDivElement>(null);

  const names = useMemo(() => new Map(verticals.map((v) => [v.id, v.name])), [verticals]);
  const inScope = (id: string | null) => (unit ? id === unit : company ? verticals.some((v) => v.id === id && v.company_id === company) : true);
  const units = year.units.filter((u) => inScope(u.id));
  const months = byMonth(units, year.months.length);
  const { at, mode, label: period, waiting } = inPeriod(year.months, span);
  const now = addUp(at.map((i) => months[i])), ahead = mode === "plan", running = mode === "running";
  const scope = unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "" : org.split(" ")[0];
  const chosen = unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.name ?? "" : "";
  const empty = !!company && !units.some((u) => addUp(byMonth([u], months.length)).planRev || u.rev.some(Boolean) || u.exp.some(Boolean));
  const end = outlook(months, done);
  // Before the months commence there is no revenue to split, so the mix is that of the last year.
  const mix = ahead ? book.filter((b) => inScope(b.unit)) : mixOf(book, units, at), mixTime = ahead ? "last 12 months" : period;
  const sample = { rev: at.some((i) => year.sample.rev[i]), exp: at.some((i) => year.sample.exp[i]) };
  const compared = mode === "actual" && now.planRev > 0, open3 = (l: Look) => (compared ? { open: look === l, onOpen: () => setLook(look === l ? null : l) } : {});

  if (!year.months.length) return <Card><CardBody className="py-14 text-center text-[14px] text-ink-muted">The fiscal periods for this year have not been set up.</CardBody></Card>;

  const spend = new Map<string, number>();
  for (const c of year.costs) if (inScope(c.unit)) spend.set(c.name, (spend.get(c.name) ?? 0) + at.reduce((t, i) => t + c.v[i], 0));

  // One line per vertical for the chosen months.
  const ladder = year.units
    .filter((u) => u.id && (!company || verticals.some((v) => v.id === u.id && v.company_id === company)))
    .map((u) => ({ id: u.id!, name: names.get(u.id!) ?? "Closed vertical", ...addUp(at.map((i) => byMonth([u], year.months.length)[i])) }))
    .filter((r) => r.rev || r.planRev)
    .sort((a, b) => pace(b) - pace(a));
  const ranked = ladder.filter((r) => r.planRev > 0), five = Math.min(5, Math.ceil(ranked.length / 2));
  // What each vertical still has to earn a month to finish the full-year AOP.
  const still = (id: string) => { const all = byMonth(year.units.filter((u) => u.id === id), months.length); return Math.max(0, addUp(all).planRev - addUp(all.slice(0, done)).rev) / Math.max(1, months.length - done); };

  const notes: { text: string; href?: string; detail?: string; urgent?: boolean }[] = tasks.map((t) => ({ text: t.title, detail: t.detail, href: t.href, urgent: t.urgent }));
  if (!ahead && !running && now.planRev > 0) {
    const costPace = share(now.exp, now.planExp), revPace = share(now.rev, now.planRev);
    if (now.planExp > 0 && costPace > revPace) notes.push({ text: "Cost is growing faster than revenue", detail: `Cost at ${costPace.toFixed(0)}% of its AOP, revenue at ${revPace.toFixed(0)}%`, href: "/cost-bridge" });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} consolidatedLabel="All verticals" compact />}
        <PeriodPicker fy={year.fy} months={year.months} span={span} onChange={setSpan} />
        <div className="flex-1" />
        {!empty && <ExportButtons reportName={`Dashboard ${scope} ${year.fy}`} containerRef={monthTable} />}
      </div>

      {empty ? <Card><CardBody className="py-14 text-center"><p className="font-serif text-[22px] font-semibold text-ink">{chosen}</p><p className="mt-2 text-[14px] text-ink-muted">No revenue, cost or AOP has been entered for this company in {year.fy}.</p></CardBody></Card> : <>
      <section className="fm-engraved overflow-hidden rounded-[14px] text-white" style={{ background: "var(--hero-grad)", ["--engrave" as string]: "rgb(255 255 255 / 0.06)" }}>
        <div className="grid items-center gap-x-6 gap-y-2 p-4 sm:p-7 lg:grid-cols-12">
          <div className="lg:order-2 lg:col-span-5">
            <YearDial months={year.months} totals={months} span={span} onChoose={pick} title={span ? period : "Year to date"} sum={now} mode={mode} />
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12.5px] text-white/80">
              <Key swatch={<i className="h-3 w-2.5 rounded-sm" style={{ background: "var(--cost-deep)" }} />}>Cost</Key>
              <Key swatch={<i className="h-3 w-2.5 rounded-sm" style={{ background: "var(--earn)" }} />}>EBITDA</Key>
              <Key swatch={<i className="h-[3px] w-4 rounded" style={{ background: "var(--target)" }} />}>AOP revenue</Key>
              <Key swatch={<i className="flex h-3 w-5 gap-px overflow-hidden rounded-sm"><i className="flex-1" style={{ background: "var(--cost-deep)" }} /><i className="w-1.5" style={{ background: "var(--earn)" }} /></i>}>Actual revenue (full bar)</Key>
              {span && done > 0 && <button onClick={() => setSpan(null)} className="rounded-md border border-white/35 px-2.5 py-1 font-semibold text-white hover:bg-white/10">Reset to year to date</button>}
            </div>
          </div>
          <div className="lg:order-1 lg:col-span-7">
            <Hello person={person} chosen={locked ? "" : chosen} note={ahead ? "" : sample.rev ? "Sample data" : sample.exp ? "Sample cost data" : ""} />
            <h1 className="mt-4 max-w-[46ch] font-serif text-[20px] font-semibold leading-[1.25] sm:text-[24px]" style={{ textWrap: "balance" } as React.CSSProperties}>
              {ahead ? <>{scope} has AOP revenue of <span className="whitespace-nowrap">{money(now.planRev)}</span> for {period}</> : <>{scope} delivered revenue of <span className="whitespace-nowrap">{money(now.rev)}</span>{compared && <> against AOP revenue of <span className="whitespace-nowrap">{money(now.planRev)}</span></>}, with {ebitda(now) < 0 ? "an EBITDA loss" : "EBITDA"} of <span className="whitespace-nowrap" style={{ color: ebitda(now) < 0 ? "#ffab9c" : "var(--earn)" }}>{money(Math.abs(ebitda(now)))}</span></>}
            </h1>
            <p className="mt-2 text-[14.5px] text-white/80">{ahead ? `${at.length > 1 ? "These months have" : "This month has"} not commenced; the figures shown are the AOP.` : running ? `${period} to date. The month is in progress, so it is not compared with the full-month AOP.` : `${period}. ${verdict(now, money)}`}{waiting && ` ${waiting} ${/ to /.test(waiting) ? "have" : "has"} not closed and ${/ to /.test(waiting) ? "are" : "is"} excluded.`}</p>
            <dl className="mt-6 grid grid-cols-2 border-t border-white/20 sm:grid-cols-3">
              <Kpi label="Actual revenue" {...open3("rev")} value={ahead ? "—" : money(now.rev)} now={now.rev} plan={now.planRev} quiet={ahead || running} money={money} series={ahead ? undefined : months.map((m) => m.rev)} at={at} all={!span} done={done} />
              <Kpi label="AOP revenue" value={now.planRev > 0 ? money(now.planRev) : "—"} note={now.planRev <= 0 ? "No AOP for this period" : ahead ? "Not commenced" : running ? "Full month" : `${share(now.rev, now.planRev).toFixed(1)}% achieved`} money={money} series={months.map((m) => m.planRev)} at={at} all={!span} done={done} />
              <Kpi label={ahead ? "AOP cost" : "Cost"} {...open3("exp")} value={money(ahead ? now.planExp : now.exp)} now={now.exp} plan={now.planExp} quiet={ahead || running} lowerIsGood money={money} series={months.map((m) => (ahead ? m.planExp : m.exp))} at={at} all={!span} done={done} />
              <Kpi label={ahead ? "AOP EBITDA" : "EBITDA"} {...open3("ebitda")} value={money(ahead ? planEbitda(now) : ebitda(now))} now={ebitda(now)} plan={planEbitda(now)} quiet={ahead || running} money={money} series={months.map(ahead ? planEbitda : ebitda)} at={at} all={!span} done={done} />
              <Kpi label={ahead ? "AOP EBITDA margin" : "EBITDA margin"} value={`${share(ahead ? planEbitda(now) : ebitda(now), ahead ? now.planRev : now.rev).toFixed(1)}%`} now={share(ebitda(now), now.rev)} plan={share(planEbitda(now), now.planRev)} quiet={ahead || running} points money={money} series={months.map((m) => (ahead ? share(planEbitda(m), m.planRev) : share(ebitda(m), m.rev)))} at={at} all={!span} done={done} />
              <Kpi label="Year-end outlook" value={end ? money(end.rev) : "—"} note={end ? `${share(end.rev, end.planRev).toFixed(1)}% of the full-year AOP, at the current run rate` : "Available once a month has closed"} money={money} />
            </dl>
          </div>
        </div>
        {compared && look && (
          <Behind look={look} money={money} by={unit ? "month" : "vertical"} close={() => setLook(null)}
            rows={unit ? at.map((i) => ({ id: String(i), name: year.months[i].label, ...months[i] })) : year.units.filter((u) => inScope(u.id)).map((u) => ({ id: u.id ?? "", name: u.id ? names.get(u.id) ?? "Closed vertical" : "Not assigned", ...addUp(at.map((i) => byMonth([u], months.length)[i])) }))}
            pick={(id) => { if (unit) pick(Number(id)); else if (id) setUnit(id); setLook(null); }} />
        )}
      </section>

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        <Against t={now} mode={mode} period={period} money={money} />
        <ProductMix book={mix} time={mixTime} money={money} sample={sampleBook} />
      </div>

      {!locked && !unit && mode === "actual" && ranked.length > 1 && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Five title={`Top ${count(five)} verticals`} rows={ranked.slice(0, five)} last="Variance to AOP" of={(r) => <Money v={r.rev - r.planRev} plus />} period={period} pick={setUnit} />
          <Five title={`Bottom ${count(Math.min(five, ranked.length - five))}: improvement required`} rows={ranked.slice(five).slice(-5).reverse()} last="Required per month" of={(r) => (still(r.id) > 0 ? <Money v={still(r.id)} /> : "AOP met")} period={period} pick={setUnit} foot={done < months.length ? `Required per month: average monthly revenue needed over the remaining months to achieve the ${year.fy} AOP.` : undefined} />
        </div>
      )}

      {!ahead && now.rev > 0 && <Rupees revenue={now.rev} spend={spend} period={period ?? ""} money={money} />}

      <Card>
        <CardHeader title="Requires your attention" />
        {notes.length ? (
          <ul className="divide-y divide-[var(--border-2)]">
            {notes.map((n) => (
              <li key={n.text}><Link href={n.href ?? "#"} className="group flex items-center gap-3 px-5 py-3 hover:bg-navy/[0.05]">
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-ink">{n.text}</span>{n.detail && <span className={cn("block text-[12.5px]", n.urgent ? "font-semibold text-edred" : "text-ink-subtle")}>{n.detail}</span>}</span>
                <ArrowRight className="h-4 w-4 flex-shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link></li>
            ))}
          </ul>
        ) : <CardBody className="text-[13.5px] text-ink-muted">There are no pending actions.</CardBody>}
      </Card>

      <div className={cn("grid items-start gap-5", !locked && "lg:grid-cols-2")}>
        <Road months={months} labels={year.months.map((m) => m.label)} done={done} end={end} money={money} />
        {!locked && <States book={mix} time={mixTime} money={money} sample={sampleBook} />}
      </div>

      <div ref={monthTable}><MonthTable months={months} year={year} span={span} pick={pick} /></div>

      <AIInsightsCard page="dashboard" density="wide" context={{
        org, period, scope, revenue_inr: now.rev, expense_inr: now.exp, ebitda_inr: ebitda(now), ebitda_margin_pct: share(ebitda(now), now.rev), aop_revenue_inr: now.planRev, aop_expense_inr: now.planExp, currency: "INR",
        note: `Insurance broker MIS. Actuals and AOP cover the same months.${sample.rev ? " The revenue is SAMPLE data, not the company's books: say so." : ""}${sample.exp ? " The cost is SAMPLE data: say so." : ""}`,
      }} />

      {!locked && ladder.length > 1 && (
        <Card>
          <CardHeader title="Vertical performance against AOP" right={unit ? <button onClick={() => setUnit("")} className="text-[12.5px] font-semibold text-navy hover:underline">Show all verticals</button> : <span className="text-[12.5px] text-ink-subtle">{period}</span>} />
          <Ladder rows={ladder} unit={unit} pick={(id) => setUnit(id === unit ? "" : id)} />
        </Card>
      )}
      </>}
    </div>
  );
}

/** Revenue as a share of AOP. A vertical without an AOP goes last. */
const pace = (t: Totals) => (t.planRev > 0 ? share(t.rev, t.planRev) : -1);

function verdict(t: Totals, money: (v: number) => string) {
  if (t.planRev <= 0) return "No AOP is available for this period.";
  const r = t.rev - t.planRev, k = ebitda(t) - planEbitda(t);
  return `Revenue is ${money(Math.abs(r))} ${r >= 0 ? "above" : "below"} AOP, and EBITDA is ${money(Math.abs(k))} ${k >= 0 ? "above" : "below"} AOP.`;
}
const Key = ({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) => <span className="inline-flex items-center gap-1.5">{swatch}{children}</span>;

/** The greeting depends on the clock, so it is filled in once the page is running. */
function Hello({ person, note, chosen }: { person: string; /** The vertical or company on show; it then takes the heading. */ chosen: string; /** Shown after the date. */ note?: string }) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  const day = part && new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <div className="min-h-[64px] sm:min-h-[74px]">
      <p className="text-[13.5px] text-white/80">{chosen && part && `${part}, ${person} · `}{day}{day && note ? ` · ${note}` : ""}</p>
      <p className="font-serif text-[30px] font-semibold leading-[1.15] sm:text-[42px]" style={{ textWrap: "balance" } as React.CSSProperties}>{chosen || (part && `${part}, ${person}`)}</p>
    </div>
  );
}

function Kpi({ label, open, onOpen, value, now, plan, quiet, lowerIsGood, points, note, money, series, at, all, done }: {
  label: string; /** Shows what is behind the difference. */ open?: boolean; onOpen?: () => void; value: string; now?: number; plan?: number; quiet?: boolean; lowerIsGood?: boolean; points?: boolean; note?: string;
  money: (v: number) => string; series?: number[]; at?: number[]; all?: boolean; done?: number;
}) {
  const gap = now !== undefined && plan !== undefined ? now - plan : 0, up = gap >= 0, good = up !== !!lowerIsGood;
  const shown = series?.slice(0, Math.max(done ?? 0, (at?.[at.length - 1] ?? -1) + 1)) ?? [], top = Math.max(1e-9, ...shown.map(Math.abs));
  return (
    <div className="border-b border-white/20 py-3.5 pr-4 sm:[&:not(:nth-child(3n+1))]:border-l sm:[&:not(:nth-child(3n+1))]:pl-5 max-sm:[&:nth-child(2n)]:border-l max-sm:[&:nth-child(2n)]:pl-4">
      <dt className="text-[13px] font-medium text-white/80">
        {onOpen ? <button type="button" onClick={onOpen} aria-expanded={open} title={`Analysis of the ${label} variance`} className="-mx-1.5 -my-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-white">{label}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden /></button> : label}
      </dt>
      <dd className="mt-0.5 whitespace-nowrap font-mono text-[22px] font-semibold leading-tight sm:text-[25px]">{value}</dd>
      <dd className="mt-1 min-h-[18px] text-[12.5px] leading-snug text-white/80">
        {note ?? (quiet || !plan ? "" : (
          <span className="inline-flex items-center gap-1" style={{ color: good ? "#8fe3bb" : "#ffb3a5" }}>
            {up ? <ArrowUp className="h-3.5 w-3.5" aria-hidden /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden />}
            {points ? `${Math.abs(gap).toFixed(1)} points ${up ? "above" : "below"} AOP` : `${money(Math.abs(gap))} ${up ? "above" : "below"} AOP`}
          </span>
        ))}
      </dd>
      {shown.length > 1 && (
        <dd className="mt-2 flex h-6 items-end gap-[3px]" aria-hidden>
          {shown.map((v, i) => <i key={i} className="w-2 rounded-t-[2px]" style={{ height: `${Math.max(6, (Math.abs(v) / top) * 100)}%`, background: v < 0 ? "#ffab9c" : "var(--on-deep)", opacity: all || at?.includes(i) ? 0.95 : 0.35 }} />)}
        </dd>
      )}
    </div>
  );
}

type Look = "rev" | "exp" | "ebitda";
const LOOK: Record<Look, { name: string; gap: (t: Totals) => number }> = {
  rev: { name: "revenue", gap: (t) => t.rev - t.planRev }, exp: { name: "cost", gap: (t) => t.exp - t.planExp }, ebitda: { name: "EBITDA", gap: (t) => ebitda(t) - planEbitda(t) },
};

/** What makes up the difference from the AOP: the verticals, or the months of one vertical, largest first. */
function Behind({ look, rows, by, money, pick, close }: { look: Look; rows: ({ id: string; name: string } & Totals)[]; by: "vertical" | "month"; money: (v: number) => string; pick: (id: string) => void; close: () => void }) {
  const { name, gap } = LOOK[look], all = rows.map((r) => ({ id: r.id, name: r.name, v: gap(r) })).filter((r) => Math.abs(r.v) >= 1);
  const total = all.reduce((t, r) => t + r.v, 0), top = Math.max(1, ...all.map((r) => Math.abs(r.v)));
  const sides = [{ head: "Above AOP", list: all.filter((r) => r.v > 0).sort((a, b) => b.v - a.v) }, { head: "Below AOP", list: all.filter((r) => r.v < 0).sort((a, b) => a.v - b.v) }];
  const good = (v: number) => (look === "exp" ? v < 0 : v > 0);
  return (
    <div className="border-t border-white/20 p-4 sm:px-7 sm:py-5">
      <div className="flex items-start gap-3">
        <h2 className="flex-1 text-[15px] font-semibold text-white">Analysis of the {name} variance of {money(Math.abs(total))} {total >= 0 ? "above" : "below"} AOP</h2>
        <button type="button" onClick={close} aria-label="Close" className="-mt-1 grid h-8 w-8 place-items-center rounded-md hover:bg-white/10"><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="mt-3 grid gap-x-10 gap-y-4 md:grid-cols-2">
        {sides.map(({ head, list }) => {
          const rest = list.slice(5).reduce((t, r) => t + r.v, 0);
          return (
            <div key={head}>
              <p className="mb-1 text-[13px] text-white/80">{head}{list.length ? `, ${list.length} ${by}${list.length > 1 ? "s" : ""}` : ""}</p>
              {!list.length && <p className="text-[13.5px]">None</p>}
              {[...list.slice(0, 5), ...(rest ? [{ id: "", name: "All others", v: rest }] : [])].map((r) => (
                <button key={r.name} type="button" disabled={!r.id} onClick={() => pick(r.id)} title={r.id ? `Show ${r.name} only` : undefined} className="grid w-full grid-cols-[minmax(96px,34%)_1fr_auto] items-center gap-3 rounded-md py-1.5 text-left text-[13.5px] enabled:hover:bg-white/10">
                  <span className="truncate">{r.name}</span>
                  <span className="h-2.5" aria-hidden><i className="block h-full rounded-r-[3px]" style={{ width: `${Math.max(1.5, Math.min(100, (Math.abs(r.v) / top) * 100))}%`, background: good(r.v) ? "#8fe3bb" : "#ffb3a5" }} /></span>
                  <span className="font-mono">{r.v > 0 ? "+" : "−"}{money(Math.abs(r.v))}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Each hundred rupees of revenue, split into its costs and EBITDA. */
function Rupees({ revenue, spend, period, money }: { revenue: number; spend: Map<string, number>; period: string; money: (v: number) => string }) {
  const all = [...spend].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const parts = all.length > 7 ? [...all.slice(0, 6), ["Other costs", all.slice(6).reduce((t, [, v]) => t + v, 0)] as [string, number]] : all;
  const cost = [...spend.values()].reduce((t, v) => t + v, 0), left = revenue - cost, whole = Math.max(revenue, cost);
  if (!parts.length) return null;
  const tone = (i: number) => `color-mix(in oklab, var(--cost-b) ${Math.round((i / Math.max(1, parts.length - 1)) * 100)}%, var(--cost-a))`;
  const cells = [...parts.map(([name, v], i) => ({ name, v, bg: tone(i) })), ...(left > 0 ? [{ name: "EBITDA", v: left, bg: "var(--profit)" }] : [])];
  return (
    <Card>
      <CardHeader title="Cost and EBITDA per ₹100 of revenue" right={<span className="text-[12.5px] text-ink-subtle">{period}</span>} />
      <CardBody>
        {left < 0 && <p className="mb-3 text-[13.5px] font-semibold text-edred">Cost was ₹{((cost / revenue) * 100).toFixed(0)} for every ₹100 of revenue.</p>}
        <div className="flex h-9 gap-[2px]" aria-hidden>
          {cells.map((c) => <div key={c.name} title={`${c.name}: ${money(c.v)}`} className="rounded-[4px] transition-[width] duration-500" style={{ width: `${(c.v / whole) * 100}%`, background: c.bg }} />)}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 xl:flex xl:justify-between">
          {cells.map((c) => (
            <li key={c.name} className="min-w-0">
              <span className="flex items-center gap-1.5 text-[13px] text-ink-muted"><i className="h-2.5 w-2.5 flex-shrink-0 rounded-[3px]" style={{ background: c.bg }} />{c.name}</span>
              <span className="block font-mono text-[21px] font-semibold text-ink">₹{((c.v / revenue) * 100).toFixed(1)}</span>
              <span className="block text-[12.5px] text-ink-subtle">{money(c.v)}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

/** Furthest ahead of its AOP first. The bar starts at the AOP and runs by per cent, so a
 *  small vertical can be compared with a large one; the amount is beside it. */
function Ladder({ rows, unit, pick }: { rows: ({ id: string; name: string } & Totals)[]; unit: string; pick: (id: string) => void }) {
  const off = (r: Totals) => (r.planRev > 0 ? pace(r) - 100 : 0), wide = Math.max(1, ...rows.map((r) => Math.abs(off(r)))), behind = rows.some((r) => off(r) < 0);
  return (
    <div className="overflow-x-auto">
      <table className="fm-table">
        <thead><tr><th>Vertical</th><th className="r">Actual revenue</th><th className="r">AOP revenue</th><th className="r">Achieved</th><th style={{ minWidth: 190 }}>{behind ? "Variance to AOP" : "Above AOP"}</th><th className="r">Margin</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const gap = r.rev - r.planRev, w = (Math.abs(off(r)) / wide) * (behind ? 50 : 100);
            return (
              <tr key={r.id} className={cn(unit === r.id && "bg-navy/[0.09]")}>
                <td><button onClick={() => pick(r.id)} aria-pressed={unit === r.id} className="text-left text-[13.5px] font-semibold text-ink hover:underline">{r.name}</button></td>
                <td className="r"><Money v={r.rev} /></td>
                <td className="r text-ink-muted">{r.planRev > 0 ? <Money v={r.planRev} /> : "No AOP"}</td>
                <td className="r">{r.planRev > 0 ? `${share(r.rev, r.planRev).toFixed(1)}%` : "—"}</td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="relative h-3 flex-1" aria-hidden>
                      {behind && <i className="absolute inset-y-[-4px] left-1/2 w-px bg-[var(--border)]" />}
                      <i className="absolute inset-y-0 rounded-[3px]" style={{ width: `${Math.max(w, 0.8)}%`, background: gap >= 0 ? "var(--navy-3)" : "var(--red)", ...(behind ? (gap >= 0 ? { left: "50%" } : { right: "50%" }) : { left: 0 }) }} />
                    </div>
                    <span className="w-[92px] text-right font-mono text-[12.5px] text-ink-muted"><Money v={gap} plus /></span>
                  </div>
                </td>
                <td className="r">{share(ebitda(r), r.rev).toFixed(1)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Revenue adding up over the year, against the AOP, and where it ends at this pace. */
function Road({ months, labels, done, end, money }: { months: Totals[]; labels: string[]; done: number; end: Totals | null; money: (v: number) => string }) {
  let a = 0, p = 0;
  const pace = end ? addUp(months.slice(0, done)).rev / addUp(months.slice(0, done)).planRev : 0;
  const data = months.map((m, i) => {
    p += m.planRev; a += i < done ? m.rev : m.planRev * pace;
    return { month: labels[i].split(" ")[0], label: labels[i], aop: p, actual: i < done ? a : null, pace: end && i >= done - 1 ? a : null };
  });
  if (!done || p <= 0) return null;
  return (
    <Card>
      <CardHeader title={`Cumulative revenue against the ${money(p)} AOP`} />
      <CardBody className="pb-3 pt-4">
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
          <Key swatch={<i className="h-[3px] w-4 rounded" style={{ background: "var(--navy-3)" }} />}>Actual revenue</Key>
          {end && <Key swatch={<i className="w-4 border-t-2 border-dotted" style={{ borderColor: "var(--navy-3)" }} />}>Projected at the current run rate</Key>}
          <Key swatch={<i className="w-4 border-t-2 border-dashed" style={{ borderColor: "var(--text-3)" }} />}>AOP</Key>
        </div>
        <div className="h-[210px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} interval="preserveStartEnd" />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={78} tickFormatter={(v) => money(v).replace(/\.\d+/, "")} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(_l, x) => x?.[0]?.payload?.label ?? ""} formatter={(v: number) => money(v)} />
              <Area dataKey="actual" name="Actual revenue" stroke="var(--navy-3)" strokeWidth={2.5} fill="var(--navy-3)" fillOpacity={0.12} isAnimationActive={false} />
              <Line dataKey="pace" name="Projected" stroke="var(--navy-3)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" dot={false} isAnimationActive={false} />
              <Line dataKey="aop" name="AOP" stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </CardBody>
    </Card>
  );
}

const count = (n: number) => ["", "one", "two", "three", "four", "five"][n] ?? String(n);
const added = (book: Book, k: "product" | "state") => {
  const m = new Map<string, number>();
  for (const b of book) if (b[k]) m.set(b[k]!, (m.get(b[k]!) ?? 0) + b.revenue);
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
};

/** Actual beside AOP for the chosen months. A month under way, or still to come, is not compared. */
function Against({ t, mode, period, money }: { t: Totals; mode: "actual" | "running" | "plan"; period: string; money: (v: number) => string }) {
  const rows = [
    { label: "Revenue", a: t.rev, p: t.planRev }, { label: "Cost", a: t.exp, p: t.planExp, cost: true }, { label: "EBITDA", a: ebitda(t), p: planEbitda(t) },
  ];
  const planned = t.planRev > 0 || t.planExp > 0, compare = mode === "actual" && planned, points = share(ebitda(t), t.rev) - share(planEbitda(t), t.planRev);
  const tone = (good: boolean) => (good ? "text-edgreen" : "text-edred");
  return (
    <Card>
      <CardHeader title="Actual against AOP" right={<span className="text-[12.5px] text-ink-subtle">{period}</span>} />
      <div className="overflow-x-auto">
        <table className="fm-table whitespace-nowrap">
          <thead><tr><th>Figure</th><th className="r">Actual</th><th className="r">AOP</th><th className="r">Variance</th><th className="r">Achieved</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="text-[13.5px] font-semibold text-ink">{r.label}</td>
                <td className="r font-semibold">{mode === "plan" ? "—" : money(r.a)}</td>
                <td className="r text-ink-muted">{planned ? money(r.p) : "—"}</td>
                <td className={cn("r font-semibold", compare && tone(r.cost ? r.a <= r.p : r.a >= r.p))}>{compare ? `${r.a >= r.p ? "+" : "−"}${money(Math.abs(r.a - r.p))}` : "—"}</td>
                <td className="r">{compare && r.p > 0 ? `${share(r.a, r.p).toFixed(1)}%` : "—"}</td>
              </tr>
            ))}
            <tr>
              <td className="text-[13.5px] font-semibold text-ink">EBITDA margin</td>
              <td className="r font-semibold">{mode !== "plan" && t.rev > 0 ? `${share(ebitda(t), t.rev).toFixed(1)}%` : "—"}</td>
              <td className="r text-ink-muted">{t.planRev > 0 ? `${share(planEbitda(t), t.planRev).toFixed(1)}%` : "—"}</td>
              <td className={cn("r font-semibold", compare && t.planRev > 0 && tone(points >= 0))}>{compare && t.planRev > 0 ? `${points >= 0 ? "+" : "−"}${Math.abs(points).toFixed(1)} points` : "—"}</td>
              <td className="r">—</td>
            </tr>
          </tbody>
        </table>
      </div>
      {!compare && planned && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{mode === "plan" ? "The period has not commenced; only the AOP is shown." : "The month is in progress, so it is not compared with its full AOP."}</p>}
    </Card>
  );
}

/** Five verticals and how far each has come. Choosing one sets the dashboard to it. */
function Five({ title, rows, last, of, period, pick, foot }: { title: string; rows: ({ id: string; name: string } & Totals)[]; last: string; of: (r: { id: string } & Totals) => React.ReactNode; period: string; pick: (id: string) => void; foot?: string }) {
  return (
    <Card>
      <CardHeader title={title} right={<span className="text-[12.5px] text-ink-subtle">{period}</span>} />
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead><tr><th>Vertical</th><th className="r">Actual revenue</th><th className="r">AOP revenue</th><th className="r">Achieved</th><th className="r">{last}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><button onClick={() => pick(r.id)} className="text-left text-[13.5px] font-semibold text-ink hover:underline">{r.name}</button></td>
                <td className="r"><Money v={r.rev} /></td>
                <td className="r text-ink-muted"><Money v={r.planRev} /></td>
                <td className={cn("r font-semibold", pace(r) >= 100 ? "text-edgreen" : "text-edred")}>{pace(r).toFixed(1)}%</td>
                <td className="r">{of(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{foot}</p>}
    </Card>
  );
}

function ProductMix({ book, time, money, sample }: { book: Book; time: string; money: (v: number) => string; sample?: boolean }) {
  const all = added(book, "product"), total = all.reduce((t, [, v]) => t + v, 0), rest = all.slice(6).reduce((t, [, v]) => t + v, 0);
  const rows = rest > 0 ? [...all.slice(0, 6), ["Other lines", rest] as [string, number]] : all;
  return (
    <Card>
      <CardHeader title="Product mix" right={<span className="text-[12.5px] text-ink-subtle">{sample && "Sample policies, "}{sample ? time : time[0]?.toUpperCase() + time.slice(1)}</span>} />
      <CardBody className="space-y-2.5">
        {!rows.length && <p className="text-[13.5px] text-ink-muted">No policies are recorded for this selection.</p>}
        {rows.map(([name, v]) => (
          <div key={name} className="grid grid-cols-[minmax(88px,30%)_1fr_auto] items-center gap-3 text-[13px]">
            <span className="truncate text-ink" title={name}>{name}</span>
            <span className="h-3" aria-hidden><i className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(0.8, (v / Math.max(rows[0][1], rest)) * 100)}%`, background: name === "Other lines" ? "var(--text-3)" : "var(--navy-3)" }} /></span>
            <span className="text-right font-mono text-ink">{money(v)} <span className="inline-block w-[42px] text-ink-subtle">{share(v, total).toFixed(0)}%</span></span>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function States({ book, time, money, sample }: { book: Book; time: string; money: (v: number) => string; sample?: boolean }) {
  const states = added(book, "state");
  if (!states.length) return null;
  return (
    <Card>
      <CardHeader title="Revenue by state" right={<span className="flex items-center gap-3 text-[12.5px] text-ink-subtle">{sample && "Sample policies, "}{sample ? time : time[0]?.toUpperCase() + time.slice(1)}<Link href="/sales-map" className="text-[12.5px] font-semibold text-navy hover:underline">View map</Link></span>} />
      <CardBody><StatesMap states={states} money={money} /></CardBody>
    </Card>
  );
}

function MonthTable({ months, year, span, pick }: { months: Totals[]; year: Year; span: Span | null; pick: (i: number, extend?: boolean) => void }) {
  const all = addUp(months), rows: { label: string; of: (t: Totals, i?: number) => React.ReactNode; strong?: boolean }[] = [
    { label: "Actual revenue", of: (t) => <Money v={t.rev} />, strong: true },
    { label: "AOP revenue", of: (t) => <Money v={t.planRev} /> },
    { label: "Cost", of: (t) => <Money v={t.exp} /> },
    { label: "AOP cost", of: (t) => <Money v={t.planExp} /> },
    { label: "EBITDA", of: (t) => <Money v={ebitda(t)} />, strong: true },
    { label: "EBITDA margin", of: (t) => (t.rev > 0 ? `${share(ebitda(t), t.rev).toFixed(1)}%` : "—") },
  ];
  const later = (i: number) => year.months[i].state === "ahead", on = (i: number) => !!span && i >= span[0] && i <= span[1];
  return (
    <Card>
      <CardHeader title={`${year.fy}, month by month`} />
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead><tr><th className="sticky left-0 z-[4]">Figure</th>{year.months.map((m, i) => <th key={m.label} className="r"><button onClick={(e) => pick(i, e.shiftKey)} aria-pressed={on(i)} className={cn("hover:underline", on(i) && "underline")}>{m.label}</button></th>)}<th className="r sticky right-0 z-[4]">Year</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.strong ? "font-semibold" : ""}>
                <td className="sticky left-0 z-[1] whitespace-nowrap bg-card text-[13px] text-ink">{r.label}</td>
                {months.map((m, i) => <td key={i} className={cn("r", on(i) && "bg-navy/[0.09]", !r.strong && "text-ink-muted")}>{later(i) && !r.label.startsWith("AOP") ? "—" : r.of(m)}</td>)}
                <td className="r sticky right-0 z-[1] border-l border-[var(--border)] bg-card font-semibold">{r.of(all)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {year.months.some((m) => m.state === "running") && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{year.months.find((m) => m.state === "running")!.label} is in progress. The Year column includes it for revenue and cost, and all twelve months for the AOP.</p>}
    </Card>
  );
}
