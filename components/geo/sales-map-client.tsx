"use client";

import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import { Figure } from "@/components/ui/stat";
import IndiaSalesMap, { type StateVal } from "@/components/geo/india-sales-map";
import { COVERAGE } from "@/components/sales/dimension-perf-client";
import { NOT_TAGGED } from "@/lib/sales/data-cuts";
import type { Rollup } from "@/lib/sales/policy-rollups";

type Drill = Record<string, { branches: Rollup[]; industries: Rollup[]; verticals: Rollup[] }>;

export default function SalesMapClient({
  byState,
  drill,
  total,
  totals,
  period,
}: {
  byState: Rollup[];
  drill: Drill;
  total: number;
  totals: Rollup;
  /** The months covered, such as "Apr to Nov 2026". */
  period: string;
}) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const [selected, setSelected] = useState<string>(byState[0]?.key ?? "");

  const values: Record<string, StateVal> = useMemo(
    () => Object.fromEntries(byState.map((s) => [s.key, { revenue: s.revenue, gwp: s.gwp, growthPct: s.growthPct, clients: s.clients }])),
    [byState]
  );

  const sel = byState.find((s) => s.key === selected);
  const d = drill[selected];

  const national: Kpi[] = [
    { label: "Revenue (brokerage)", value: C(totals.revenue), delta: totals.revPrev > 0 ? totals.growthPct : undefined, sub: totals.revPrev > 0 ? "on the year before" : period },
    { label: "GWP placed", value: C(totals.gwp) },
    { label: "Avg yield %", value: `${totals.yieldPct.toFixed(1)}%` },
    { label: "Active clients", value: totals.clients.toLocaleString("en-IN") },
    { label: "States covered", value: String(byState.filter((s) => s.key !== NOT_TAGGED).length) },
  ];

  return (
    <div className="space-y-4">
      <KpiStrip items={national} />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Map */}
        <Card className="lg:col-span-3">
          <CardBody className="py-3 px-4">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="flex-1 font-serif text-[17px] font-semibold text-ink">Revenue by state</h3>
              <span className="pill pill-navy">Brokerage · {period}</span>
            </div>
            <IndiaSalesMap values={values} selected={selected} onSelect={setSelected} total={total} />
          </CardBody>
        </Card>

        {/* Drill panel */}
        <Card className="lg:col-span-2">
          <CardBody className="py-3 px-4">
            <div className="flex items-baseline gap-2">
              <h3 className="flex-1 font-serif text-[17px] font-semibold text-ink">{selected || "Select a state"}</h3>
              {sel && <span className="text-[12.5px] text-ink-subtle">{total > 0 ? ((sel.revenue / total) * 100).toFixed(1) : "0"}% of India</span>}
            </div>
            {sel && (
              <>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-[var(--border-2)] py-3">
                  <Figure label="Revenue" value={C(sel.revenue)} />
                  <Figure label="GWP" value={C(sel.gwp)} />
                  <Figure label="Growth YoY" value={yoy(sel)} tone={sel.revPrev <= 0 ? undefined : sel.growthPct >= 0 ? "green" : "red"} />
                  <Figure label="Clients" value={String(sel.clients)} />
                </div>
                <DrillList title="Top branches" rows={d?.branches ?? []} C={C} />
                <DrillList title="Top industries" rows={d?.industries ?? []} C={C} />
                <DrillList title="Top sales heads" rows={d?.verticals ?? []} C={C} />
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Ranked states table */}
      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>State</th>
                  <th className="r">Revenue</th>
                  <th className="r">GWP</th>
                  <th className="r">Yield %</th>
                  <th className="r">Clients</th>
                  <th className="r">Growth YoY</th>
                  <th className="r">% of India</th>
                </tr>
              </thead>
              <tbody>
                {byState.map((s) => (
                  <tr key={s.key} className={`cursor-pointer hover:bg-navy-50/30 ${s.key === selected ? "bg-navy-50/40" : ""}`} onClick={() => setSelected(s.key)}>
                    <td className="font-semibold">{s.label}</td>
                    <td className="r font-mono font-semibold">{C(s.revenue)}</td>
                    <td className="r font-mono">{C(s.gwp)}</td>
                    <td className="r font-mono">{s.yieldPct.toFixed(1)}%</td>
                    <td className="r font-mono text-ink-subtle">{s.clients}</td>
                    <td className={`r font-mono ${s.revPrev <= 0 ? "text-ink-subtle" : s.growthPct >= 0 ? "text-edgreen" : "text-edred"}`}>{yoy(s)}</td>
                    <td className="r font-mono text-ink-subtle">{total > 0 ? ((s.revenue / total) * 100).toFixed(1) : "0"}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
      <p className="px-1 text-[12px] text-ink-subtle">{COVERAGE}</p>
    </div>
  );
}

const yoy = (r: Rollup) => (r.revPrev > 0 ? `${r.growthPct >= 0 ? "+" : ""}${r.growthPct.toFixed(1)}%` : "—");

function DrillList({ title, rows, C }: { title: string; rows: Rollup[]; C: (v: number) => string }) {
  const top = rows.slice(0, 5);
  const totalRev = rows.reduce((s, r) => s + r.revenue, 0);
  return (
    <div className="mt-3">
      <h4 className="mb-1 text-[13.5px] font-semibold text-ink">{title}</h4>
      {top.length === 0 && <div className="text-[12.5px] text-ink-subtle">—</div>}
      {top.map((r) => (
        <div key={r.key} className="py-1.5">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="truncate text-ink-muted">{r.label}</span>
            <span className="font-mono font-semibold text-ink">{C(r.revenue)}</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-bg-alt">
            <div className="h-full" style={{ width: `${totalRev > 0 ? (r.revenue / totalRev) * 100 : 0}%`, background: "var(--actual)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}
