"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import YearDial from "@/components/dashboard/year-dial";
import StatesMap from "@/components/dashboard/states-map";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { addUp, byMonth, kept, outlook, planKept, share, type Totals, type Year } from "@/lib/dashboard-year";
import { axisTick, gridStroke, tooltipStyle } from "@/lib/ui/chart-theme";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** Revenue by line of business and by state, for each vertical, over the last year. */
export type Book = { unit: string; product: string | null; state: string | null; revenue: number }[];

/** The dashboard. The dial picks the month, the two lists pick the part of the business,
 *  and every figure on the page follows. Nothing is fetched again. */
export default function Cockpit({ year, book, verticals, companies, locked, person, org, tasks }: {
  year: Year; book: Book; verticals: FilterVertical[]; companies: FilterCompany[]; locked: boolean; person: string; org: string; tasks: Task[];
}) {
  const cur = useCurrency();
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const [unit, setUnit] = useState(locked ? verticals[0]?.id ?? "" : "");
  const [company, setCompany] = useState("");
  const done = year.months.filter((m) => m.state === "done").length;
  // Before the first month has ended there is no year to date: open on the month itself.
  const [chosen, setChosen] = useState<number | null>(done ? null : 0);
  const monthTable = useRef<HTMLDivElement>(null);

  const names = useMemo(() => new Map(verticals.map((v) => [v.id, v.name])), [verticals]);
  const inScope = (id: string | null) => (unit ? id === unit : company ? verticals.some((v) => v.id === id && v.company_id === company) : true);
  const units = year.units.filter((u) => inScope(u.id));
  const months = byMonth(units, year.months.length);
  const span = chosen === null ? Array.from({ length: done }, (_, i) => i) : [chosen];
  const now = addUp(span.map((i) => months[i]));
  const ahead = chosen !== null && year.months[chosen]?.state === "ahead", running = chosen !== null && year.months[chosen]?.state === "running";
  const first = year.months[0]?.label ?? "", last = year.months[done - 1]?.label ?? "";
  const period = chosen !== null ? year.months[chosen]?.label : done > 1 ? `${first.split(" ")[0]} to ${last}` : last;
  const scope = unit ? names.get(unit) ?? "" : company ? companies.find((c) => c.id === company)?.short_code || companies.find((c) => c.id === company)?.name || "" : org.split(" ")[0];
  const end = outlook(months, done);

  if (!year.months.length) return <Card><CardBody className="py-14 text-center text-[14px] text-ink-muted">The months of this year are not set up yet. Add them under Fiscal Periods.</CardBody></Card>;

  const spend = new Map<string, number>();
  for (const c of year.costs) if (inScope(c.unit)) spend.set(c.name, (spend.get(c.name) ?? 0) + span.reduce((t, i) => t + c.v[i], 0));

  // One line per vertical for the chosen months.
  const ladder = year.units
    .filter((u) => u.id && (!company || verticals.some((v) => v.id === u.id && v.company_id === company)))
    .map((u) => ({ id: u.id!, name: names.get(u.id!) ?? "Closed vertical", ...addUp(span.map((i) => byMonth([u], year.months.length)[i])) }))
    .filter((r) => r.rev || r.planRev)
    .sort((a, b) => pace(b) - pace(a));
  const byGap = [...ladder].filter((r) => r.planRev > 0).sort((a, b) => b.rev - b.planRev - (a.rev - a.planRev));

  const notes: { text: string; href?: string; detail?: string; urgent?: boolean }[] = tasks.map((t) => ({ text: t.title, detail: t.detail, href: t.href, urgent: t.urgent }));
  if (!ahead && !running && now.planRev > 0) {
    const lag = byGap[byGap.length - 1], lead = byGap[0];
    if (!unit && lag && lag.rev < lag.planRev) notes.push({ text: `${lag.name} is ${money(lag.planRev - lag.rev)} short of its AOP`, detail: `${share(lag.rev, lag.planRev).toFixed(0)}% achieved, ${period}`, href: "/aop-comparison" });
    if (!unit && lead && lead.rev > lead.planRev) notes.push({ text: `${lead.name} leads, ${money(lead.rev - lead.planRev)} ahead of its AOP`, detail: `${share(lead.rev, lead.planRev).toFixed(0)}% achieved, ${period}`, href: "/aop-comparison" });
    const costPace = share(now.exp, now.planExp), revPace = share(now.rev, now.planRev);
    if (now.planExp > 0 && costPace > revPace) notes.push({ text: "Cost is growing faster than revenue", detail: `Cost at ${costPace.toFixed(0)}% of its AOP, revenue at ${revPace.toFixed(0)}%`, href: "/cost-bridge" });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} consolidatedLabel="All verticals" compact />}
        <div className="flex-1" />
        <ExportButtons reportName={`Dashboard ${scope} ${year.fy}`} containerRef={monthTable} />
      </div>

      <section className="fm-engraved overflow-hidden rounded-[14px] text-white" style={{ background: "var(--hero-grad)", ["--engrave" as string]: "rgb(255 255 255 / 0.06)" }}>
        <div className="grid items-center gap-x-6 gap-y-2 p-4 sm:p-7 lg:grid-cols-12">
          <div className="lg:order-2 lg:col-span-5">
            <YearDial months={year.months} totals={months} chosen={chosen} onChoose={setChosen} sum={addUp(months.slice(0, done))} />
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12.5px] text-white/80">
              <Key swatch={<i className="h-3 w-2.5 rounded-sm" style={{ background: "var(--on-deep)" }} />}>Cost</Key>
              <Key swatch={<i className="h-3 w-2.5 rounded-sm" style={{ background: "#edb24d" }} />}>Kept</Key>
              <Key swatch={<i className="h-[2.5px] w-4 rounded bg-white" />}>AOP revenue</Key>
              {chosen !== null && done > 0 && <button onClick={() => setChosen(null)} className="rounded-md border border-white/35 px-2.5 py-1 font-semibold text-white hover:bg-white/10">Back to year to date</button>}
            </div>
          </div>
          <div className="lg:order-1 lg:col-span-7">
            <Hello person={person} />
            <h1 className="mt-2 max-w-[24ch] font-serif text-[30px] font-semibold leading-[1.12] sm:text-[38px]" style={{ textWrap: "balance" } as React.CSSProperties}>
              {ahead ? <>{scope} plans to earn <span className="whitespace-nowrap">{money(now.planRev)}</span> in {period}</> : <>{scope} earned <span className="whitespace-nowrap">{money(now.rev)}</span> and {kept(now) < 0 ? "lost" : "kept"} <span className="whitespace-nowrap" style={{ color: kept(now) < 0 ? "#ffab9c" : "#edb24d" }}>{money(Math.abs(kept(now)))}</span></>}
            </h1>
            <p className="mt-2 text-[14.5px] text-white/80">{ahead ? "This month has not started." : running ? `${period} so far. The month is still running, so it is not compared with a full month of AOP.` : `${period}. ${verdict(now, money)}`}</p>
            <dl className="mt-6 grid grid-cols-2 border-t border-white/20 sm:grid-cols-3">
              <Kpi label="Revenue" value={money(ahead ? now.planRev : now.rev)} now={now.rev} plan={now.planRev} quiet={ahead || running} money={money} series={months.map((m) => m.rev)} chosen={chosen} done={done} />
              <Kpi label="Cost" value={money(ahead ? now.planExp : now.exp)} now={now.exp} plan={now.planExp} quiet={ahead || running} lowerIsGood money={money} series={months.map((m) => m.exp)} chosen={chosen} done={done} />
              <Kpi label="EBITDA" value={money(ahead ? planKept(now) : kept(now))} now={kept(now)} plan={planKept(now)} quiet={ahead || running} money={money} series={months.map(kept)} chosen={chosen} done={done} />
              <Kpi label="EBITDA margin" value={`${share(ahead ? planKept(now) : kept(now), ahead ? now.planRev : now.rev).toFixed(1)}%`} now={share(kept(now), now.rev)} plan={share(planKept(now), now.planRev)} quiet={ahead || running} points money={money} series={months.map((m) => share(kept(m), m.rev))} chosen={chosen} done={done} />
              <Kpi label="AOP achieved" value={ahead || now.planRev <= 0 ? "—" : `${share(now.rev, now.planRev).toFixed(0)}%`} note={now.planRev > 0 ? `of ${money(now.planRev)} revenue` : "No AOP for these months"} money={money} />
              <Kpi label="Year-end outlook" value={end ? money(end.rev) : "—"} note={end ? `${share(end.rev, end.planRev).toFixed(0)}% of the full-year AOP, at this pace` : "Shown once a month has ended"} money={money} />
            </dl>
          </div>
        </div>
      </section>

      {!ahead && now.rev > 0 && <Rupees revenue={now.rev} spend={spend} period={period ?? ""} money={money} />}

      <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Needs your attention" />
            {notes.length ? (
              <ul className="divide-y divide-[var(--border-2)]">
                {notes.map((n) => (
                  <li key={n.text}><Link href={n.href ?? "#"} className="group flex items-center gap-3 px-5 py-3 hover:bg-navy/[0.05]">
                    <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-ink">{n.text}</span>{n.detail && <span className={cn("block text-[12.5px]", n.urgent ? "font-semibold text-edred" : "text-ink-subtle")}>{n.detail}</span>}</span>
                    <ArrowRight className="h-4 w-4 flex-shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link></li>
                ))}
              </ul>
            ) : <CardBody className="text-[13.5px] text-ink-muted">Nothing is waiting for you.</CardBody>}
          </Card>
          <Road months={months} labels={year.months.map((m) => m.label)} done={done} end={end} money={money} />
      </div>

      <Products book={book.filter((b) => inScope(b.unit))} money={money} map={!locked} />

      <div ref={monthTable}><MonthTable months={months} year={year} chosen={chosen} pick={(i) => setChosen(i === chosen ? null : i)} /></div>

      <AIInsightsCard page="dashboard" density="wide" context={{
        org, period, scope, revenue_inr: now.rev, expense_inr: now.exp, ebitda_inr: kept(now), ebitda_margin_pct: share(kept(now), now.rev), aop_revenue_inr: now.planRev, aop_expense_inr: now.planExp, currency: "INR",
        note: "Insurance broker MIS. Actuals and AOP cover the same months.",
      }} />

      {!locked && ladder.length > 1 && (
        <Card>
          <CardHeader title="Verticals against AOP" right={unit ? <button onClick={() => setUnit("")} className="text-[12.5px] font-semibold text-navy hover:underline">Show all verticals</button> : <span className="text-[12.5px] text-ink-subtle">{period}</span>} />
          <Ladder rows={ladder} unit={unit} pick={(id) => setUnit(id === unit ? "" : id)} />
        </Card>
      )}
    </div>
  );
}

/** Revenue as a share of AOP. A vertical without an AOP goes last. */
const pace = (t: Totals) => (t.planRev > 0 ? share(t.rev, t.planRev) : -1);

function verdict(t: Totals, money: (v: number) => string) {
  if (t.planRev <= 0) return "There is no AOP for these months.";
  const r = t.rev - t.planRev, k = kept(t) - planKept(t);
  return `Revenue is ${money(Math.abs(r))} ${r >= 0 ? "ahead of" : "short of"} AOP, and EBITDA is ${money(Math.abs(k))} ${k >= 0 ? "ahead" : "short"}.`;
}
const Key = ({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) => <span className="inline-flex items-center gap-1.5">{swatch}{children}</span>;

/** The greeting depends on the clock, so it is filled in once the page is running. */
function Hello({ person }: { person: string }) {
  const [part, setPart] = useState("");
  useEffect(() => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); setPart(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"); }, []);
  return <p className="min-h-[21px] text-[14.5px] font-medium text-white/80">{part && `${part}, ${person.split(" ")[0]}`}</p>;
}

function Kpi({ label, value, now, plan, quiet, lowerIsGood, points, note, money, series, chosen, done }: {
  label: string; value: string; now?: number; plan?: number; quiet?: boolean; lowerIsGood?: boolean; points?: boolean; note?: string;
  money: (v: number) => string; series?: number[]; chosen?: number | null; done?: number;
}) {
  const gap = now !== undefined && plan !== undefined ? now - plan : 0, up = gap >= 0, good = up !== !!lowerIsGood;
  const shown = series?.slice(0, Math.max(done ?? 0, (chosen ?? -1) + 1)) ?? [], top = Math.max(1e-9, ...shown.map(Math.abs));
  return (
    <div className="border-b border-white/20 py-3.5 pr-4 sm:[&:not(:nth-child(3n+1))]:border-l sm:[&:not(:nth-child(3n+1))]:pl-5 max-sm:[&:nth-child(2n)]:border-l max-sm:[&:nth-child(2n)]:pl-4">
      <dt className="text-[13px] font-medium text-white/80">{label}</dt>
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
          {shown.map((v, i) => <i key={i} className="w-2 rounded-t-[2px]" style={{ height: `${Math.max(6, (Math.abs(v) / top) * 100)}%`, background: v < 0 ? "#ffab9c" : "var(--on-deep)", opacity: chosen === null || chosen === i ? 0.95 : 0.35 }} />)}
        </dd>
      )}
    </div>
  );
}

/** Of every hundred rupees earned: who it went to, and what was left. */
function Rupees({ revenue, spend, period, money }: { revenue: number; spend: Map<string, number>; period: string; money: (v: number) => string }) {
  const all = [...spend].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const parts = all.length > 7 ? [...all.slice(0, 6), ["Other costs", all.slice(6).reduce((t, [, v]) => t + v, 0)] as [string, number]] : all;
  const cost = [...spend.values()].reduce((t, v) => t + v, 0), left = revenue - cost, whole = Math.max(revenue, cost);
  if (!parts.length) return null;
  const tone = (i: number) => `color-mix(in oklab, var(--ramp) ${Math.round((i / Math.max(1, parts.length - 1)) * 100)}%, var(--navy))`;
  const cells = [...parts.map(([name, v], i) => ({ name, v, bg: tone(i) })), ...(left > 0 ? [{ name: "Kept", v: left, bg: "var(--gain)" }] : [])];
  return (
    <Card>
      <CardHeader title="Where every ₹100 goes" right={<span className="text-[12.5px] text-ink-subtle">{period}</span>} />
      <CardBody>
        {left < 0 && <p className="mb-3 text-[13.5px] font-semibold text-edred">₹{((cost / revenue) * 100).toFixed(0)} was spent for every ₹100 earned.</p>}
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
        <thead><tr><th>Vertical</th><th className="r">Revenue</th><th className="r">AOP achieved</th><th style={{ minWidth: 190 }}>{behind ? "Behind or ahead of AOP" : "Ahead of AOP"}</th><th className="r">Margin</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const gap = r.rev - r.planRev, w = (Math.abs(off(r)) / wide) * (behind ? 50 : 100);
            return (
              <tr key={r.id} className={cn(unit === r.id && "bg-navy/[0.09]")}>
                <td><button onClick={() => pick(r.id)} aria-pressed={unit === r.id} className="text-left text-[13.5px] font-semibold text-ink hover:underline">{r.name}</button></td>
                <td className="r"><Money v={r.rev} /></td>
                <td className="r">{r.planRev > 0 ? `${share(r.rev, r.planRev).toFixed(0)}%` : "No AOP"}</td>
                <td>
                  <div className="flex items-center gap-2">
                    <div className="relative h-3 flex-1" aria-hidden>
                      {behind && <i className="absolute inset-y-[-4px] left-1/2 w-px bg-[var(--border)]" />}
                      <i className="absolute inset-y-0 rounded-[3px]" style={{ width: `${Math.max(w, 0.8)}%`, background: gap >= 0 ? "var(--navy-3)" : "var(--red)", ...(behind ? (gap >= 0 ? { left: "50%" } : { right: "50%" }) : { left: 0 }) }} />
                    </div>
                    <span className="w-[92px] text-right font-mono text-[12.5px] text-ink-muted"><Money v={gap} plus /></span>
                  </div>
                </td>
                <td className="r">{share(kept(r), r.rev).toFixed(1)}%</td>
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
      <CardHeader title={`On the way to ${money(p)}`} />
      <CardBody className="pb-3 pt-4">
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
          <Key swatch={<i className="h-[3px] w-4 rounded" style={{ background: "var(--navy-3)" }} />}>Revenue so far</Key>
          {end && <Key swatch={<i className="w-4 border-t-2 border-dotted" style={{ borderColor: "var(--navy-3)" }} />}>At this pace</Key>}
          <Key swatch={<i className="w-4 border-t-2 border-dashed" style={{ borderColor: "var(--text-3)" }} />}>AOP</Key>
        </div>
        <div className="h-[210px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} interval="preserveStartEnd" />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={78} tickFormatter={(v) => money(v).replace(/\.\d+/, "")} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(_l, x) => x?.[0]?.payload?.label ?? ""} formatter={(v: number) => money(v)} />
              <Area dataKey="actual" name="Revenue so far" stroke="var(--navy-3)" strokeWidth={2.5} fill="var(--navy-3)" fillOpacity={0.12} isAnimationActive={false} />
              <Line dataKey="pace" name="At this pace" stroke="var(--navy-3)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" dot={false} isAnimationActive={false} />
              <Line dataKey="aop" name="AOP" stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </CardBody>
    </Card>
  );
}

function Products({ book, money, map }: { book: Book; money: (v: number) => string; map: boolean }) {
  const sum = (k: "product" | "state") => {
    const m = new Map<string, number>();
    for (const b of book) if (b[k]) m.set(b[k]!, (m.get(b[k]!) ?? 0) + b.revenue);
    return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  };
  const products = sum("product"), states = sum("state"), total = products.reduce((t, [, v]) => t + v, 0);
  if (!products.length) return null;
  const top = products.slice(0, 8), rest = products.slice(8).reduce((t, [, v]) => t + v, 0), rows = rest > 0 ? [...top, ["Other lines", rest] as [string, number]] : top;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className={map && states.length ? "" : "lg:col-span-2"}>
        <CardHeader title="Revenue by line of business" right={<span className="text-[12.5px] text-ink-subtle">Last 12 months</span>} />
        <CardBody className="space-y-2.5">
          {rows.map(([name, v]) => (
            <div key={name} className="grid grid-cols-[minmax(88px,30%)_1fr_auto] items-center gap-3 text-[13px]">
              <span className="truncate text-ink" title={name}>{name}</span>
              <span className="h-3" aria-hidden><i className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(0.8, (v / rows[0][1]) * 100)}%`, background: name === "Other lines" ? "var(--text-3)" : "var(--navy-3)" }} /></span>
              <span className="text-right font-mono text-ink">{money(v)} <span className="inline-block w-[42px] text-ink-subtle">{share(v, total).toFixed(0)}%</span></span>
            </div>
          ))}
        </CardBody>
      </Card>
      {map && states.length > 0 && (
        <Card>
          <CardHeader title="Revenue by state" right={<Link href="/sales-map" className="text-[12.5px] font-semibold text-navy hover:underline">Open the map</Link>} />
          <CardBody><StatesMap states={states} money={money} /></CardBody>
        </Card>
      )}
    </div>
  );
}

function MonthTable({ months, year, chosen, pick }: { months: Totals[]; year: Year; chosen: number | null; pick: (i: number) => void }) {
  const all = addUp(months), rows: { label: string; of: (t: Totals, i?: number) => React.ReactNode; strong?: boolean }[] = [
    { label: "Revenue", of: (t) => <Money v={t.rev} />, strong: true },
    { label: "AOP revenue", of: (t) => <Money v={t.planRev} /> },
    { label: "Cost", of: (t) => <Money v={t.exp} /> },
    { label: "AOP cost", of: (t) => <Money v={t.planExp} /> },
    { label: "EBITDA", of: (t) => <Money v={kept(t)} />, strong: true },
    { label: "EBITDA margin", of: (t) => (t.rev > 0 ? `${share(kept(t), t.rev).toFixed(1)}%` : "—") },
  ];
  const later = (i: number) => year.months[i].state === "ahead";
  return (
    <Card>
      <CardHeader title={`${year.fy}, month by month`} />
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead><tr><th className="sticky left-0 z-[4]">Figure</th>{year.months.map((m, i) => <th key={m.label} className="r"><button onClick={() => pick(i)} aria-pressed={chosen === i} className={cn("hover:underline", chosen === i && "underline")}>{m.label}</button></th>)}<th className="r sticky right-0 z-[4]">Year</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.strong ? "font-semibold" : ""}>
                <td className="sticky left-0 z-[1] whitespace-nowrap bg-card text-[13px] text-ink">{r.label}</td>
                {months.map((m, i) => <td key={i} className={cn("r", chosen === i && "bg-navy/[0.09]", !r.strong && "text-ink-muted")}>{later(i) && !r.label.startsWith("AOP") ? "—" : r.of(m)}</td>)}
                <td className="r sticky right-0 z-[1] border-l border-[var(--border)] bg-card font-semibold">{r.of(all)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {year.months.some((m) => m.state === "running") && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">{year.months.find((m) => m.state === "running")!.label} is still running. The Year column counts it for revenue and cost, and the full twelve months for the AOP.</p>}
    </Card>
  );
}
