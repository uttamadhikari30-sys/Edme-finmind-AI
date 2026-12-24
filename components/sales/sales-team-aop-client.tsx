"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { teamShare, teamMembers, type TeamLite, type BuLite } from "@/lib/pl/teams";
import type { HeadCol } from "@/lib/pl/head-render";
import { fyFor } from "@/lib/dept-costs/model";

const ALL = Array.from({ length: 12 }, (_, i) => i);
const PLAN_FY = fyFor(1);
const BASIS_FY = fyFor(0);

export default function SalesTeamAopClient({
  bus,
  teams,
  buShares,
  cost,
}: {
  bus: BuLite[];
  teams: TeamLite[];
  buShares: Record<string, number>;
  cost?: CostOverride;
}) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const [teamId, setTeamId] = useState<string>("");

  const share = teamId ? teamShare(teamId, bus, buShares) : 1;
  const buIds = teamId ? teamMembers(teamId, bus).map((b) => b.id) : undefined;
  const scaled = (ds: Dataset) => computeHead(scopedValues(ds, ALL, cost, share, buIds));

  const { columns, plan, basis } = useMemo(() => {
    const plan = scaled("aop_plan");
    const basis = scaled("mis_actual");
    const basisAop = scaled("mis_aop");
    const columns: HeadCol[] = [
      { type: "value", key: "plan", label: `${PLAN_FY} Plan`, vals: plan },
      { type: "value", key: "pyact", label: `${BASIS_FY} Actual`, vals: basis },
      { type: "value", key: "pyaop", label: `${BASIS_FY} AOP`, vals: basisAop },
      { type: "varPct", key: "growth", label: "Growth %", a: plan, b: basis, neutral: true },
    ];
    return { columns, plan, basis };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, share, cost]);

  const selName = teamId ? teams.find((t) => t.id === teamId)?.name ?? "" : "All Teams · Edme Platform";
  const members = teamId ? teamMembers(teamId, bus) : bus;

  const kpis: Kpi[] = [
    { label: `${PLAN_FY} Revenue (Plan)`, value: C(plan.REV_TOTAL), delta: basis.REV_TOTAL ? ((plan.REV_TOTAL - basis.REV_TOTAL) / basis.REV_TOTAL) * 100 : undefined, sub: "vs FY27 actual", tone: "green" },
    { label: "Plan EBITDA", value: C(plan.EBITDA), tone: "navy" },
    { label: "Plan EBITDA margin", value: `${plan.EBITDA_PCT.toFixed(1)}%`, tone: "gold" },
    { label: "Plan CM1 %", value: `${plan.CM1_PCT.toFixed(1)}%`, tone: "navy" },
    { label: "Growth over FY27", value: `${basis.REV_TOTAL ? (((plan.REV_TOTAL - basis.REV_TOTAL) / basis.REV_TOTAL) * 100).toFixed(1) : "0"}%`, tone: "green" },
    { label: "Sales heads", value: String(members.length), tone: "navy" },
  ];

  const overview = useMemo(
    () =>
      teams
        .map((t) => {
          const s = teamShare(t.id, bus, buShares);
          const ids = teamMembers(t.id, bus).map((b) => b.id);
          const pl = computeHead(scopedValues("aop_plan", ALL, cost, s, ids));
          const ac = computeHead(scopedValues("mis_actual", ALL, cost, s, ids));
          return {
            id: t.id,
            name: t.name,
            members: teamMembers(t.id, bus).length,
            plan: pl.REV_TOTAL,
            ebitda: pl.EBITDA,
            margin: pl.EBITDA_PCT,
            growth: ac.REV_TOTAL ? ((pl.REV_TOTAL - ac.REV_TOTAL) / ac.REV_TOTAL) * 100 : 0,
          };
        })
        .sort((x, y) => y.plan - x.plan),
    [teams, bus, buShares, cost]
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => setTeamId("")} className={`px-3 py-1.5 rounded-lg text-[12.5px] font-bold transition ${!teamId ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}>All Teams</button>
        {teams.map((t) => (
          <button key={t.id} onClick={() => setTeamId(t.id)} className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition ${teamId === t.id ? "bg-navy text-white shadow-soft" : "bg-card border border-[var(--border)] text-ink-subtle hover:text-navy"}`}>{t.name}</button>
        ))}
      </div>

      <KpiStrip items={kpis} cols={6} />

      {!teamId && (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead>
                  <tr>
                    <th>SALES TEAM</th>
                    <th className="r">SALES HEADS</th>
                    <th className="r">{PLAN_FY} PLAN</th>
                    <th className="r">PLAN EBITDA</th>
                    <th className="r">MARGIN %</th>
                    <th className="r">GROWTH vs FY27</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((t) => (
                    <tr key={t.id} className="cursor-pointer hover:bg-navy-50/30" onClick={() => setTeamId(t.id)}>
                      <td className="text-navy font-semibold">{t.name}</td>
                      <td className="r font-mono text-ink-subtle">{t.members}</td>
                      <td className="r font-mono text-edgreen font-bold">{C(t.plan)}</td>
                      <td className="r font-mono text-navy">{C(t.ebitda)}</td>
                      <td className="r font-mono text-gold">{t.margin.toFixed(1)}%</td>
                      <td className={`r font-mono ${t.growth >= 0 ? "text-edgreen" : "text-edred"}`}>{t.growth >= 0 ? "+" : ""}{t.growth.toFixed(1)}%</td>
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
            <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">{selName} — {PLAN_FY} Plan P&L</h3>
            {teamId && <span className="text-[11px] text-ink-subtle">{members.map((m) => m.name).join(" · ")}</span>}
          </div>
          <PLHeadStatement columns={columns} currency={currency} />
        </CardBody>
      </Card>
    </div>
  );
}
