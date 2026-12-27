"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, ALL_MONTHS, closedMonths, monthsLabel, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { teamMembers, type TeamLite, type BuLite } from "@/lib/pl/teams";
import type { HeadCol } from "@/lib/pl/head-render";


export default function SalesTeamMisClient({
  bus,
  teams,
  cost,
}: {
  bus: BuLite[];
  teams: TeamLite[];
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const [teamId, setTeamId] = useState<string>(""); // "" = all teams (company)

  const buIds = teamId ? teamMembers(teamId, bus).map((b) => b.id) : undefined;
  const ytd = closedMonths(cost);
  const scaled = (ds: Dataset, idx = ytd) => computeHead(scopedValues(ds, idx, cost, buIds));

  const { columns, act, aop, py } = useMemo(() => {
    const act = scaled("mis_actual");
    const aop = scaled("mis_aop");
    const py = scaled("mis_py");
    const le = scaled("mis_le", ALL_MONTHS);
    const columns: HeadCol[] = [
      { type: "value", key: "actual", label: `Actual ${monthsLabel(cost, ytd)}`, vals: act },
      { type: "value", key: "aop", label: `AOP ${monthsLabel(cost, ytd)}`, vals: aop },
      { type: "varPct", key: "var", label: "Var %", a: act, b: aop },
      { type: "value", key: "py", label: "Prior Year", vals: py },
      { type: "varPct", key: "yoy", label: "YoY %", a: act, b: py },
      { type: "value", key: "le", label: "Latest Estimate (FY)", vals: le },
    ];
    return { columns, act, aop, py };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, bus, cost]);

  const selName = teamId ? teams.find((t) => t.id === teamId)?.name ?? "" : "All Teams · Edme Platform";
  const members = teamId ? teamMembers(teamId, bus) : bus;

  const kpis: Kpi[] = [
    { label: "Net Revenue", value: C(act.REV_TOTAL), delta: py.REV_TOTAL ? ((act.REV_TOTAL - py.REV_TOTAL) / py.REV_TOTAL) * 100 : undefined, sub: py.REV_TOTAL ? "YoY" : monthsLabel(cost, ytd), tone: "green" },
    { label: "Achievement vs AOP", value: `${aop.REV_TOTAL ? ((act.REV_TOTAL / aop.REV_TOTAL) * 100).toFixed(1) : "0"}%`, tone: "navy" },
    { label: "EBITDA margin", value: `${act.EBITDA_PCT.toFixed(1)}%`, tone: "gold" },
    { label: "EBITDA", value: C(act.EBITDA), tone: "green" },
    { label: "CM1 %", value: `${act.CM1_PCT.toFixed(1)}%`, tone: "navy" },
    { label: "Sales heads", value: String(members.length), tone: "navy" },
  ];

  // Teams overview (each team scaled)
  const overview = useMemo(
    () =>
      teams
        .map((t) => {
          const ids = teamMembers(t.id, bus).map((b) => b.id);
          const a = computeHead(scopedValues("mis_actual", ytd, cost, ids));
          const p = computeHead(scopedValues("mis_py", ytd, cost, ids));
          return {
            id: t.id,
            name: t.name,
            members: teamMembers(t.id, bus).length,
            revenue: a.REV_TOTAL,
            ebitda: a.EBITDA,
            margin: a.EBITDA_PCT,
            growth: p.REV_TOTAL ? ((a.REV_TOTAL - p.REV_TOTAL) / p.REV_TOTAL) * 100 : null,
            aop: computeHead(scopedValues("mis_aop", ytd, cost, ids)).REV_TOTAL,
          };
        })
        .sort((x, y) => y.revenue - x.revenue),
    [teams, bus, cost]
  );

  return (
    <div className="space-y-4">
      {/* Team selector */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setTeamId("")}
          className={`px-3 py-1.5 rounded-lg text-[12.5px] font-bold transition ${!teamId ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}
        >
          All Teams
        </button>
        {teams.map((t) => (
          <button
            key={t.id}
            onClick={() => setTeamId(t.id)}
            className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition ${teamId === t.id ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}
          >
            {t.name}
          </button>
        ))}
      </div>

      <KpiStrip items={kpis} cols={6} />

      {/* Teams overview */}
      {!teamId && (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>SALES TEAM</th>
                    <th className="r">SALES HEADS</th>
                    <th className="r">REVENUE</th>
                    <th className="r">EBITDA</th>
                    <th className="r">MARGIN %</th>
                    <th className="r">AOP ACHIEVED</th>
                    <th className="r">GROWTH YoY</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((t) => (
                    <tr key={t.id} className="cursor-pointer hover:bg-navy-50/30" onClick={() => setTeamId(t.id)}>
                      <td className="text-navy font-semibold">{t.name}</td>
                      <td className="r font-mono text-ink-subtle">{t.members}</td>
                      <td className="r font-mono text-edgreen font-bold">{C(t.revenue)}</td>
                      <td className="r font-mono text-navy">{C(t.ebitda)}</td>
                      <td className="r font-mono text-gold">{t.margin.toFixed(1)}%</td>
                      <td className="r font-mono text-ink">{t.aop > 0 ? `${((t.revenue / t.aop) * 100).toFixed(1)}%` : "—"}</td>
                      <td className={`r font-mono ${t.growth === null ? "text-ink-subtle" : t.growth >= 0 ? "text-edgreen" : "text-edred"}`}>{t.growth === null ? "—" : `${t.growth >= 0 ? "+" : ""}${t.growth.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* P&L for the selected scope */}
      <Card>
        <CardBody className="py-3 px-4">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">{selName} — Contribution-margin P&L</h3>
            {teamId && <span className="text-[11px] text-ink-subtle">{members.map((m) => m.name).join(" · ")}</span>}
          </div>
          <PLHeadStatement columns={columns} currency={currency} />
        </CardBody>
      </Card>
    </div>
  );
}
