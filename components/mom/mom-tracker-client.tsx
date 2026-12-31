"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import MoMTrendChart from "@/components/mom/mom-trend-chart";
import MoMDetailedPL from "@/components/mom/mom-detailed-pl";
import { useGroupings } from "@/components/shell/org-context";
import CompanyVerticalFilter, { type FilterCompany, type FilterVertical } from "@/components/ui/company-vertical-filter";
import { spanLabel, type UnitYear, type YearMonth } from "@/lib/dashboard-year";
import { doneMonths, payOver, type MomAccount } from "@/lib/mom";
import { POOL_PCT, type Tier } from "@/lib/vpb/tiers";
import { scopeIds } from "@/lib/scope";
import { cn } from "@/lib/utils";

/** What to say of a month that does not count to date. */
const MONTH_NOTE: Record<YearMonth["state"], string> = { done: "", running: "In progress", due: "Not posted yet", ahead: "Upcoming" };
const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);
const rate = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export default function MoMTrackerClient({ months, accounts, note, units, tiers, bus, companies, vertical, company, lockVertical }: {
  months: YearMonth[];
  /** The accounts and the verticals of the scope chosen below. */
  accounts: MomAccount[]; units: UnitYear[];
  /** Where the non payroll cost comes from, once Finance has frozen a month. */ note: string;
  tiers: Tier[];
  bus: FilterVertical[]; companies: FilterCompany[];
  /** "" when there is none: every vertical, every company. `vertical` may also be a group of them. */
  vertical: string; company: string;
  lockVertical: boolean;
}) {
  const currency = useCurrency(), money = (v: number) => formatCurrencyLakhs(v, currency), router = useRouter();
  const [picked, setPicked] = useState<number | null>(null);
  const wanted = useRef(company), groupings = useGroupings();
  const go = (c: string, v: string) => {
    wanted.current = c;
    const q = new URLSearchParams([["company", c], ...(v ? [["bu", v]] : [])]);
    router.push(`/mom?${q}`, { scroll: false });
  };

  const short = (i: number) => months[i].label.split(" ")[0], done = doneMonths(months), begun = months.flatMap((m, i) => (m.state === "ahead" ? [] : [i]));
  const sum = (type: MomAccount["type"], side: "actual" | "aop", i: number) => accounts.filter((a) => a.type === type).reduce((t, a) => t + a[side][i], 0);
  const points = (type: MomAccount["type"]) => months.map((m, i) => ({ month: short(i), actual: m.state === "ahead" ? null : sum(type, "actual", i), aop: sum(type, "aop", i) || null }));

  const rows = (picked === null ? begun : [picked]).map((i) => ({ name: short(i), note: MONTH_NOTE[months[i].state], pay: months[i].state === "done" ? payOver(units, [i], tiers) : null }));
  const toDate = picked === null && done.length > 0 ? { name: `Year to date, ${spanLabel(months, [done[0], done[done.length - 1]])}`, note: "", pay: payOver(units, done, tiers) } : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="py-3">
          <CompanyVerticalFilter
            companies={companies}
            verticals={bus}
            value={vertical}
            company={company}
            onChange={(v) => go(wanted.current, v)}
            onCompanyChange={(c) => { const ids = vertical ? scopeIds(bus, c, vertical, groupings) ?? [] : []; go(c, bus.some((b) => ids.includes(b.id) && (!c || b.company_id === c)) ? vertical : ""); }}
            consolidatedLabel="Consolidated"
            disabled={lockVertical}
          />
        </CardBody>
      </Card>

      <MoMDetailedPL months={months} accounts={accounts} note={note} />

      <MoMTrendChart revenue={points("revenue")} expense={points("expense")} />

      {/* Variable pay: the months chosen here apply to the table below them */}
      <Card>
        <CardBody className="py-3 flex items-center gap-2 flex-wrap">
          <span className="text-[12px] font-semibold text-ink-subtle mr-1">Variable pay for</span>
          {[null, ...begun].map((i) => (
            <button
              key={i ?? "all"}
              type="button"
              aria-pressed={picked === i}
              onClick={() => setPicked(i)}
              className={cn("px-3.5 py-1.5 rounded-full text-[12px] font-semibold border-2 transition", picked === i ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy hover:text-navy")}
            >
              {i === null ? "All months" : short(i)}
            </button>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Variable Pay (VPB), month by month" />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="r">Revenue</th>
                  <th className="r">Revenue AOP</th>
                  <th className="r">Revenue %</th>
                  <th className="r">EBITDA</th>
                  <th className="r">EBITDA AOP</th>
                  <th className="r">EBITDA %</th>
                  <th className="r">Avg %</th>
                  <th>Tier</th>
                  <th className="r">VPB %</th>
                  <th className="r">Pool</th>
                  <th className="r">Earned</th>
                </tr>
              </thead>
              <tbody>
                {!rows.length && <tr><td colSpan={12} className="py-8 text-center text-[13px] text-ink-muted">The year has not begun.</td></tr>}
                {[...rows, ...(toDate ? [toDate] : [])].map((r) => {
                  const p = r.pay, total = r === toDate;
                  if (!p) return <tr key={r.name}><td className="font-semibold text-ink-muted">{r.name}</td><td colSpan={11} className="text-[12px] text-ink-subtle">{r.note}</td></tr>;
                  const revPct = rate(p.revenue, p.revAOP), ebitdaAOP = p.revAOP - p.expAOP, ebitdaPct = rate(p.revenue - p.expense, ebitdaAOP);
                  return (
                    <tr key={r.name} className={total ? "bg-navy-50/60 border-t-2 border-navy/30 font-bold" : undefined}>
                      <td className={cn("font-semibold", total && "text-navy")}>{r.name}</td>
                      <td className="r font-mono font-bold text-navy">{money(p.revenue)}</td>
                      <td className="r font-mono text-ink-subtle">{p.revAOP > 0 ? money(p.revAOP) : "—"}</td>
                      <td className={cn("r font-mono font-bold", revPct === null ? "text-ink-subtle" : revPct >= 100 ? "text-edgreen" : "text-edred")}>{pct(revPct)}</td>
                      <td className="r font-mono font-bold text-ink">{money(p.revenue - p.expense)}</td>
                      <td className="r font-mono text-ink-subtle">{ebitdaAOP > 0 ? money(ebitdaAOP) : "—"}</td>
                      <td className={cn("r font-mono font-bold", ebitdaPct === null ? "text-ink-subtle" : ebitdaPct >= 100 ? "text-edgreen" : "text-edred")}>{pct(ebitdaPct)}</td>
                      <td className="r font-mono">{p.one && p.revAOP > 0 ? pct(p.one.avgPct) : "—"}</td>
                      <td>{p.one ? <span className={`pill pill-${p.one.tier.tone}`}>{p.one.tier.label}</span> : <span className="whitespace-nowrap text-[12px] text-ink-muted">{p.earning} of {p.of} verticals earn</span>}</td>
                      <td className="r font-mono font-bold text-ink-muted">{p.pool > 0 ? `${((p.earned / p.pool) * 100).toFixed(0)}%` : "—"}</td>
                      <td className="r font-mono">{money(p.pool)}</td>
                      <td className="r font-mono font-bold text-gold">{money(p.earned)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <div className="text-[11px] text-ink-subtle px-2">
        The pool is {POOL_PCT}% of the revenue of each vertical. A vertical&apos;s tier follows the average of its revenue and EBITDA achievement, by the tiers set under{" "}
        {lockVertical ? "Variable Pay" : <a href="/vpb" className="text-navy font-semibold hover:underline">Variable Pay</a>}
        {vertical ? "" : ", and the total is its verticals added together"}. The year to date is measured as a whole, as on the Variable Pay page, so the months do not add up to it.
      </div>
    </div>
  );
}
