"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useGroupings, useTeamName } from "@/components/shell/org-context";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Figures, { Reached } from "@/components/dashboard/figures";
import PeriodPicker from "@/components/dashboard/period-picker";
import Decisions from "@/components/dashboard/decisions";
import StatesMap from "@/components/dashboard/states-map";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { monthsInWords } from "@/lib/month-list";
import { addUp, aopDays, byMonth, enteredMonths, inPeriod, ebitda, expected, headline, outlook, mixOf, profitLine, share, toReachAop, whatIf, type Book, type Span, type Totals, type Year, type YearMonth } from "@/lib/dashboard-year";
import { causes, decide } from "@/lib/dashboard-decisions";
import { groupAt } from "@/lib/groups";
import type { Renewal } from "@/lib/path-to-aop";
import { scopeIds } from "@/lib/scope";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** The dashboard. The period list and the months of the chart pick the time, the other lists pick the part of the
 *  business, and every figure on the page follows. Nothing is fetched again. */
export default function Cockpit({ year, book, bookLabel, verticals, companies, locked, person, org, tasks, renewals, today, open = "", sampleBook }: {
  year: Year; book: Book; /** The months the policies cover. */ bookLabel: string; verticals: (FilterVertical & { /** Vertical head. */ head?: string | null })[]; companies: FilterCompany[]; locked: boolean; person: string; org: string; tasks: Task[]; /** This year's, less those renewed. */ renewals: Renewal[]; today: string; /** A vertical to start on, from a link. */ open?: string;
  /** The policy list is still the sample one. */ sampleBook?: boolean;
}) {
  const cur = useCurrency();
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const groupings = useGroupings(), team = useTeamName();
  const [unit, setUnit] = useState(locked ? verticals[0]?.id ?? "" : verticals.some((v) => v.id === open) || groupAt(groupings, open) ? open : "");
  const [company, setCompany] = useState("");
  const done = year.months.filter((m) => m.state === "done").length;
  // Before the first month has ended there is no year to date: open on the month itself.
  const start: Span | null = done ? null : [0, 0];
  const [span, setSpan] = useState<Span | null>(start);
  // One month; the same month again goes back; with Shift the period runs up to it.
  const pick = (i: number, extend?: boolean) => setSpan(extend && span ? [Math.min(span[0], i), Math.max(span[1], i)] : span && span[0] === i && span[1] === i ? start : [i, i]);
  const monthTable = useRef<HTMLDivElement>(null), filters = useRef<HTMLDivElement>(null);
  const toTop = () => filters.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const showUnit = (id: string) => { setUnit(id); toTop(); };
  // The year-end what-if: revenue drawn for the open months. It is never saved.
  const [trial, setTrial] = useState<Record<number, number>>({});
  const [moves, setMoves] = useState(true);
  useEffect(() => setTrial({}), [unit, company]);

  const names = useMemo(() => new Map(verticals.map((v) => [v.id, v.name])), [verticals]);
  // A group of verticals is chosen in the same list; `one` is a single vertical.
  const group = groupAt(groupings, unit), one = group ? "" : unit, picked = scopeIds(verticals, company, unit, groupings);
  const inScope = (id: string | null) => !picked || picked.includes(id ?? "");
  const units = year.units.filter((u) => inScope(u.id));
  const months = byMonth(units, year.months.length);
  const { at, mode, label: period, waiting } = inPeriod(year.months, span);
  const due = monthsInWords(year.months.filter((m) => m.state === "due").map((m) => m.label));
  const now = addUp(at.map((i) => months[i])), ahead = mode === "plan", running = mode === "running";
  const scope = group ? group.name : unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "" : team ?? org.split(" ")[0];
  const chosen = group ? group.name : unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.name ?? "" : "";
  const empty = (!!company || !!group) && !units.some((u) => addUp(byMonth([u], months.length)).planRev || u.rev.some(Boolean) || u.exp.some(Boolean));
  const end = outlook(units, done);
  // Before the months commence there is no revenue to split, so the mix is that of the last year.
  const mix = ahead ? book.filter((b) => inScope(b.unit)) : mixOf(book, units, at), mixTime = ahead ? bookLabel : period, map = !locked && mix.some((b) => b.state && b.revenue > 0);
  const sample = { rev: at.some((i) => year.sample.rev[i]), exp: at.some((i) => year.sample.exp[i]) };
  const compared = mode === "actual" && now.planRev > 0;

  if (!year.months.length) return <Card><CardBody className="py-14 text-center text-[14px] text-ink-muted">The fiscal periods for this year have not been set up.</CardBody></Card>;

  const base = expected(units, done), entered = enteredMonths(units, done).entered;
  const parts = year.units.filter((u) => inScope(u.id)).map((u) => ({ id: u.id ?? "", name: u.id ? names.get(u.id) ?? "Closed vertical" : "Not assigned", ...addUp(at.map((i) => byMonth([u], months.length)[i])) }));
  const ids = new Set(units.flatMap((u) => (u.id ? [u.id] : [])));

  const accounts = new Map<string, { name: string; now: number; plan: number }>();
  for (const c of year.costs) if (inScope(c.unit)) {
    const a = accounts.get(c.name) ?? { name: c.name, now: 0, plan: 0 };
    for (const i of at) { a.now += c.v[i]; a.plan += c.plan[i]; }
    accounts.set(c.name, a);
  }

  // One line per vertical for the chosen months.
  const ladder = year.units
    .filter((u) => u.id && (one ? !company || verticals.some((v) => v.id === u.id && v.company_id === company) : inScope(u.id)))
    .map((u) => ({ id: u.id!, name: names.get(u.id!) ?? "Closed vertical", ...addUp(at.map((i) => byMonth([u], year.months.length)[i])) }))
    .filter((r) => r.rev || r.planRev)
    .sort((a, b) => pace(b) - pace(a));
  const ranked = ladder.filter((r) => r.planRev > 0), five = Math.min(5, Math.ceil(ranked.length / 2));
  // What each vertical still has to earn a month to finish the full-year AOP.
  const still = (id: string) => { const all = byMonth(year.units.filter((u) => u.id === id), months.length); return Math.max(0, addUp(all).planRev - addUp(all.slice(0, done)).rev) / Math.max(1, months.length - done); };

  // These concern the year as it stands today, whichever period is shown.
  const places = units.filter((u) => u.id && names.has(u.id)).map((u) => { const m = byMonth([u], months.length); return { id: u.id!, name: names.get(u.id!)!, head: verticals.find((v) => v.id === u.id)?.head ?? null, ytd: addUp(m.slice(0, done)), year: addUp(m) }; });
  const decisions = decide({ tasks, places, renewals, today, narrowed: !locked && !!(unit || company), mine: locked, team: !!team, gap: end ? end.planRev - end.rev : 0 });

  return (
    <div className="space-y-5">
      <div ref={filters} className="flex scroll-mt-20 flex-wrap items-center gap-2">
        {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} consolidatedLabel="All verticals" compact />}
        <PeriodPicker fy={year.fy} months={year.months} span={span} onChange={setSpan} />
        {!empty && <div className="ml-auto"><ExportButtons reportName={`Dashboard ${scope} ${year.fy}`} containerRef={monthTable} /></div>}
      </div>

      {empty ? <Card><CardBody className="py-14 text-center"><p className="font-serif text-[22px] font-semibold text-ink">{chosen}</p><p className="mt-2 text-[14px] text-ink-muted">No revenue, cost or AOP has been entered for {group ? "these verticals" : "this company"} in {year.fy}.</p></CardBody></Card> : <>
      <Head person={person} chosen={locked ? "" : chosen} period={period} note={ahead ? "" : sample.rev ? "Sample data" : sample.exp ? "Sample cost data" : mode === "actual" ? (at.every((i) => year.months[i].final) ? "Final" : "Provisional") : ""}>
        <b className="font-semibold text-ink">{ahead ? <>AOP revenue of <span className="whitespace-nowrap">{money(now.planRev)}</span> for {period}</> : compared ? headline(now, one ? at.map((i) => ({ name: year.months[i].label, ...months[i] })) : parts, one ? "month" : "vertical") : <>Revenue earned <span className="whitespace-nowrap">{money(now.rev)}</span>, with {ebitda(now) < 0 ? "an EBITDA loss" : "EBITDA"} of <span className="whitespace-nowrap">{money(Math.abs(ebitda(now)))}</span></>}.</b>{" "}
        {ahead ? `${at.length > 1 ? "These months have" : "This month has"} not commenced; the figures shown are the AOP.` : running ? (at.some((i) => year.months[i].state === "due") ? `The books of ${period} are not complete, so it is not compared with the AOP.` : `${period} is in progress, so it is not compared with the full-month AOP.`) : compared ? profitLine(now) : "No AOP is available for this period."}
        {waiting && ` ${waiting} ${/ to /.test(waiting) ? "have" : "has"} not closed and ${/ to /.test(waiting) ? "are" : "is"} excluded.`}{!span && due && ` ${due} will be included once revenue and cost are posted.`}
      </Head>

      <Figures months={year.months} totals={months} base={base} tried={whatIf(base, done, trial, moves)} now={now} at={at} mode={mode} period={period} span={span} pick={pick} reset={span && done ? () => setSpan(null) : undefined}
        parts={one ? [] : parts} accounts={[...accounts.values()]} lost={(by) => causes(renewals, ids, at, year.fy, today, by)} show={(id) => { if (!locked) showUnit(id); }} end={end} entered={entered}
        trial={{ changed: trial, set: (i, v) => setTrial((t) => ({ ...t, [i]: v })), back: (i) => setTrial(({ [i]: _, ...t }) => t), reach: () => setTrial(toReachAop(base, done)), reset: () => setTrial({}), moves, setMoves }} />

      <Decisions list={decisions} sample={!!sampleBook} show={showUnit} />

      {!locked && !one && mode === "actual" && ranked.length > 1 && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Five title={`Top ${count(five)} verticals`} rows={ranked.slice(0, five)} last="Variance to AOP" of={(r) => <Money v={r.rev - r.planRev} plus />} period={period} pick={showUnit} />
          <Five title={`Bottom ${count(Math.min(five, ranked.length - five))}: improvement required`} rows={ranked.slice(five).slice(-5).reverse()} last="Required per month" of={(r) => (still(r.id) > 0 ? <Money v={still(r.id)} /> : "AOP met")} period={period} pick={showUnit} foot={done < months.length ? `Required per month: average monthly revenue needed over the remaining months to achieve the ${year.fy} AOP.` : undefined} />
        </div>
      )}

      <div className={cn("grid items-stretch gap-5", map && "lg:grid-cols-2")}>
        <ProductMix book={mix} time={mixTime} money={money} sample={sampleBook} />
        {map && <States book={mix} time={mixTime} money={money} sample={sampleBook} />}
      </div>

      {!ahead && now.rev > 0 && <Rupees revenue={now.rev} spend={[...accounts.values()].map((a) => [a.name, a.now])} period={period ?? ""} money={money} />}

      <div ref={monthTable}><MonthTable months={months} year={year} span={span} pick={pick} /></div>

      <AIInsightsCard page="dashboard" density="wide" context={{
        org, period, scope, revenue_inr: now.rev, expense_inr: now.exp, ebitda_inr: ebitda(now), ebitda_margin_pct: share(ebitda(now), now.rev), aop_revenue_inr: now.planRev, aop_expense_inr: now.planExp, currency: "INR",
        note: `Insurance broker MIS. Actuals and AOP cover the same months.${sample.rev ? " The revenue is SAMPLE data, not the company's books: say so." : ""}${sample.exp ? " The cost is SAMPLE data: say so." : ""}`,
      }} />

      {!locked && ladder.length > 1 && (
        <Card>
          <CardHeader title="Vertical performance against AOP" right={unit ? <button onClick={() => setUnit("")} className="text-[12.5px] font-semibold text-navy hover:underline">Show all verticals</button> : <span className="text-[12.5px] text-ink-subtle">{period}</span>} />
          <Ladder rows={ladder} unit={unit} pick={(id) => setUnit(id === unit ? "" : id)} days={(r) => (compared ? aopDays(year.months, at, r.rev, byMonth(year.units.filter((u) => u.id === r.id), months.length).map((t) => t.planRev))?.days : undefined)} />
        </Card>
      )}
      </>}
    </div>
  );
}

/** Revenue as a share of AOP. A vertical without an AOP goes last. */
const pace = (t: Totals) => (t.planRev > 0 ? share(t.rev, t.planRev) : -1);

/** The greeting, or the vertical or company on show, and the finding in two sentences. The greeting depends on the
 *  clock, so it is filled in once the page is running. */
function Head({ person, period, note, chosen, children }: { person: string; chosen: string; period: string; /** Shown after the period. */ note?: string; children: React.ReactNode }) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  const day = part && new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <header>
      <div className="flex flex-col-reverse gap-x-6 lg:flex-row lg:flex-wrap lg:items-baseline lg:justify-between">
        <h1 className="min-h-[38px] font-serif text-[30px] font-semibold leading-[1.2] text-ink sm:min-h-[46px] sm:text-[38px]" style={{ textWrap: "balance" } as React.CSSProperties}>{chosen || (part && `${part}, ${person}`)}</h1>
        <p className="min-h-[20px] text-[13.5px] text-ink-subtle">{day && [chosen && `${part}, ${person}`, day, period, note].filter(Boolean).join(" · ")}</p>
      </div>
      <p className="mt-1.5 max-w-[105ch] text-[15.5px] leading-relaxed text-ink-muted">{children}</p>
    </header>
  );
}

/** Each hundred rupees of revenue, split into its costs and EBITDA. */
function Rupees({ revenue, spend, period, money }: { revenue: number; spend: [string, number][]; period: string; money: (v: number) => string }) {
  const all = spend.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const parts = all.length > 7 ? [...all.slice(0, 6), ["Other costs", all.slice(6).reduce((t, [, v]) => t + v, 0)] as [string, number]] : all;
  const cost = spend.reduce((t, [, v]) => t + v, 0), left = revenue - cost, whole = Math.max(revenue, cost);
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
function Ladder({ rows, unit, pick, days }: { rows: ({ id: string; name: string } & Totals)[]; unit: string; pick: (id: string) => void; /** Ahead of the AOP, or behind it below zero. */ days: (r: { id: string } & Totals) => number | undefined }) {
  const off = (r: Totals) => (r.planRev > 0 ? pace(r) - 100 : 0), wide = Math.max(1, ...rows.map((r) => Math.abs(off(r)))), behind = rows.some((r) => off(r) < 0);
  return (
    <div className="overflow-x-auto">
      <table className="fm-table">
        <thead><tr><th>Vertical</th><th className="r">Actual revenue</th><th className="r">AOP revenue</th><th className="r">Achieved</th><th style={{ minWidth: 190 }}>{behind ? "Variance to AOP" : "Above AOP"}</th><th className="r" title="How many days the revenue earned is ahead of the AOP, or behind it">Days ahead or behind</th><th className="r">EBITDA margin</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const gap = r.rev - r.planRev, w = (Math.abs(off(r)) / wide) * (behind ? 50 : 100), d = days(r);
            return (
              <tr key={r.id} className={cn(unit === r.id && "bg-navy/[0.09]")}>
                <td><button onClick={() => pick(r.id)} aria-pressed={unit === r.id} className="text-left text-[13.5px] font-semibold text-ink hover:underline">{r.name}</button></td>
                <td className="r"><Money v={r.rev} /></td>
                <td className="r text-ink-muted">{r.planRev > 0 ? <Money v={r.planRev} /> : "No AOP"}</td>
                <td className="r">{r.planRev > 0 ? `${share(r.rev, r.planRev).toFixed(1)}%` : "—"}</td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="relative h-2 flex-1" aria-hidden>
                      <i className="absolute inset-y-0 rounded-[2px]" style={{ width: `${Math.max(w, 0.8)}%`, background: gap >= 0 ? "var(--green)" : "var(--red)", ...(behind ? (gap >= 0 ? { left: "50%" } : { right: "50%" }) : { left: 0 }) }} />
                      {behind && <i className="absolute -inset-y-[13px] left-1/2 w-[1.5px]" style={{ background: "var(--aop)" }} />}
                    </div>
                    <span className="w-[92px] text-right font-mono text-[12.5px] text-ink-muted"><Money v={gap} plus /></span>
                  </div>
                </td>
                <td className="r text-ink-muted">{d === undefined ? "—" : Math.round(Math.abs(d)) === 0 ? "On AOP" : `${d > 0 ? "+" : "−"}${Math.round(Math.abs(d))}`}</td>
                <td className="r">{share(ebitda(r), r.rev).toFixed(1)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const count = (n: number) => ["", "one", "two", "three", "four", "five"][n] ?? String(n);
const added = (book: Book, k: "product" | "state") => {
  const m = new Map<string, number>();
  for (const b of book) if (b[k]) m.set(b[k]!, (m.get(b[k]!) ?? 0) + b.revenue);
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
};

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
                <td className="r"><span className="flex items-center justify-end gap-3"><Reached part={pace(r)} className="hidden w-16 xl:block" /><span className={cn("font-semibold", pace(r) >= 100 ? "text-edgreen" : "text-edred")}>{pace(r).toFixed(1)}%</span></span></td>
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
    <Card className="flex flex-col">
      <CardHeader title="Product mix" right={<span className="text-[12.5px] text-ink-subtle">{sample && "Sample policies, "}{sample ? time : time[0]?.toUpperCase() + time.slice(1)}</span>} />
      <CardBody className="flex flex-1 flex-col justify-between gap-2.5">
        {!rows.length && <p className="text-[13.5px] text-ink-muted">No policies are recorded for this selection.</p>}
        {rows.map(([name, v]) => (
          <div key={name} className="grid grid-cols-[minmax(88px,30%)_1fr_auto] items-center gap-3 text-[13px]">
            <span className="truncate text-ink" title={name}>{name}</span>
            <span className="h-2" aria-hidden><i className="block h-full rounded-r-[2px]" style={{ width: `${Math.max(0.8, (v / Math.max(rows[0][1], rest)) * 100)}%`, background: name === "Other lines" ? "var(--text-3)" : "var(--actual)" }} /></span>
            <span className="text-right font-mono text-ink">{money(v)} <span className="inline-block w-[42px] text-ink-subtle">{share(v, total).toFixed(0)}%</span></span>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function States({ book, time, money, sample }: { book: Book; time: string; money: (v: number) => string; sample?: boolean }) {
  const states = added(book, "state");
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
  const partial = year.months.filter((m) => m.state === "running" || m.state === "due"), posted = (i: number) => months[i].rev !== 0 || months[i].exp !== 0;
  const nothing = (i: number) => year.months[i].state !== "done" && !posted(i), some = year.months.some((m, i) => partial.includes(m) && posted(i)), many = partial.length > 1;
  const on = (i: number) => !!span && i >= span[0] && i <= span[1];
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
                {months.map((m, i) => <td key={i} className={cn("r", on(i) && "bg-navy/[0.09]", !r.strong && "text-ink-muted")}>{nothing(i) && !r.label.startsWith("AOP") ? "—" : r.of(m)}</td>)}
                <td className="r sticky right-0 z-[1] border-l border-[var(--border)] bg-card font-semibold">{r.of(all)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {partial.length > 0 && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{monthsInWords(partial.map((m) => m.label))} {many ? "are" : "is"} {some ? "not complete" : "not posted yet"}. The Year column {some ? `includes ${many ? "them" : "it"} for revenue and cost, and` : "has the posted months of revenue and cost, and"} all twelve months {some ? "for" : "of"} the AOP.</p>}
    </Card>
  );
}
