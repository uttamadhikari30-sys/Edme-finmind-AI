"use client";

import { useRef, useState } from "react";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import BehindTargetAdvisor from "@/components/ai/behind-target-advisor";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import ExportButtons from "@/components/ui/export-buttons";
import CompanyVerticalFilter, { type FilterCompany } from "@/components/ui/company-vertical-filter";
import { useTeamName } from "@/components/shell/org-context";
import Stat, { Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { attainment, ATTAINMENT_NOTE, ATTAINMENT_PILL } from "@/lib/attainment";
import { PLATFORM } from "@/lib/scope";
import type { Perf } from "@/lib/performance";
import { UNASSIGNED } from "@/lib/unassigned";
import { variablePay, type Tier } from "@/lib/vpb/tiers";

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
  /** Its AOP of the full year. */ fyRevAOP: number;
};

export default function VerticalMatrixClient({
  verticals: allVerticals,
  rest,
  companies = [],
  tiers,
  currentPeriodLabel,
  monthsElapsed,
  scoped,
}: {
  verticals: Vertical[];
  /** Posted or planned without a vertical: part of the company, of no vertical. */
  rest: Perf | null;
  companies?: FilterCompany[];
  tiers: Tier[];
  currentPeriodLabel: string;
  monthsElapsed: number;
  /** A Business Head's own vertical. */ scoped: boolean;
}) {
  const currency = useCurrency();
  const tableRef = useRef<HTMLDivElement>(null), team = useTeamName();
  const [company, setCompany] = useState<string>("");

  const verticals = company ? allVerticals.filter((v) => v.company_id === company) : allVerticals;

  const rows: Vertical[] = [...verticals].sort((a, b) => b.revenue - a.revenue);
  if (rest && !company) rows.push({ id: "", code: "", name: "Company figures only", headName: UNASSIGNED, ...rest });

  // The bars compare the gaps with each other: the widest one fills its bar, from 10% up.
  const widest = Math.max(10, ...rows.map((v) => (v.revAOP > 0 ? Math.abs((v.revenue / v.revAOP - 1) * 100) : 0)));

  const totalRev = rows.reduce((s, v) => s + v.revenue, 0);
  const totalRevAOP = rows.reduce((s, v) => s + v.revAOP, 0);
  const totalExpense = rows.reduce((s, v) => s + v.expense, 0);
  const totalEbitda = totalRev - totalExpense;
  const aboveAOP = verticals.filter((v) => v.revAOP > 0 && v.revenue >= v.revAOP).length;
  const overallVarPct = totalRevAOP > 0 ? ((totalRev - totalRevAOP) / totalRevAOP) * 100 : 0;
  const ebitdaMargin = totalRev > 0 ? (totalEbitda / totalRev) * 100 : 0;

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

      {/* Top KPIs */}
      <Stats>
        <Stat
          label="Total Verticals"
          value={`${verticals.length}`}
          sub="Active Business Heads"
        />
        <Stat
          label="Above AOP"
          value={`${aboveAOP}`}
          sub={`of ${verticals.length} verticals`}
        />
        <Stat
          label="Total Revenue"
          value={formatCurrencyLakhs(totalRev, currency)}
          sub={totalRevAOP > 0 ? `${overallVarPct >= 0 ? "+" : ""}${overallVarPct.toFixed(1)}% vs AOP to date` : "No AOP yet"}
        />
        <Stat
          label="Total EBITDA"
          value={formatCurrencyLakhs(totalEbitda, currency)}
          sub={totalRev > 0 ? `${ebitdaMargin.toFixed(1)}% margin` : "—"}
        />
      </Stats>

      {/* Matrix */}
      <Card>
        <CardHeader
          title={`${team ?? "All Verticals"} · ${currentPeriodLabel}`}
          tag={{ label: "including variable pay tier" }}
          right={<ExportButtons reportName={`Vertical Performance · ${currentPeriodLabel}`} containerRef={tableRef} />}
        />
        <CardBody className="p-0">
          <div ref={tableRef} className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Business Head</th>
                  <th className="r act">Revenue Actual</th>
                  <th className="r aop">Revenue AOP</th>
                  <th className="r">Revenue %</th>
                  <th className="r act">EBITDA</th>
                  <th className="r aop">EBITDA AOP</th>
                  <th className="r">EBITDA %</th>
                  <th className="r">Margin</th>
                  <th>Variable pay tier</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => {
                    const initials = v.headName
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();
                    const ebitda = v.revenue - v.expense;
                    const ebitdaAOP = v.revAOP - v.expAOP;
                    const margin = v.revenue > 0 ? (ebitda / v.revenue) * 100 : 0;
                    const revPct = v.revAOP > 0 ? ((v.revenue - v.revAOP) / v.revAOP) * 100 : 0;
                    const ebitdaPct = ebitdaAOP > 0 ? ((ebitda - ebitdaAOP) / ebitdaAOP) * 100 : 0;
                    const tier = v.id ? variablePay(v, tiers).tier : null;
                    const status = v.id && v.revAOP > 0 ? attainment((v.revenue / v.revAOP) * 100) : null;

                    return (
                      <tr key={v.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-navy text-white flex items-center justify-center text-[12px] font-bold flex-shrink-0">
                              {v.id ? initials : "—"}
                            </div>
                            <div>
                              <div className="font-semibold text-navy">{v.headName}</div>
                              <div className="text-[12px] text-ink-subtle">
                                <UnitName name={v.name} code={v.code} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="r font-mono font-semibold text-ink">{formatCurrencyLakhs(v.revenue, currency)}</td>
                        <td className="r font-mono">
                          {v.revAOP > 0 ? formatCurrencyLakhs(v.revAOP, currency) : "—"}
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-12 h-1.5 bg-[var(--border)] rounded relative overflow-hidden flex-shrink-0" aria-hidden>
                              <div
                                className={`absolute inset-y-0 left-0 rounded ${
                                  revPct >= 0 ? "bg-edgreen" : "bg-edred"
                                }`}
                                style={{ width: `${Math.min(Math.abs(revPct) / widest, 1) * 100}%` }}
                              />
                            </div>
                            <span className={`font-mono font-bold text-[12.5px] ${revPct >= 0 ? "text-edgreen" : "text-edred"}`}>
                              {v.revAOP > 0 ? `${revPct >= 0 ? "+" : ""}${revPct.toFixed(1)}%` : "—"}
                            </span>
                          </div>
                        </td>
                        <td className="r font-mono font-bold text-ink">
                          {formatCurrencyLakhs(ebitda, currency)}
                        </td>
                        <td className="r font-mono">
                          {ebitdaAOP > 0 ? formatCurrencyLakhs(ebitdaAOP, currency) : "—"}
                        </td>
                        <td className={`r font-mono font-bold ${ebitdaPct >= 0 ? "text-edgreen" : "text-edred"}`}>
                          {ebitdaAOP > 0 ? `${ebitdaPct >= 0 ? "+" : ""}${ebitdaPct.toFixed(1)}%` : "—"}
                        </td>
                        <td className="r font-mono">{v.revenue > 0 ? `${margin.toFixed(1)}%` : "—"}</td>
                        <td>
                          {tier ? <span className={`pill pill-${tier.tone}`}>{tier.label}</span> : "—"}
                        </td>
                        <td>
                          {status ? <span className={`pill ${ATTAINMENT_PILL[status]}`}>{status}</span> : <span className="text-[12px] text-ink-muted">{v.id ? "No AOP" : "—"}</span>}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-[12px] text-ink-subtle">The status compares revenue to date with the AOP of the same months: {ATTAINMENT_NOTE}.</p>
        </CardBody>
      </Card>

      {/* The company chosen above goes for these as well. */}
      <BehindTargetAdvisor
        verticals={verticals.map((v) => ({ code: v.code, name: v.name, revenue: v.revenue, revAOP: v.revAOP, fyAOP: v.fyRevAOP }))}
        period={currentPeriodLabel}
        monthsElapsed={monthsElapsed}
        scoped={scoped}
      />
      <AIInsightsCard
        page="vertical"
        density="wide"
        context={{
          org: companies.find((c) => c.id === company)?.name ?? PLATFORM,
          period: `${currentPeriodLabel}, actual and AOP for the same months`,
          vertical_count: verticals.length,
          verticals_summary: [...verticals]
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, 5)
            .map((v) => ({
              code: v.code,
              name: v.name,
              rev_inr: v.revenue,
              expense_inr: v.expense,
              rev_aop_inr: v.revAOP,
              achievement_pct: v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : null,
            })),
          note: "Actual and AOP cover the same months. Comment on the dependence on the largest verticals, and on those furthest from their AOP.",
        }}
      />
    </div>
  );
}

