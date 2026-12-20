"use client";

import { useMemo } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, CartesianGrid } from "recharts";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import type { Rollup } from "@/lib/sales/policy-rollups";

const CR = 1e7;
const BARS = ["#1FA463", "#1C3687", "#C9A24A", "#5B8DEF", "#2BB3A3", "#8B5CF6", "#E0792C"];

/** Generic revenue dashboard for a dimension (Branch / Industry): KPI strip,
 *  revenue bar chart, and a ranked table. Data = policy-book rollups. */
export default function DimensionPerfClient({
  rows,
  totals,
  dimLabel,
  dimHeader,
}: {
  rows: Rollup[];
  totals: Rollup;
  dimLabel: string; // e.g. "branches"
  dimHeader: string; // e.g. "BRANCH"
}) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const total = totals.revenue;

  const chartData = useMemo(
    () => rows.slice(0, 12).map((r) => ({ name: r.label, revenue: +(r.revenue / CR).toFixed(1), gwp: +(r.gwp / CR).toFixed(1) })),
    [rows]
  );

  const kpis: Kpi[] = [
    { label: "Revenue (brokerage)", value: C(totals.revenue), delta: totals.growthPct, sub: "YoY", tone: "green" },
    { label: "GWP placed", value: C(totals.gwp), tone: "navy" },
    { label: "Avg yield %", value: `${totals.yieldPct.toFixed(1)}%`, tone: "gold" },
    { label: "Active clients", value: totals.clients.toLocaleString("en-IN"), tone: "navy" },
    { label: `# ${dimLabel}`, value: String(rows.length), tone: "navy" },
    { label: "New business", value: C(totals.newRev), sub: `${total > 0 ? ((totals.newRev / totals.revenue) * 100).toFixed(0) : 0}% of rev`, tone: "gold" },
  ];

  return (
    <div className="space-y-4">
      <KpiStrip items={kpis} cols={6} />

      <Card>
        <CardBody className="py-3 px-4">
          <h3 className="font-serif text-[15.5px] font-bold text-navy mb-2">Revenue by {dimLabel} (₹ Cr)</h3>
          <div style={{ width: "100%", height: Math.max(240, chartData.length * 34) }}>
            <ResponsiveContainer>
              <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                <CartesianGrid horizontal={false} stroke="#eef1f5" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fill: "#334155" }} />
                <Tooltip formatter={(v: any) => [`₹${v} Cr`, "Revenue"]} cursor={{ fill: "rgba(31,164,99,0.06)" }} />
                <Bar dataKey="revenue" radius={[0, 4, 4, 0]}>
                  {chartData.map((_, i) => (
                    <Cell key={i} fill={BARS[i % BARS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>{dimHeader}</th>
                  <th className="r">REVENUE</th>
                  <th className="r">GWP</th>
                  <th className="r">YIELD %</th>
                  <th className="r">CLIENTS</th>
                  <th className="r">POLICIES</th>
                  <th className="r">NEW / RENEWAL</th>
                  <th className="r">GROWTH YoY</th>
                  <th className="r">% SHARE</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="text-ink-muted font-semibold">{r.label}</td>
                    <td className="r font-mono text-edgreen font-bold">{C(r.revenue)}</td>
                    <td className="r font-mono text-ink-muted">{C(r.gwp)}</td>
                    <td className="r font-mono text-gold">{r.yieldPct.toFixed(1)}%</td>
                    <td className="r font-mono text-ink-subtle">{r.clients}</td>
                    <td className="r font-mono text-ink-subtle">{r.policies}</td>
                    <td className="r font-mono text-ink-subtle">{Math.round(r.revenue > 0 ? (r.newRev / r.revenue) * 100 : 0)} / {Math.round(r.revenue > 0 ? (r.renewRev / r.revenue) * 100 : 0)}</td>
                    <td className={`r font-mono ${r.growthPct >= 0 ? "text-edgreen" : "text-edred"}`}>{r.growthPct >= 0 ? "+" : ""}{r.growthPct.toFixed(1)}%</td>
                    <td className="r font-mono text-ink-subtle">{total > 0 ? ((r.revenue / total) * 100).toFixed(1) : "0"}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
