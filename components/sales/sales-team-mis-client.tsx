"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import PLHeadStatement from "@/components/pl/pl-head-statement";
import { computeHead } from "@/lib/pl/head-structure";
import { scopedValues, ALL_MONTHS, closedMonths, monthsLabel, type Dataset, type CostOverride } from "@/lib/pl/head-data";
import { teamMembers, type TeamLite, type BuLite } from "@/lib/pl/teams";
import { hasPrior, priorColumns, type HeadCol } from "@/lib/pl/head-render";
import { UNASSIGNED, unassignedHeads } from "@/lib/unassigned";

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
  const ytd = closedMonths(cost), posted = !!cost?.books?.done, none = "No month has been posted yet";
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
      ...(hasPrior(cost) ? priorColumns(act, py) : []),
      { type: "value", key: "le", label: "Latest Estimate (FY)", vals: le },
    ];
    return { columns, act, aop, py };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, bus, cost]);

  const selName = teamId ? teams.find((t) => t.id === teamId)?.name ?? "" : "All Teams · Edme Platform";
  const members = teamId ? teamMembers(teamId, bus) : bus;

  const kpis: Kpi[] = [
    { label: "Net Revenue", value: C(act.REV_TOTAL), delta: posted && py.REV_TOTAL ? ((act.REV_TOTAL - py.REV_TOTAL) / py.REV_TOTAL) * 100 : undefined, sub: !posted ? none : py.REV_TOTAL ? "on the year before" : monthsLabel(cost, ytd), tone: "green" },
    { label: "Achievement vs AOP", value: !posted ? "—" : aop.REV_TOTAL > 0 ? `${((act.REV_TOTAL / aop.REV_TOTAL) * 100).toFixed(1)}%` : "No AOP", tone: "navy" },
    { label: "EBITDA margin", value: posted ? `${act.EBITDA_PCT.toFixed(1)}%` : "—", tone: "gold" },
    { label: "EBITDA", value: C(act.EBITDA), tone: "green" },
    { label: "CM1 %", value: posted ? `${act.CM1_PCT.toFixed(1)}%` : "—", tone: "navy" },
    { label: "Sales heads", value: String(members.length), tone: "navy" },
  ];

  // Teams overview (each team scaled)
  const overview = useMemo(() => {
    const row = (id: string, name: string, members: number, of: (ds: Dataset) => Record<string, number>) => {
      const a = computeHead(of("mis_actual")), py = computeHead(of("mis_py")).REV_TOTAL;
      return { id, name, members, revenue: a.REV_TOTAL, ebitda: a.EBITDA, margin: a.EBITDA_PCT, growth: posted && py ? ((a.REV_TOTAL - py) / py) * 100 : null, aop: computeHead(of("mis_aop")).REV_TOTAL };
    };
    const list = teams.map((t) => {
      const ids = teamMembers(t.id, bus).map((b) => b.id);
      return row(t.id, t.name, ids.length, (ds) => scopedValues(ds, ytd, cost, ids));
    }).sort((x, y) => y.revenue - x.revenue);
    // Posted without a vertical, so in no team: with it the list adds up to the company.
    const rest = row("", UNASSIGNED, 0, (ds) => unassignedHeads(ds, ytd, cost, bus.map((b) => b.id)) ?? {});
    return Math.abs(rest.revenue) >= 1 || Math.abs(rest.ebitda) >= 1 ? [...list, rest] : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, bus, cost]);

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

      <KpiStrip items={kpis} />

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
                    <tr key={t.id} className={t.id ? "cursor-pointer hover:bg-navy-50/30" : ""} onClick={() => setTeamId(t.id)}>
                      <td className="text-navy font-semibold">{t.name}</td>
                      <td className="r font-mono text-ink-subtle">{t.members || "—"}</td>
                      <td className="r font-mono text-edgreen font-bold">{C(t.revenue)}</td>
                      <td className="r font-mono text-navy">{C(t.ebitda)}</td>
                      <td className="r font-mono text-gold">{t.revenue > 0 ? `${t.margin.toFixed(1)}%` : "—"}</td>
                      <td className="r font-mono text-ink">{posted && t.aop > 0 ? `${((t.revenue / t.aop) * 100).toFixed(1)}%` : "—"}</td>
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
