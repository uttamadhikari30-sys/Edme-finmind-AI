"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useGroupings, useTeamName } from "@/components/shell/org-context";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Decisions from "@/components/dashboard/decisions";
import Kpis from "@/components/dashboard/kpis";
import { percent, type Look } from "@/components/dashboard/measure";
import { added, CostHeads, ProductMix } from "@/components/dashboard/mixes";
import Months, { type Trial } from "@/components/dashboard/months";
import Path from "@/components/dashboard/path";
import PeriodPicker from "@/components/dashboard/period-picker";
import StatesMap from "@/components/dashboard/states-map";
import Variance, { Fives } from "@/components/dashboard/variance";
import Verticals from "@/components/dashboard/verticals";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { monthsInWords } from "@/lib/month-list";
import { addUp, aopDays, byMonth, enteredMonths, inPeriod, ebitda, expected, headline, outlook, mixOf, profitLine, share, toReachAop, whatIf, type Book, type Span, type Totals, type UnitYear, type Year } from "@/lib/dashboard-year";
import { causes, decide } from "@/lib/dashboard-decisions";
import { groupAt } from "@/lib/groups";
import type { Renewal } from "@/lib/path-to-aop";
import { scopeIds } from "@/lib/scope";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** The dashboard, on one screen: the figures on top, the chosen one by month and by vertical below them, and the open
 *  decisions beside them. The lists and the months of the chart pick the period and the part of the business, and every
 *  figure follows. Nothing is fetched again. */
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
  const monthTable = useRef<HTMLDivElement>(null), bar = useBar();
  // The same vertical again goes back to all of them.
  const showUnit = (id: string) => { setUnit(id === unit ? "" : id); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  const [figure, setLook] = useState<Look>("rev");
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
  const { at, mode: stage, label: period, waiting } = inPeriod(year.months, span);
  const due = monthsInWords(year.months.filter((m) => m.state === "due").map((m) => m.label));
  const now = addUp(at.map((i) => months[i]));
  // A month that is in progress is shown by its AOP until something is posted in it.
  const blank = stage === "running" && !now.rev && !now.exp, mode = blank ? "plan" : stage, ahead = mode === "plan", running = mode === "running";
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
  const look = figure === "year" && !end ? "rev" : figure, n = months.length, trying = look === "year" && done < n;
  const row = (u: UnitYear, t: Totals) => ({ id: u.id ?? "", name: u.id ? names.get(u.id) ?? "Closed vertical" : "Not assigned", ...t }), inMonths = (u: UnitYear) => addUp(at.map((i) => byMonth([u], n)[i]));
  const parts = units.map((u) => row(u, inMonths(u)));
  const ids = new Set(units.flatMap((u) => (u.id ? [u.id] : [])));

  const headsOf = (at: number[]) => {
    const by = new Map<string, { name: string; now: number; plan: number }>();
    for (const c of year.costs) if (inScope(c.unit)) {
      const a = by.get(c.name) ?? { name: c.name, now: 0, plan: 0 };
      for (const i of at) { a.now += c.v[i]; a.plan += c.plan[i]; }
      by.set(c.name, a);
    }
    return [...by.values()];
  }, accounts = headsOf(at);

  // Every vertical of the company or the group stays in the table when one of them is chosen.
  const beside = year.units.filter((u) => (one ? (u.id ? !company || verticals.some((v) => v.id === u.id && v.company_id === company) : !company) : inScope(u.id)));
  const table = beside.map((u) => row(u, look === "year" ? addUp(expected([u], done)) : inMonths(u))).filter((r) => r.rev || r.exp || r.planRev || r.planExp);
  const ranked = parts.filter((r) => r.id && r.planRev > 0).sort((a, b) => share(b.rev, b.planRev) - share(a.rev, a.planRev)), fives = !locked && !one && mode === "actual" && ranked.length > 1;
  // What each vertical still has to earn a month to finish the full-year AOP.
  const still = (id: string) => { const all = byMonth(year.units.filter((u) => u.id === id), n); return Math.max(0, addUp(all).planRev - addUp(all.slice(0, done)).rev) / Math.max(1, n - done); };

  // These concern the year as it stands today, whichever period is shown.
  const places = units.filter((u) => u.id && names.has(u.id)).map((u) => { const m = byMonth([u], n); return { id: u.id!, name: names.get(u.id!)!, head: verticals.find((v) => v.id === u.id)?.head ?? null, ytd: addUp(m.slice(0, done)), year: addUp(m) }; });
  const decisions = decide({ tasks, places, renewals, today, narrowed: !locked && !!(unit || company), mine: locked, team: !!team, gap: end ? end.planRev - end.rev : 0 });

  const trialOf: Trial = { changed: trial, set: (i, v) => setTrial((t) => ({ ...t, [i]: v })), back: (i) => setTrial(({ [i]: _, ...t }) => t), reach: () => setTrial(toReachAop(base, done)), reset: () => setTrial({}), moves, setMoves }, tried = whatIf(base, done, trial, moves);
  const lists = (
    <>
      {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} />}
      <PeriodPicker fy={year.fy} months={year.months} span={span} onChange={setSpan} />
      {!empty && <ExportButtons reportName={`Dashboard ${scope} ${year.fy}`} containerRef={monthTable} />}
    </>
  );
  // A period that is not compared with the AOP has no variance of its own, so it shows that of the year to date.
  const todate = compared || !done ? { at, label: period } : inPeriod(year.months, null);
  const variance = (of: Look, most?: number) => <Variance look={of} now={addUp(todate.at.map((i) => months[i]))} compared={compared || done > 0} period={todate.label} other={todate.label !== period} accounts={headsOf(todate.at)} lost={(by) => causes(renewals, ids, todate.at, year.fy, today, by)} most={most} />;
  // A short table of verticals leaves room for the variance below it; otherwise it comes further down.
  const few = !locked && table.length < 10, below = !locked && !few;
  const states = map && <States book={mix} time={mixTime} money={money} sample={sampleBook} />;

  return (
    <div className="flex flex-col gap-3">
      {bar && createPortal(lists, bar)}
      <div className="flex flex-wrap items-center gap-2 2xl:hidden print:hidden">{lists}</div>

      {empty ? <Card><CardBody className="py-14 text-center"><p className="font-serif text-[22px] font-semibold text-ink">{chosen}</p><p className="mt-2 text-[14px] text-ink-muted">No revenue, cost or AOP has been entered for {group ? "these verticals" : "this company"} in {year.fy}.</p></CardBody></Card> : <>
      {/* What is seen without scrolling: the window less the top bar and the margins. */}
      <div className="flex min-w-0 flex-col gap-3 min-[1700px]:min-h-[calc(100vh-60px-1.75rem)]">
      <Head person={person} chosen={locked ? "" : chosen} period={period} note={ahead ? "" : sample.rev ? "Sample data" : sample.exp ? "Sample cost data" : mode === "actual" ? (at.every((i) => year.months[i].final) ? "Final" : "Provisional") : ""}>
        <b className="font-semibold text-ink">{ahead ? <>AOP revenue of <span className="whitespace-nowrap">{money(now.planRev)}</span> for {period}</> : compared ? headline(now, one ? at.map((i) => ({ name: year.months[i].label, ...months[i] })) : parts, one ? "month" : "vertical") : <>Revenue earned <span className="whitespace-nowrap">{money(now.rev)}</span>, with {ebitda(now) < 0 ? "an EBITDA loss" : "EBITDA"} of <span className="whitespace-nowrap">{money(Math.abs(ebitda(now)))}</span></>}.</b>{" "}
        {blank ? "Nothing has been posted yet; the figures shown are the AOP." : ahead ? `${at.length > 1 ? "These months have" : "This month has"} not commenced; the figures shown are the AOP.` : running ? (at.some((i) => year.months[i].state === "due") ? `The books of ${period} are not complete, so it is not compared with the AOP.` : `${period} is in progress, so it is not compared with the full-month AOP.`) : compared ? profitLine(now) : "No AOP is available for this period."}
        {waiting && ` ${waiting} ${/ to /.test(waiting) ? "have" : "has"} not closed and ${/ to /.test(waiting) ? "are" : "is"} excluded.`}{!span && due && ` ${due} will be included once revenue and cost are posted.`}
      </Head>

      <Kpis look={look} choose={setLook} now={now} end={end} base={end ? base : months} at={at} done={done} mode={mode} open={blank ? "Nothing posted yet" : "Not commenced"} />

      <div className="fm-board flex-1">
        <div className="min-w-0 [grid-area:months]"><Months look={look} months={year.months} totals={months} base={base} tried={tried} now={now} at={at} mode={mode} span={span} pick={pick} reset={span && done ? () => setSpan(null) : undefined} end={end} entered={entered} trial={trialOf} /></div>
        <div className="flex min-w-0 flex-col gap-3 [grid-area:units]">{locked ? <><div className="flex-auto">{variance(look, 6)}</div><div className="flex-auto">{variance(look === "rev" || look === "year" ? "exp" : "rev", 6)}</div></> : <><div className={few ? "" : "flex-1"}><Verticals look={look} rows={table} mode={mode} period={look === "year" ? year.fy : period} unit={one} pick={showUnit} whole={group?.name ?? (company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "Total" : team ? "All my verticals" : "All verticals")}
          days={(id) => aopDays(year.months, at, addUp(at.map((i) => byMonth(beside.filter((u) => !id || u.id === id), n)[i])).rev, byMonth(beside.filter((u) => !id || u.id === id), n).map((t) => t.planRev))?.days} /></div>{few && <div className="flex-1">{variance(look, Math.min(8, Math.max(2, 11 - table.length)))}</div>}</>}</div>
        {/* On a wide screen the what-if takes the place of the decisions while it is open. */}
        <div className={cn("min-w-0 [grid-area:decisions]", trying && "min-[1700px]:hidden")}><Decisions list={decisions} sample={!!sampleBook} show={showUnit} /></div>
        <div className={cn("min-w-0 [grid-area:path]", trying && "min-[1700px]:[grid-area:1/3/3/4]")}><Path fy={year.fy} months={year.months} totals={months} base={base} tried={look === "year" ? tried : base} end={end} trial={trialOf} on={trying} open={(v) => setLook(v ? "year" : "rev")} /></div>
        <div className="grid min-w-0 gap-3 [grid-area:mixes] sm:grid-cols-2">
          <ProductMix book={mix} note={ahead ? `Policies of ${mixTime}` : sampleBook ? "Sample policies" : undefined} />
          <CostHeads costs={accounts.map((a) => [a.name, ahead ? a.plan : a.now])} revenue={ahead ? now.planRev : now.rev} plan={ahead} />
        </div>
      </div>
      </div>

      {/* Three beside each other on a wide screen; on a smaller one the best and the weakest verticals come first. */}
      <div className={cn("grid gap-3 lg:grid-cols-2", fives && (below || states) && "min-[1700px]:grid-cols-3")}>
        {below && <div className={cn("min-w-0", fives && "max-[1699px]:order-1", !states && (fives ? "lg:max-[1699px]:col-span-2" : "lg:col-span-2"))}>{variance(look)}</div>}
        {fives && <Fives ranked={ranked} still={still} period={period} pick={showUnit} open={done < n} fy={year.fy} />}
        {states && <div className={cn("order-2 min-w-0", !below && (fives ? "lg:max-[1699px]:col-span-2" : "lg:col-span-2"))}>{states}</div>}
        <div ref={monthTable} className={cn("order-3 min-w-0 lg:col-span-2", fives && !!states !== below && "min-[1700px]:col-span-3")}><MonthTable months={months} year={year} span={span} pick={pick} /></div>
      </div>

      <AIInsightsCard page="dashboard" density="wide" context={{
        org, period, scope, revenue_inr: now.rev, expense_inr: now.exp, ebitda_inr: ebitda(now), ebitda_margin_pct: share(ebitda(now), now.rev), aop_revenue_inr: now.planRev, aop_expense_inr: now.planExp, currency: "INR",
        note: `Insurance broker MIS. Actuals and AOP cover the same months.${sample.rev ? " The revenue is SAMPLE data, not the company's books: say so." : ""}${sample.exp ? " The cost is SAMPLE data: say so." : ""}`,
      }} />
      </>}
    </div>
  );
}

/** The place in the top bar for the lists of the page. There is none while the server builds it. */
function useBar() {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => setBar(document.getElementById("bar")), []);
  return bar;
}

/** The greeting, or the vertical or company on show, and the finding in two sentences. The greeting depends on the
 *  clock, so it is filled in once the page is running. */
function Head({ person, period, note, chosen, children }: { person: string; chosen: string; period: string; /** Shown after the period. */ note?: string; children: React.ReactNode }) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  const day = part && new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <header className="flex flex-wrap items-center gap-x-7 gap-y-1 px-1 xl:min-h-[44px]">
      <h1 className="min-h-[33px] font-serif text-[27px] font-semibold leading-[1.2] text-ink">{chosen || (part && `${part}, ${person}`)}</h1>
      <p className="min-w-[min(100%,440px)] flex-1 text-[15px] leading-snug text-ink-muted max-xl:order-last max-xl:basis-full">{children}</p>
      <p className="text-[13.5px] text-ink-subtle xl:ml-auto">{day && [day, period, note].filter(Boolean).join(" · ")}</p>
    </header>
  );
}

function States({ book, time, money, sample }: { book: Book; time: string; money: (v: number) => string; sample?: boolean }) {
  const states = added(book, "state");
  return (
    <Card className="h-full">
      <CardHeader title="Revenue by state" right={<span className="flex items-center gap-3 text-[12.5px] text-ink-subtle">{sample && "Sample policies, "}{sample ? time : time[0]?.toUpperCase() + time.slice(1)}<Link href="/sales-map" className="font-semibold text-navy hover:underline">View map</Link></span>} />
      <CardBody><StatesMap states={states} money={money} /></CardBody>
    </Card>
  );
}

function MonthTable({ months, year, span, pick }: { months: Totals[]; year: Year; span: Span | null; pick: (i: number, extend?: boolean) => void }) {
  const cur = useCurrency(), all = addUp(months), rows: { label: string; of: (t: Totals, i?: number) => React.ReactNode; strong?: boolean }[] = [
    { label: "Actual revenue", of: (t) => <Money v={t.rev} bare />, strong: true },
    { label: "AOP revenue", of: (t) => <Money v={t.planRev} bare /> },
    { label: "Cost", of: (t) => <Money v={t.exp} bare /> },
    { label: "AOP cost", of: (t) => <Money v={t.planExp} bare /> },
    { label: "EBITDA", of: (t) => <Money v={ebitda(t)} bare />, strong: true },
    { label: "EBITDA margin", of: (t) => (t.rev > 0 ? percent(share(ebitda(t), t.rev)) : "—") },
  ];
  const partial = year.months.filter((m) => m.state === "running" || m.state === "due"), posted = (i: number) => months[i].rev !== 0 || months[i].exp !== 0;
  const nothing = (i: number) => year.months[i].state !== "done" && !posted(i), some = year.months.some((m, i) => partial.includes(m) && posted(i)), many = partial.length > 1;
  const on = (i: number) => !!span && i >= span[0] && i <= span[1];
  return (
    <Card>
      <CardHeader title={`${year.fy}, month by month`} right={<span className="text-[12.5px] text-ink-subtle">{unitOf(cur)}</span>} />
      <div className="overflow-x-auto">
        <table className="fm-table whitespace-nowrap">
          <thead><tr><th className="left-0 !pl-5">Figure</th>{year.months.map((m, i) => <th key={m.label} className="r !px-2"><button onClick={(e) => pick(i, e.shiftKey)} aria-pressed={on(i)} className={cn("hover:underline", on(i) && "underline")}>{m.label}</button></th>)}<th className="r sticky right-0 z-[4]">Year</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.strong ? "font-semibold" : ""}>
                <td className="sticky left-0 z-[1] bg-card !pl-5 text-[13.5px] text-ink">{r.label}</td>
                {months.map((m, i) => <td key={i} className={cn("r !px-2", on(i) && "bg-navy/[0.09]", !r.strong && "text-ink-muted")}>{nothing(i) && !r.label.startsWith("AOP") ? "—" : r.of(m)}</td>)}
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
