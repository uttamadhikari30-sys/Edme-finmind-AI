"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, planYears, ALL_MONTHS, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { teamMembers, type TeamLite, type BuLite } from "@/lib/pl/teams";
import { aopColumns } from "@/lib/pl/head-render";
import { UNASSIGNED, unassignedHeads } from "@/lib/unassigned";

export default function SalesTeamAopClient({
  bus,
  teams,
  cost,
}: {
  bus: BuLite[];
  teams: TeamLite[];
  /** Loaded for the AOP in hand, so the Latest Estimate and the AOP beside it are those of the year before. */
  cost?: CostOverride;
}) {
  const { fy: PLAN_FY, basis: BASIS_FY } = planYears(cost);
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const [teamId, setTeamId] = useState<string>("");

  const buIds = teamId ? teamMembers(teamId, bus).map((b) => b.id) : undefined;
  const scaled = (ds: Dataset) => computeHead(scopedValues(ds, ALL_MONTHS, cost, buIds));

  const { columns, plan, basis } = useMemo(() => {
    const plan = scaled("aop_plan");
    const basis = scaled("mis_le");
    // The columns of the yearly Management P&L.
    return { columns: aopColumns({ before: plan, after: plan, basis, basisAop: scaled("mis_aop") }, false, PLAN_FY, BASIS_FY), plan, basis };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, bus, cost]);

  const selName = teamId ? teams.find((t) => t.id === teamId)?.name ?? "" : "All Teams · Edme Platform";
  const members = teamId ? teamMembers(teamId, bus) : bus;

  const kpis: Kpi[] = [
    { label: `AOP revenue ${PLAN_FY}`, value: C(plan.REV_TOTAL), delta: basis.REV_TOTAL ? ((plan.REV_TOTAL - basis.REV_TOTAL) / basis.REV_TOTAL) * 100 : undefined, sub: `vs ${BASIS_FY} Latest Estimate`, tone: "green" },
    { label: "AOP EBITDA", value: C(plan.EBITDA), tone: "navy" },
    { label: "AOP EBITDA margin", value: `${plan.EBITDA_PCT.toFixed(1)}%`, tone: "gold" },
    { label: "AOP CM1 %", value: `${plan.CM1_PCT.toFixed(1)}%`, tone: "navy" },
    { label: "Sales heads", value: String(members.length), tone: "navy" },
  ];

  const overview = useMemo(() => {
    const row = (id: string, name: string, members: number, of: (ds: Dataset) => Record<string, number>) => {
      const pl = computeHead(of("aop_plan")), le = computeHead(of("mis_le")).REV_TOTAL;
      return { id, name, members, plan: pl.REV_TOTAL, ebitda: pl.EBITDA, margin: pl.EBITDA_PCT, growth: le ? ((pl.REV_TOTAL - le) / le) * 100 : null };
    };
    const list = teams.map((t) => {
      const ids = teamMembers(t.id, bus).map((b) => b.id);
      return row(t.id, t.name, ids.length, (ds) => scopedValues(ds, ALL_MONTHS, cost, ids));
    }).sort((x, y) => y.plan - x.plan);
    // Without a vertical, so in no team: with it the list adds up to the company.
    const rest = row("", UNASSIGNED, 0, (ds) => unassignedHeads(ds, ALL_MONTHS, cost, bus.map((b) => b.id)) ?? {});
    return Math.abs(rest.plan) >= 1 || Math.abs(rest.ebitda) >= 1 ? [...list, rest] : list;
  }, [teams, bus, cost]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => setTeamId("")} className={`px-3 py-1.5 rounded-lg text-[12.5px] font-bold transition ${!teamId ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}>All Teams</button>
        {teams.map((t) => (
          <button key={t.id} onClick={() => setTeamId(t.id)} className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition ${teamId === t.id ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}>{t.name}</button>
        ))}
      </div>

      <KpiStrip items={kpis} />

      {!teamId && (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>SALES TEAM</th>
                    <th className="r">SALES HEADS</th>
                    <th className="r">AOP REVENUE {PLAN_FY}</th>
                    <th className="r">AOP EBITDA</th>
                    <th className="r">MARGIN %</th>
                    <th className="r">GROWTH vs {BASIS_FY}</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((t) => (
                    <tr key={t.id} className={t.id ? "cursor-pointer hover:bg-navy-50/30" : ""} onClick={() => setTeamId(t.id)}>
                      <td className="text-navy font-semibold">{t.name}</td>
                      <td className="r font-mono text-ink-subtle">{t.members || "—"}</td>
                      <td className="r font-mono text-edgreen font-bold">{C(t.plan)}</td>
                      <td className="r font-mono text-navy">{C(t.ebitda)}</td>
                      <td className="r font-mono text-gold">{t.plan > 0 ? `${t.margin.toFixed(1)}%` : "—"}</td>
                      <td className={`r font-mono ${t.growth === null ? "text-ink-subtle" : t.growth >= 0 ? "text-edgreen" : "text-edred"}`}>{t.growth === null ? "—" : `${t.growth >= 0 ? "+" : ""}${t.growth.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody className="py-3 px-4">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">{selName} — AOP P&L {PLAN_FY}</h3>
            {teamId && <span className="text-[11px] text-ink-subtle">{members.map((m) => m.name).join(" · ")}</span>}
          </div>
          <PLHeadStatement columns={columns} currency={currency} />
        </CardBody>
      </Card>
    </div>
  );
}
