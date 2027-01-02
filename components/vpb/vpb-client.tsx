"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import ExportButtons from "@/components/ui/export-buttons";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import EmptyState from "@/components/ui/empty-state";
import Stat, { Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { payTotal, POOL_PCT, variablePay, type Tier } from "@/lib/vpb/tiers";

type Vertical = {
  id: string;
  code: string;
  name: string;
  company_id?: string | null;
  headName: string;
  revenue: number;
  expense: number;
  revAOP: number;
  expAOP: number;
  fyRevAOP: number;
  fyExpAOP: number;
  /** Latest Estimate of the full year. */
  estimate: { revenue: number; cost: number };
};

type Tab = "calculator" | "full-year";

export default function VPBClient({
  verticals: allVerticals,
  companies = [],
  tiers,
  posted,
}: {
  verticals: Vertical[];
  companies?: FilterCompany[];
  /** As saved; the standard ones apply while there are none. */
  tiers: Tier[];
  /** A month of this year has been posted: until then nothing has been earned or missed. */
  posted: boolean;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>("calculator");
  const [company, setCompany] = useState<string>("");

  const verticals = company ? allVerticals.filter((v) => v.company_id === company) : allVerticals;

  const calc = verticals.map((v) => ({ ...v, ...variablePay(v, tiers) }));
  // The full year: the Latest Estimate against the full-year AOP, by the same tiers.
  const year = verticals.map((v) => ({ ...v, ...variablePay({ revenue: v.estimate.revenue, expense: v.estimate.cost, revAOP: v.fyRevAOP, expAOP: v.fyExpAOP }, tiers) }));

  const { earned: totalEarned, pool: totalPool, remaining: totalRemaining } = payTotal(calc), yearTotal = payTotal(year);
  const aboveAOP = calc.filter((c) => c.revPct >= 100).length;
  const planned = calc.filter((c) => c.revAOP > 0), needsAttention = planned.filter((c) => c.tier.vpb_pct === 0).length, none = "No month has been posted yet";

  return (
    <div className="space-y-4">
      {companies.length > 0 && (
        <CompanyVerticalFilter
          companies={companies}
          verticals={allVerticals}
          company={company}
          onCompanyChange={setCompany}
          showVertical={false}
        />
      )}

      {/* 3 KPIs */}
      <Stats>
        <Stat
          label="Earned to date"
          value={posted ? formatCurrencyLakhs(totalEarned, currency) : "—"}
          sub={!posted ? none : totalPool > 0 ? `${((totalEarned / totalPool) * 100).toFixed(0)}% of pool` : "—"}
        />
        <Stat
          label="Above AOP"
          value={posted ? `${aboveAOP} of ${verticals.length}` : "—"}
          sub={posted ? "Verticals at or above their revenue AOP" : none}
        />
        <Stat
          label="Requires Attention"
          value={posted ? `${needsAttention} Business Head${needsAttention === 1 ? "" : "s"}` : "—"}
          sub={!posted ? none : needsAttention ? "Below the lowest tier that pays" : planned.length ? "Every vertical with an AOP earns variable pay" : "No AOP yet"}
          tone={posted && needsAttention ? "red" : undefined}
        />
      </Stats>

      {/* Tabs */}
      <Choice label="View" value={tab} options={[{ id: "calculator", label: "Calculator" }, { id: "full-year", label: "Full year, Latest Estimate" }]} onChange={(t) => setTab(t)} />

      {/* Tab content */}
      {tab === "calculator" && !posted && <Card><CardBody><EmptyState title={none} body="Variable pay to date is worked out from the months that have their revenue and cost posted. The Latest Estimate of the full year is on the last tab." /></CardBody></Card>}
      {tab === "calculator" && posted && (
        <Card>
          <CardHeader
            title="Business Heads, year to date"
            tag={{ label: `Pool: ${POOL_PCT}% of revenue` }}
            right={<ExportButtons reportName="VPB Calculator" containerRef={tableRef} />}
          />
          <CardBody className="p-0">
            <div ref={tableRef} className="overflow-x-auto">
              <table className="fm-table fm-sheet">
                <thead>
                  <tr>
                    <th className="pin">Business Head</th>
                    <th className="r act">Revenue Actual</th>
                    <th className="r aop">Revenue AOP</th>
                    <th className="r">Revenue %</th>
                    <th className="r act">EBITDA</th>
                    <th className="r aop">EBITDA AOP</th>
                    <th className="r">EBITDA %</th>
                    <th className="r">Avg %</th>
                    <th>Tier</th>
                    <th className="r">VPB %</th>
                    <th className="r">Pool</th>
                    <th className="r">Earned</th>
                    <th className="r">Remaining</th>
                    <th>Next Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {calc.map((c) => {
                    const initials = c.headName
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();
                    return (
                      <tr key={c.id}>
                        <td className="pin">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-navy text-white flex items-center justify-center text-[12px] font-bold flex-shrink-0">
                              {initials}
                            </div>
                            <div className="whitespace-nowrap">
                              <div className="font-semibold text-navy text-[12.5px]">{c.headName}</div>
                              <div className="text-[12px] text-ink-subtle"><UnitName name={c.name} code={c.code} /></div>
                            </div>
                          </div>
                        </td>
                        <td className="r font-mono font-semibold text-ink">{formatCurrencyLakhs(c.revenue, currency)}</td>
                        <td className="r font-mono">
                          {c.revAOP > 0 ? formatCurrencyLakhs(c.revAOP, currency) : "—"}
                        </td>
                        <td className={`r font-mono font-bold ${c.revPct >= 100 ? "text-edgreen" : "text-edred"}`}>
                          {c.revAOP > 0 ? `${c.revPct.toFixed(1)}%` : "—"}
                        </td>
                        <td className="r font-mono text-ink">
                          {formatCurrencyLakhs(c.ebitda, currency)}
                        </td>
                        <td className="r font-mono">
                          {c.ebitdaAOP > 0 ? formatCurrencyLakhs(c.ebitdaAOP, currency) : "—"}
                        </td>
                        <td className={`r font-mono font-bold ${c.ebitdaPct >= 100 ? "text-edgreen" : "text-edred"}`}>
                          {c.ebitdaAOP > 0 ? `${c.ebitdaPct.toFixed(1)}%` : "—"}
                        </td>
                        <td className="r font-mono font-semibold text-ink">
                          {c.revAOP > 0 ? `${c.avgPct.toFixed(1)}%` : "—"}
                        </td>
                        <td>
                          <span className={`pill pill-${c.tier.tone}`}>{c.tier.label}</span>
                        </td>
                        <td className="r font-mono font-semibold">
                          {c.revAOP > 0 ? `${c.tier.vpb_pct}%` : "—"}
                        </td>
                        <td className="r font-mono">{formatCurrencyLakhs(c.pool, currency)}</td>
                        <td className="r font-mono font-semibold">{formatCurrencyLakhs(c.earned, currency)}</td>
                        <td className="r font-mono text-ink-muted">{formatCurrencyLakhs(c.remaining, currency)}</td>
                        <td className="whitespace-nowrap text-[12px] text-ink-muted" title={c.next ? `The ${c.next.label} tier begins at an average of ${c.next.min_pct}%` : undefined}>
                          {c.next ? `${c.next.label}, ${c.gap.toFixed(1)} points away` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="total bg-navy-50/60 border-t-2 border-navy/30 font-bold">
                    <td className="whitespace-nowrap">Total to date</td>{Array.from({ length: 9 }, (_, i) => <td key={i} />)}
                    <td className="r font-mono">{formatCurrencyLakhs(totalPool, currency)}</td>
                    <td className="r font-mono">{formatCurrencyLakhs(totalEarned, currency)}</td>
                    <td className="r font-mono">{formatCurrencyLakhs(totalRemaining, currency)}</td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {tab === "full-year" && (
        <Card>
          <CardHeader title="Variable pay at the Latest Estimate of the year" />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table fm-sheet">
                <thead>
                  <tr><th className="pin">Business Head</th><th className="r">Revenue, Latest Estimate</th><th className="r aop">Revenue AOP</th><th className="r">Revenue %</th><th className="r">EBITDA, Latest Estimate</th><th className="r aop">EBITDA AOP</th><th className="r">EBITDA %</th><th className="r">Avg %</th><th>Tier</th><th className="r">Pool</th><th className="r">Variable pay</th></tr>
                </thead>
                <tbody>
                  {year.map((c) => (
                    <tr key={c.id}>
                      <td className="pin whitespace-nowrap font-semibold">{c.headName}<span className="block text-[12px] font-normal text-ink-subtle"><UnitName name={c.name} code={c.code} /></span></td>
                      <td className="r font-mono">{formatCurrencyLakhs(c.estimate.revenue, currency)}</td>
                      <td className="r font-mono">{c.fyRevAOP > 0 ? formatCurrencyLakhs(c.fyRevAOP, currency) : "—"}</td>
                      <td className="r font-mono">{c.fyRevAOP > 0 ? `${c.revPct.toFixed(1)}%` : "—"}</td>
                      <td className="r font-mono">{formatCurrencyLakhs(c.ebitda, currency)}</td>
                      <td className="r font-mono">{c.ebitdaAOP > 0 ? formatCurrencyLakhs(c.ebitdaAOP, currency) : "—"}</td>
                      <td className="r font-mono">{c.ebitdaAOP > 0 ? `${c.ebitdaPct.toFixed(1)}%` : "—"}</td>
                      <td className="r font-mono font-semibold text-ink">{c.fyRevAOP > 0 ? `${c.avgPct.toFixed(1)}%` : "—"}</td>
                      <td><span className={`pill pill-${c.tier.tone}`}>{c.tier.label}</span></td>
                      <td className="r font-mono">{formatCurrencyLakhs(c.pool, currency)}</td>
                      <td className="r font-mono font-semibold">{formatCurrencyLakhs(c.earned, currency)}</td>
                    </tr>
                  ))}
                  <tr className="total bg-navy-50/60 border-t-2 border-navy/30 font-bold">
                    <td className="whitespace-nowrap">Total, full year</td>{Array.from({ length: 8 }, (_, i) => <td key={i} />)}
                    <td className="r font-mono">{formatCurrencyLakhs(yearTotal.pool, currency)}</td>
                    <td className="r font-mono">{formatCurrencyLakhs(yearTotal.earned, currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="px-5 py-3 text-[12px] text-ink-subtle">Latest Estimate: posted months at actual, open months at the Business Head&apos;s own estimate or at the achievement to date. Each vertical&apos;s tier follows its full-year achievement.</p>
          </CardBody>
        </Card>
      )}
      <p className="px-2 text-[12.5px] text-ink-subtle">The average of revenue and EBITDA achievement decides the tier. The tiers are set under <Link href="/rule-engine/variable-pay" className="font-semibold text-navy hover:underline">VPB Tiers</Link> in the Rule Engine.</p>
    </div>
  );
}

