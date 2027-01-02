"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, planYears, ALL_MONTHS, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { teamMembers, type TeamLite, type BuLite } from "@/lib/pl/teams";
import { aopColumns } from "@/lib/pl/head-render";
import { UNASSIGNED, unassignedHeads } from "@/lib/unassigned";
import { unitLabel } from "@/lib/scope";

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
    // The columns of AOP P&L (Yearly).
    return { columns: aopColumns({ before: plan, after: plan, basis, basisAop: scaled("mis_aop") }, false, PLAN_FY, BASIS_FY), plan, basis };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, bus, cost]);

  const selName = teamId ? teams.find((t) => t.id === teamId)?.name ?? "" : "All Teams · Edme Platform";
  const members = teamId ? teamMembers(teamId, bus) : bus;

  const kpis: Kpi[] = [
    { label: `AOP revenue ${PLAN_FY}`, value: C(plan.REV_TOTAL), delta: basis.REV_TOTAL ? ((plan.REV_TOTAL - basis.REV_TOTAL) / basis.REV_TOTAL) * 100 : undefined, sub: `vs ${BASIS_FY} Latest Estimate` },
    { label: "AOP EBITDA", value: C(plan.EBITDA) },
    { label: "AOP EBITDA margin", value: `${plan.EBITDA_PCT.toFixed(1)}%` },
    { label: "AOP CM1 %", value: `${plan.CM1_PCT.toFixed(1)}%` },
    { label: "Sales heads", value: String(members.length) },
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
      <Choice label="Sales team" value={teamId} options={[{ id: "", label: "All Teams" }, ...teams.map((t) => ({ id: t.id, label: t.name }))]} onChange={(t) => setTeamId(t)} />

      <KpiStrip items={kpis} />

      {!teamId && (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>Sales team</th>
                    <th className="r">Sales heads</th>
                    <th className="r hi">AOP revenue {PLAN_FY}</th>
                    <th className="r hi">AOP EBITDA</th>
                    <th className="r">Margin %</th>
                    <th className="r hi">Growth vs {BASIS_FY}</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((t) => (
                    <tr key={t.id} className={t.id ? "cursor-pointer hover:bg-navy-50/30" : ""} onClick={() => setTeamId(t.id)}>
                      <td className="font-semibold">{t.name}</td>
                      <td className="r font-mono text-ink-subtle">{t.members || "—"}</td>
                      <td className="r font-mono font-semibold">{C(t.plan)}</td>
                      <td className="r font-mono">{C(t.ebitda)}</td>
                      <td className="r font-mono">{t.plan > 0 ? `${t.margin.toFixed(1)}%` : "—"}</td>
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
            <h3 className="font-serif text-[17px] font-semibold text-ink flex-1">{selName} — AOP P&L {PLAN_FY}</h3>
            {teamId && <span className="text-[12px] text-ink-subtle">{members.map(unitLabel).join(" · ")}</span>}
          </div>
          <PLHeadStatement columns={columns} currency={currency} />
        </CardBody>
      </Card>
    </div>
  );
}
