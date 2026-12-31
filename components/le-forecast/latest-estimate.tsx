"use client";

import { useRef, useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useGroupings, useTeamName } from "@/components/shell/org-context";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import ExportButtons from "@/components/ui/export-buttons";
import Stat from "@/components/ui/stat";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { accuracyOf, addUp, costLines, ebitda, enteredMonths, expected, planEbitda, share, spanLabel, type Totals, type UnitYear, type Year } from "@/lib/dashboard-year";
import { axisTick, gridStroke, tooltipCursor, tooltipStyle } from "@/lib/ui/chart-theme";
import { groupAt } from "@/lib/groups";
import { scopeIds, scopeName } from "@/lib/scope";
import { cn } from "@/lib/utils";

/** The full year, month by month: actual for the months that are posted, the Latest Estimate
 *  for the rest. The rule is lib/estimate.ts, the same one the dashboard and the P&L use. */
export default function LatestEstimate({ year, verticals, companies, locked, children }: {
  year: Year; verticals: FilterVertical[]; companies: FilterCompany[]; /** A Business Head's own vertical. */ locked: boolean;
  /** Where a Business Head enters the months still open. */ children?: ReactNode;
}) {
  const cur = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, cur);
  const [unit, setUnit] = useState(""), [company, setCompany] = useState(""), groupings = useGroupings(), all = useTeamName() ?? "All verticals";
  const monthTable = useRef<HTMLDivElement>(null), plTable = useRef<HTMLDivElement>(null);

  const n = year.months.length, done = year.months.filter((m) => m.state === "done").length;
  if (!n) return <Card><CardBody className="py-14 text-center text-[14px] text-ink-muted">The fiscal periods for this year have not been set up.</CardBody></Card>;

  const names = new Map(verticals.map((v) => [v.id, v.name]));
  const ids = scopeIds(verticals, company, unit, groupings), units = year.units.filter((u) => !ids || ids.includes(u.id ?? ""));
  const scope = ids ? scopeName(verticals, companies, company, unit, groupings) : locked ? verticals[0]?.name ?? "" : all;
  const months = units.length ? expected(units, done) : year.months.map(() => addUp([])), full = addUp(months), actual = addUp(months.slice(0, done)), open = addUp(months.slice(done));
  const { entered, of } = enteredMonths(units, done), costs = costLines(year.costs, units, done);
  const actualSpan = done ? spanLabel(year.months, [0, done - 1]) : "", openSpan = done < n ? spanLabel(year.months, [done, n - 1]) : "";
  const against = (v: number, aop: number) => {
    if (aop <= 0) return "No AOP to compare with";
    const d = share(v - aop, aop);
    return <span className={cn("font-semibold", d >= 0 ? "text-edgreen" : "text-edred")}>{Math.abs(d).toFixed(1)}% {d >= 0 ? "above" : "below"} AOP</span>;
  };

  // One line for each vertical, largest first; the parts add up to the total.
  const rows = units
    .map((u) => ({ u, name: u.id ? names.get(u.id) ?? "Closed vertical" : "Not assigned", months: expected([u], done), exact: accuracyOf(u, done) }))
    .map((r) => ({ ...r, full: addUp(r.months) }))
    .filter((r) => Math.abs(r.full.rev) >= 1 || r.full.planRev >= 1)
    .sort((a, b) => b.full.rev - a.full.rev);
  const measured = rows.some((r) => r.exact), group = groupAt(groupings, unit), many = !locked && (!unit || !!group);

  const sum = (v: number[], from: number, to: number) => v.slice(from, to).reduce((t, x) => t + x, 0);
  const lines: { name: string; actual: number; open: number; aop: number; strong?: boolean; cost?: boolean }[] = [
    { name: "Revenue", actual: actual.rev, open: open.rev, aop: full.planRev, strong: true },
    ...costs.map((c) => ({ name: c.name, actual: sum(c.v, 0, done), open: sum(c.v, done, n), aop: sum(c.plan, 0, n), cost: true })),
    { name: "Total cost", actual: actual.exp, open: open.exp, aop: full.planExp, strong: true, cost: true },
    { name: "EBITDA", actual: ebitda(actual), open: ebitda(open), aop: planEbitda(full), strong: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!locked && <CompanyVerticalFilter companies={companies} verticals={verticals} value={unit} company={company} onChange={setUnit} onCompanyChange={setCompany} compact />}
        <div className="flex-1" />
        <Key className="bg-card">Actual</Key>
        <Key className={OPEN}>Latest Estimate</Key>
        <Key className={TYPED}>Entered by the Business Head</Key>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat big label={`Latest Estimate revenue, ${year.fy}`} value={money(full.rev)} sub={against(full.rev, full.planRev)} />
        <Stat big label={`Latest Estimate EBITDA, ${year.fy}`} value={money(ebitda(full))} tone="green" sub={against(ebitda(full), planEbitda(full))} />
        <Stat big label={done ? `Actual revenue, ${actualSpan}` : "Actual revenue"} value={money(actual.rev)} sub={done ? against(actual.rev, actual.planRev) : "No month has been posted yet"} />
        <Stat big label={openSpan ? `Estimated revenue, ${openSpan}` : "Estimated revenue"} value={money(open.rev)}
          sub={done === n ? "Every month is actual" : entered ? `${entered} of ${of} vertical months entered by Business Heads; the rest at the achievement so far` : done ? "At the AOP achievement so far" : "At the AOP until a month is posted"} />
      </div>

      {children}

      <Card>
        <CardHeader title={`Revenue by month, ${scope}`} right={<ExportButtons reportName={`Latest Estimate ${scope} ${year.fy}`} containerRef={monthTable} />} />
        <CardBody className="p-0">
          <div ref={monthTable} className="max-h-[72vh] overflow-auto">
            <table className="fm-table fm-sheet whitespace-nowrap">
              <thead>
                <tr>
                  <th className="pin">{many ? "Vertical" : "Line"}</th>
                  {year.months.map((m, i) => <th key={m.label} className="r"><span className="whitespace-nowrap">{m.label}</span>{i >= done && <span className="block whitespace-nowrap text-[11px] font-normal text-ink-muted">{m.state === "running" ? "in progress" : m.state === "due" ? "not posted yet" : "estimate"}</span>}</th>)}
                  <th className="r">Full year</th><th className="r">AOP</th><th className="r">Difference</th><th className="r">%</th>
                  {many && measured && <th className="r" title="How far the estimates entered by the Business Head were from the actual of those months">Past estimates</th>}
                </tr>
              </thead>
              <tbody>
                <MonthRow name={group ? `${group.name} Total` : many ? all : "Revenue"} strong v={months.map((m) => m.rev)} aop={full.planRev} done={done} money={money} extra={many && measured} />
                {many && rows.map((r) => <MonthRow key={r.u.id ?? "none"} name={r.name} v={r.months.map((m) => m.rev)} typed={r.u.typed} aop={r.full.planRev} done={done} money={money} extra={measured} exact={r.exact} />)}
                {!many && units.length === 1 && units[0].typed?.some((v, i) => i < done && v !== null) && <Earlier u={units[0]} done={done} money={money} />}
                <MonthRow name="AOP revenue" v={months.map((m) => m.planRev)} done={0} money={money} plain extra={many && measured} />
                <MonthRow name="Cost" v={months.map((m) => m.exp)} aop={full.planExp} cost done={done} money={money} extra={many && measured} />
                <MonthRow name="EBITDA" strong v={months.map(ebitda)} aop={planEbitda(full)} done={done} money={money} extra={many && measured} />
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          <CardHeader title="Revenue against AOP by month" />
          <CardBody className="pb-3 pt-4"><Chart months={months} labels={year.months.map((m) => m.label)} done={done} money={money} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Full-year P&L against AOP" right={<ExportButtons reportName={`Latest Estimate P&L ${scope} ${year.fy}`} containerRef={plTable} />} />
          <CardBody className="p-0">
            <div ref={plTable} className="overflow-x-auto">
              <table className="fm-table fm-sheet whitespace-nowrap">
                <thead><tr><th className="pin">Line</th><th className="r">Actual{done > 0 && <Span>{actualSpan}</Span>}</th><th className="r">Estimate{openSpan && <Span>{openSpan}</Span>}</th><th className="r">Latest Estimate</th><th className="r">AOP</th><th className="r">Difference</th><th className="r">%</th></tr></thead>
                <tbody>
                  {lines.map((l) => {
                    const year = l.actual + l.open, gap = year - l.aop, good = l.cost ? gap <= 0 : gap >= 0;
                    return (
                      <tr key={l.name} className={l.strong ? "font-semibold" : ""}>
                        <td className={cn("pin", l.strong ? "text-ink" : "text-ink-muted")}>{l.name}</td>
                        <td className="r">{money(l.actual)}</td><td className={cn("r", OPEN)}>{money(l.open)}</td><td className="r">{money(year)}</td><td className="r text-ink-muted">{l.aop ? money(l.aop) : "—"}</td>
                        <Gap gap={gap} aop={l.aop} good={good} money={money} />
                      </tr>
                    );
                  })}
                  <tr>
                    <td className="pin text-ink-muted">EBITDA margin</td>
                    <td className="r">{pct(ebitda(actual), actual.rev)}</td><td className={cn("r", OPEN)}>{pct(ebitda(open), open.rev)}</td><td className="r">{pct(ebitda(full), full.rev)}</td><td className="r text-ink-muted">{pct(planEbitda(full), full.planRev)}</td><td /><td />
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>

      <AIInsightsCard page="le-forecast" density="wide" context={{
        scope, year: year.fy, months_ended: done, months_entered_by_business_heads: entered,
        latest_estimate_revenue: Math.round(full.rev), aop_revenue: Math.round(full.planRev), latest_estimate_ebitda: Math.round(ebitda(full)), aop_ebitda: Math.round(planEbitda(full)),
        furthest_below_aop: [...rows].filter((r) => r.full.planRev > 0).sort((a, b) => a.full.rev / a.full.planRev - b.full.rev / b.full.planRev).slice(0, 3).map((r) => ({ vertical: r.name, percent_of_aop: Math.round(share(r.full.rev, r.full.planRev)) })),
        note: "Rupees. A month still open is the Business Head's own estimate where entered, otherwise its AOP at the achievement of the vertical so far.",
      }} />
    </div>
  );
}

const OPEN = "bg-edgreen/10", TYPED = "bg-gold/20";
const Span = ({ children }: { children: ReactNode }) => <span className="block text-[11px] font-normal text-ink-muted">{children}</span>;
const pct = (part: number, whole: number) => (whole > 0 ? `${share(part, whole).toFixed(1)}%` : "—");
const Key = ({ className, children }: { className: string; children: ReactNode }) => <span className="flex items-center gap-1.5 text-[12px] text-ink-muted"><i className={cn("h-3 w-4 rounded-sm ring-1 ring-inset ring-ink-subtle/60", className)} />{children}</span>;

function Gap({ gap, aop, good, money }: { gap: number; aop: number; good: boolean; money: (v: number) => string }) {
  if (!aop) return <><td className="r">—</td><td className="r">—</td></>;
  const tone = Math.abs(gap) < 1 ? "" : good ? "text-edgreen" : "text-edred";
  return <><td className={cn("r", tone)}>{gap > 0 ? "+" : ""}{money(gap)}</td><td className={cn("r", tone)}>{gap > 0 ? "+" : ""}{((gap / Math.abs(aop)) * 100).toFixed(1)}%</td></>;
}

function MonthRow({ name, v, typed, aop, done, money, strong, cost, plain, extra, exact }: {
  name: string; v: number[]; typed?: (number | null)[]; aop?: number; done: number; money: (v: number) => string; strong?: boolean; cost?: boolean; /** Not an estimate: no shading. */ plain?: boolean; extra?: boolean; exact?: { months: number; off: number } | null;
}) {
  const full = v.reduce((t, x) => t + x, 0), gap = full - (aop ?? 0);
  return (
    <tr className={strong ? "font-semibold" : ""}>
      <td className={cn("pin", plain ? "text-ink-muted" : "text-ink")}>{name}</td>
      {v.map((x, i) => <td key={i} className={cn("r", plain ? "text-ink-muted" : i >= done && (typed?.[i] != null ? TYPED : OPEN))} title={i >= done && typed?.[i] != null ? "Entered by the Business Head" : undefined}>{money(x)}</td>)}
      <td className={cn("r font-semibold", plain && "text-ink-muted")}>{money(full)}</td>
      {plain ? <><td /><td /><td /></> : <><td className="r text-ink-muted">{aop ? money(aop) : "—"}</td><Gap gap={gap} aop={aop ?? 0} good={cost ? gap <= 0 : gap >= 0} money={money} /></>}
      {extra && <td className="r text-ink-muted">{exact ? `${exact.off.toFixed(1)}% off, ${exact.months} ${exact.months > 1 ? "months" : "month"}` : "—"}</td>}
    </tr>
  );
}

/** What was estimated for the months that have since ended, under their actual. */
function Earlier({ u, done, money }: { u: UnitYear; done: number; money: (v: number) => string }) {
  const off = accuracyOf(u, done);
  return (
    <tr className="text-ink-muted">
      <td className="pin">Estimated before the month ended</td>
      {u.rev.map((_, i) => <td key={i} className="r">{i < done && u.typed?.[i] != null ? money(u.typed[i]!) : ""}</td>)}
      <td colSpan={4} className="r">{off ? `${off.off.toFixed(1)}% away from the actual` : ""}</td>
    </tr>
  );
}

function Chart({ months, labels, done, money }: { months: Totals[]; labels: string[]; done: number; money: (v: number) => string }) {
  const data = months.map((m, i) => ({ month: labels[i].split(" ")[0], label: labels[i], actual: i < done ? m.rev : null, open: i >= done ? m.rev : null, aop: m.planRev }));
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: "var(--navy-3)" }} />Actual</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: "var(--navy-3)", opacity: 0.4 }} />Latest Estimate</span>
        <span className="flex items-center gap-1.5"><i className="w-4 border-t-2 border-dashed" style={{ borderColor: "var(--text-3)" }} />AOP</span>
      </div>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} barGap={0}>
            <CartesianGrid stroke={gridStroke} vertical={false} />
            <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={78} tickFormatter={(v) => money(v).replace(/\.\d+/, "")} />
            <Tooltip cursor={tooltipCursor} contentStyle={tooltipStyle} labelFormatter={(_l, x) => x?.[0]?.payload?.label ?? ""} formatter={(v: number) => money(v)} />
            <Bar dataKey="actual" stackId="r" name="Actual" fill="var(--navy-3)" radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
            <Bar dataKey="open" stackId="r" name="Latest Estimate" fill="var(--navy-3)" fillOpacity={0.4} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
            <Line dataKey="aop" name="AOP" stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
